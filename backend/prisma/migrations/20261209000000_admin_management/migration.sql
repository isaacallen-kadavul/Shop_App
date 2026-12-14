ALTER TABLE "Product"
ADD COLUMN "description" TEXT;

CREATE TABLE "InventoryAdjustment" (
  "id" UUID NOT NULL,
  "productId" UUID NOT NULL,
  "adminId" UUID,
  "previousStock" INTEGER NOT NULL,
  "newStock" INTEGER NOT NULL,
  "change" INTEGER NOT NULL,
  "reason" VARCHAR(300) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryAdjustment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InventoryAdjustment_stock_nonnegative_check" CHECK ("previousStock" >= 0 AND "newStock" >= 0),
  CONSTRAINT "InventoryAdjustment_change_check" CHECK ("change" = "newStock" - "previousStock")
);

CREATE INDEX "InventoryAdjustment_productId_createdAt_idx"
ON "InventoryAdjustment"("productId", "createdAt");

CREATE INDEX "InventoryAdjustment_adminId_createdAt_idx"
ON "InventoryAdjustment"("adminId", "createdAt");

ALTER TABLE "InventoryAdjustment"
ADD CONSTRAINT "InventoryAdjustment_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InventoryAdjustment"
ADD CONSTRAINT "InventoryAdjustment_adminId_fkey"
FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
