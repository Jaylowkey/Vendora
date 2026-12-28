import { and, eq, isNull, sql } from "drizzle-orm";
import { orders, orderItems } from "../drizzle/schema";
import type { PaytedPaymentStatus } from "./paytedState";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { InsertUser, users } from "../drizzle/schema";
import { ENV } from './_core/env';

// The managed database closes a connection after about 340 seconds without
// traffic, and TCP keep-alive does not prevent it. Keep this pool when changing
// the file: it closes idle connections first, so a request after a quiet period
// does not pick up a connection the server already dropped.
const IDLE_TIMEOUT_MS = 240_000;
const CONNECTION_LOST_CODES = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);

function isConnectionLost(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}

function isReadStatement(query: unknown): boolean {
  const sql = typeof query === "string" ? query : (query as { sql?: unknown } | null)?.sql;
  return typeof sql === "string" && /^\s*(select|show)\b/i.test(sql);
}

function createDb(uri: string) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: 10,
    // mysql2 closes idle connections only when maxIdle is below connectionLimit.
    maxIdle: 5,
    idleTimeout: IDLE_TIMEOUT_MS,
  });

  // Retry a read once on another connection when its connection was lost.
  // Writes are not retried: a lost connection cannot tell whether they applied.
  for (const method of ["query", "execute"] as const) {
    const run = pool[method].bind(pool) as (...args: unknown[]) => Promise<unknown>;
    const runWithRetry = async (...args: unknown[]) => {
      try {
        return await run(...args);
      } catch (error) {
        if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error;
        return run(...args);
      }
    };
    Object.assign(pool, { [method]: runWithRetry });
  }

  return drizzle(pool);
}

let _db: ReturnType<typeof createDb> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

function getAffectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  const affectedRows = (header as { affectedRows?: unknown } | null)?.affectedRows;
  return typeof affectedRows === "number" ? affectedRows : 0;
}

function isDuplicateEntryError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const candidate = current as { code?: unknown; errno?: unknown; cause?: unknown };
    if (candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062) return true;
    current = candidate.cause;
  }
  return false;
}

function safeDbErrorCode(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const candidate = current as { code?: unknown; errno?: unknown; cause?: unknown };
    if (typeof candidate.code === "string" && /^[A-Z0-9_]{1,40}$/.test(candidate.code)) {
      return candidate.code;
    }
    if (typeof candidate.errno === "number" && Number.isInteger(candidate.errno)) {
      return `ERRNO_${candidate.errno}`;
    }
    current = candidate.cause;
  }
  return "UNKNOWN";
}

function buildUserWrite(user: InsertUser): {
  values: InsertUser;
  updateSet: Record<string, unknown>;
} {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const values: InsertUser = {
    openId: user.openId,
  };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod", "teamRole"] as const;
  type TextField = (typeof textFields)[number];

  const assignNullable = (field: TextField) => {
    const value = user[field];
    if (value === undefined) return;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  };

  textFields.forEach(assignNullable);

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = 'admin';
    updateSet.role = 'admin';
  }

  const superadminEmails = (process.env.SUPERADMIN_EMAILS ?? "lowkeydsk@gmail.com").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  const adminEmails = (process.env.ADMIN_EMAILS ?? "jrsamadh@gmail.com").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  const normalizedEmail = user.email?.trim().toLowerCase();
  if (normalizedEmail && superadminEmails.includes(normalizedEmail)) {
    values.role = "superadmin";
    updateSet.role = "superadmin";
  } else if (normalizedEmail && adminEmails.includes(normalizedEmail)) {
    values.role = "admin";
    updateSet.role = "admin";
  }

  if (!values.lastSignedIn) {
    values.lastSignedIn = new Date();
  }

  if (Object.keys(updateSet).length === 0) {
    updateSet.lastSignedIn = new Date();
  }

  return { values, updateSet };
}

export async function upsertUser(user: InsertUser): Promise<void> {
  const { values, updateSet } = buildUserWrite(user);
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }

  try {
    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error(`[Database] Failed to upsert user (${safeDbErrorCode(error)})`);
    throw error;
  }
}

