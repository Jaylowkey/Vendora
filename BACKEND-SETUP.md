# Vendora — configuração do backend (etapa 1)

## O que esta etapa acrescenta

- Persistência transaccional de encomendas e respectivas linhas em `orders` e `order_items`.
- Registo da encomenda antes de solicitar o débito Payted, com referência externa única.
- Associação do identificador de pagamento Payted à encomenda.
- Actualização persistente do estado pelo webhook assinado.
- Protecção contra regressão de estados terminais causada por webhooks duplicados/atrasados.
- Consulta persistente do estado de pagamento pelo checkout.
- Verificação de consistência entre o total enviado e a soma dos itens recebidos.

## Variáveis necessárias

Configurar no ambiente do servidor (nunca no frontend):

- `DATABASE_URL`: ligação MySQL usada pelo Drizzle.
- `PAYTED_SECRET_KEY`: chave secreta sandbox/live fornecida pela Payted.
- `PAYTED_WEBHOOK_SECRET`: segredo de assinatura do webhook; se não existir, o backend usa `PAYTED_SECRET_KEY` como fallback.
- `PAYTED_API_BASE_URL`: opcional; por omissão usa `https://pay.ted.co.mz`.
- `PAYTED_APP_ID`: opcional; por omissão `1`.

## Aplicar a migração

Depois de configurar `DATABASE_URL`, executar:

```bash
pnpm db:migrate
```

A migração `drizzle/0002_orders.sql` cria as tabelas `orders` e `order_items`.

## Webhook

Configurar na Payted o endereço público:

```text
https://SEU-DOMINIO/api/payted/webhook
```

O endpoint espera `X-Payted-Signature` como HMAC-SHA256 hexadecimal do corpo HTTP bruto. Confirmar este formato e o nome exacto do cabeçalho com a documentação/conta Payted antes de activar pagamentos live.

## Limitações conhecidas — não activar live ainda

- O frontend ainda envia nome e preço dos produtos. A verificação actual só compara o total com a soma dos itens recebidos; não valida os preços contra um catálogo autoritativo no servidor. A ligação do catálogo à base de dados é obrigatória antes de produção.
- O painel `/admin` ainda guarda produtos, conteúdo e definições em `localStorage`; a próxima etapa deve migrar estes dados para a base de dados e usar os procedimentos protegidos por função administrativa.
- O checkout continua em modo sandbox até as credenciais e o contrato real do webhook serem confirmados.
- Testes de integração reais exigem `DATABASE_URL` e credenciais Payted de sandbox. Não foram executados neste ambiente porque as dependências do projecto não estavam instaladas e não havia credenciais/base de dados disponíveis.

## Supabase backend migration (December 2026)

The production Supabase project is `Vendora` (`bglkxgbgubtvbzvmknox`, `eu-west-1`). The database migrations create the initial store schema, row-level security policies, tracking number generation, order status history, and public tracking RPC.

### Environment variables

Copy `.env.example` and configure the Supabase project URL and publishable key. Keep `SUPABASE_SERVICE_ROLE_KEY` and `PAYTED_SECRET_KEY` server-side only; never use a `VITE_` prefix for either secret.

### Customer access

Customers do not need to create an account or sign in to track an order. They can use the private tracking number shown after checkout. To see the complete purchase history by email, the customer requests a one-time email code; no password is required. The `get_verified_email_order_history()` RPC returns orders only for the verified email in the Supabase Auth session.

### Administrator access

Create administrator accounts manually in Supabase Auth. Set `app_metadata.role` to `admin` or `superadmin` using a trusted administrative workflow. Do not use editable `user_metadata` for roles. Public sign-up for administrators must remain disabled.

### Tracking

Each new order receives a unique `VND-` tracking number with 128 bits of random entropy at database insert time. Status changes create a timeline event. The customer-facing page is `/rastrear` and offers copyable tracking numbers, status history, and a verified-email order history.

### Migration status

The Supabase schema and customer tracking functions are deployed. The legacy tRPC checkout and its MySQL/Drizzle order persistence still need to be migrated to a Supabase Edge Function using the server-side service-role key. Configure that key and Payted credentials before accepting production orders through the new backend.
