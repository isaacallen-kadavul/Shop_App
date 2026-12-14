ALTER TYPE "UserRole" ADD VALUE 'BRANCH_ADMIN';

CREATE TABLE "Store" (
  "id" UUID NOT NULL,
  "key" VARCHAR(40) NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Store_key_key" ON "Store"("key");
CREATE INDEX "Store_enabled_idx" ON "Store"("enabled");

ALTER TABLE "User" ADD COLUMN "branchId" UUID;
CREATE INDEX "User_branchId_idx" ON "User"("branchId");
ALTER TABLE "User" ADD CONSTRAINT "User_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ServiceZone" (
  "id" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "polygon" JSONB NOT NULL,
  "boundaryVersion" INTEGER NOT NULL DEFAULT 1,
  "approved" BOOLEAN NOT NULL DEFAULT false,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ServiceZone_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceZone_storeId_name_key" ON "ServiceZone"("storeId", "name");
CREATE INDEX "ServiceZone_enabled_approved_idx" ON "ServiceZone"("enabled", "approved");
ALTER TABLE "ServiceZone" ADD CONSTRAINT "ServiceZone_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ServiceSession" (
  "id" UUID NOT NULL,
  "tokenHash" CHAR(64) NOT NULL,
  "storeId" UUID NOT NULL,
  "boundaryVersion" INTEGER NOT NULL,
  "accuracyMeters" DOUBLE PRECISION NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ServiceSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceSession_tokenHash_key" ON "ServiceSession"("tokenHash");
CREATE INDEX "ServiceSession_expiresAt_idx" ON "ServiceSession"("expiresAt");
CREATE INDEX "ServiceSession_storeId_expiresAt_idx" ON "ServiceSession"("storeId", "expiresAt");
ALTER TABLE "ServiceSession" ADD CONSTRAINT "ServiceSession_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "BranchInventory" (
  "id" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "productId" UUID NOT NULL,
  "stockQuantity" INTEGER NOT NULL DEFAULT 0,
  "priceMinorOverride" INTEGER,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BranchInventory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BranchInventory_stock_nonnegative_check" CHECK ("stockQuantity" >= 0),
  CONSTRAINT "BranchInventory_price_nonnegative_check" CHECK ("priceMinorOverride" IS NULL OR "priceMinorOverride" >= 0)
);
CREATE UNIQUE INDEX "BranchInventory_storeId_productId_key" ON "BranchInventory"("storeId", "productId");
CREATE INDEX "BranchInventory_storeId_active_stockQuantity_idx" ON "BranchInventory"("storeId", "active", "stockQuantity");
ALTER TABLE "BranchInventory" ADD CONSTRAINT "BranchInventory_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BranchInventory" ADD CONSTRAINT "BranchInventory_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN "storeId" UUID;
CREATE INDEX "Order_storeId_createdAt_idx" ON "Order"("storeId", "createdAt");
ALTER TABLE "Order" ADD CONSTRAINT "Order_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;