// First-time JWT/Preview sync: insert only when absent so a concurrent OAuth or
// first sync on another instance is never overwritten.
export async function createUserIfAbsent(
  user: InsertUser,
): Promise<{ inserted: boolean }> {
  const { values } = buildUserWrite(user);
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  try {
    await db.insert(users).values(values);
    return { inserted: true };
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      return { inserted: false };
    }
    console.error(`[Database] Failed to create user (${safeDbErrorCode(error)})`);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function ensureConfiguredUserRole(email: string | null | undefined): Promise<void> {
  if (!email) return;
  const normalizedEmail = email.trim().toLowerCase();
  const superadminEmails = (process.env.SUPERADMIN_EMAILS ?? "lowkeydsk@gmail.com").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  const adminEmails = (process.env.ADMIN_EMAILS ?? "jrsamadh@gmail.com").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  const role = superadminEmails.includes(normalizedEmail) ? "superadmin" : adminEmails.includes(normalizedEmail) ? "admin" : null;
  if (!role) return;
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(users).set({ role }).where(sql`LOWER(${users.email}) = ${normalizedEmail}`);
}

// Conditional role update: called only when teamRole changes or 401 clears it,
// so unchanged refreshes never write DB or invalidate other instances' TTL.
// The existing unique openId bounds this update to at most one row.
export async function updateUserTeamRole(
  openId: string,
  expectedRole: string | null,
  teamRole: string | null,
  lastSignedIn: Date,
): Promise<{ updated: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const result = await db.update(users).set({ teamRole, lastSignedIn }).where(and(
    eq(users.openId, openId),
    expectedRole === null ? isNull(users.teamRole) : eq(users.teamRole, expectedRole),
  ));
  return { updated: getAffectedRows(result) === 1 };
}

// TODO: add feature queries here as your schema grows.

export type NewOrderInput = {
  reference: string;
  customerName: string;
  phone: string;
  whatsapp: string;
  email?: string;
  province: string;
  city: string;
  bairro: string;
  postalCode: string;
  amount: number;
  paymentMethod: "mpesa" | "emola";
  items: Array<{ productId?: string; name: string; price: number; quantity?: number }>;
};

export async function createOrder(input: NewOrderInput): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  await db.transaction(async (tx) => {
    const result = await tx.insert(orders).values({
      reference: input.reference,
      customerName: input.customerName,
      phone: input.phone,
      whatsapp: input.whatsapp,
      email: input.email ?? null,
      province: input.province,
      city: input.city,
      bairro: input.bairro,
      postalCode: input.postalCode,
      amount: input.amount.toFixed(2),
      paymentMethod: input.paymentMethod,
      paymentStatus: "pending",
      orderStatus: "new",
    });
    const header = (Array.isArray(result) ? result[0] : result) as { insertId?: number | string };
    const orderId = Number(header.insertId);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) throw new Error("Could not create order record");
    if (input.items.length) {
      await tx.insert(orderItems).values(input.items.map((item) => ({
        orderId,
        productId: item.productId ?? null,
        productName: item.name,
        unitPrice: item.price.toFixed(2),
        quantity: item.quantity ?? 1,
      })));
    }
  });
}

export async function updateOrderPayment(
  reference: string | undefined,
  paymentId: string | undefined,
  status: PaytedPaymentStatus,
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const whereClause = reference ? eq(orders.reference, reference) : paymentId ? eq(orders.paymentId, paymentId) : null;
  if (!whereClause) return;
  // Payment states are terminal once resolved. A delayed duplicate webhook
  // must never downgrade a completed/failed/cancelled order back to pending.
  await db.update(orders).set({
    paymentStatus: status,
    ...(paymentId ? { paymentId } : {}),
    ...(status === "completed" ? { orderStatus: "confirmed" as const } : {}),
    ...(status === "cancelled" ? { orderStatus: "cancelled" as const } : {}),
  }).where(and(whereClause, eq(orders.paymentStatus, "pending")));
}

export async function getOrderPaymentStatus(reference: string): Promise<PaytedPaymentStatus | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const result = await db.select({ status: orders.paymentStatus }).from(orders).where(eq(orders.reference, reference)).limit(1);
  return result[0]?.status;
}
