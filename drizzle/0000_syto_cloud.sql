CREATE TABLE "User" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "role" TEXT NOT NULL DEFAULT 'user' CHECK ("role" IN ('user', 'admin')),
  "passwordHash" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
--> statement-breakpoint
CREATE TABLE "Category" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE "Dish" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "categoryId" INTEGER NOT NULL REFERENCES "Category"("id") ON DELETE RESTRICT,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "price" INTEGER NOT NULL CHECK ("price" >= 0),
  "weight" TEXT NOT NULL,
  "imageUrl" TEXT,
  "available" INTEGER NOT NULL DEFAULT 1 CHECK ("available" IN (0, 1)),
  "createdAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updatedAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE ("categoryId", "name")
);
--> statement-breakpoint
CREATE TABLE "Order" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "address" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "comment" TEXT,
  "status" TEXT NOT NULL DEFAULT 'NEW' CHECK ("status" IN ('NEW', 'PREPARING', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED')),
  "subtotal" INTEGER NOT NULL CHECK ("subtotal" >= 0),
  "deliveryFee" INTEGER NOT NULL CHECK ("deliveryFee" >= 0),
  "total" INTEGER NOT NULL CHECK ("total" = "subtotal" + "deliveryFee"),
  "checkoutKey" TEXT UNIQUE,
  "createdAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updatedAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
--> statement-breakpoint
CREATE TABLE "OrderItem" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "orderId" INTEGER NOT NULL REFERENCES "Order"("id") ON DELETE CASCADE,
  "dishId" INTEGER REFERENCES "Dish"("id") ON DELETE SET NULL,
  "name" TEXT NOT NULL,
  "price" INTEGER NOT NULL CHECK ("price" >= 0),
  "quantity" INTEGER NOT NULL CHECK ("quantity" > 0)
);
--> statement-breakpoint
CREATE INDEX "Order_userId_createdAt_idx" ON "Order" ("userId", "createdAt");
--> statement-breakpoint
CREATE INDEX "Order_status_createdAt_idx" ON "Order" ("status", "createdAt");
--> statement-breakpoint
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem" ("orderId");
--> statement-breakpoint
CREATE INDEX "OrderItem_dishId_idx" ON "OrderItem" ("dishId");
--> statement-breakpoint
CREATE TABLE "_SiteImport" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "digest" TEXT NOT NULL
);
