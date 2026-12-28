CREATE TABLE `orders` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(100) NOT NULL,
  `customerName` varchar(128) NOT NULL,
  `phone` varchar(18) NOT NULL,
  `whatsapp` varchar(18) NOT NULL,
  `email` varchar(256),
  `province` varchar(40) NOT NULL,
  `city` varchar(50) NOT NULL,
  `bairro` varchar(80) NOT NULL,
  `postalCode` varchar(12) NOT NULL,
  `amount` decimal(12,2) NOT NULL,
  `paymentMethod` enum('mpesa','emola') NOT NULL,
  `paymentId` varchar(128),
  `paymentStatus` enum('pending','completed','failed','cancelled') NOT NULL DEFAULT 'pending',
  `orderStatus` enum('new','confirmed','preparing','shipped','delivered','cancelled') NOT NULL DEFAULT 'new',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), UNIQUE KEY `orders_reference_unique` (`reference`), KEY `orders_payment_id_idx` (`paymentId`), KEY `orders_created_at_idx` (`createdAt`)
);
--> statement-breakpoint
CREATE TABLE `order_items` (
  `id` int NOT NULL AUTO_INCREMENT,
  `orderId` int NOT NULL,
  `productId` varchar(80),
  `productName` varchar(128) NOT NULL,
  `unitPrice` decimal(12,2) NOT NULL,
  `quantity` int NOT NULL DEFAULT 1,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), KEY `order_items_order_id_idx` (`orderId`)
);
