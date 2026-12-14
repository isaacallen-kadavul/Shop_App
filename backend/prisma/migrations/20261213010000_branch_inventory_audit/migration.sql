CREATE TABLE "BranchInventoryAdjustment" (
  "id" UUID NOT NULL,
  "inventoryId" UUID NOT NULL,
  "adminId" UUID,
  "previousStock" INTEGER NOT NULL,
  "newStock" INTEGER NOT NULL,
  "reason" VARCHAR(300) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BranchInventoryAdjustment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BranchInventoryAdjustment_stock_nonnegative_check" CHECK ("previousStock" >= 0 AND "newStock" >= 0)
);
CREATE INDEX "BranchInventoryAdjustment_inventoryId_createdAt_idx" ON "BranchInventoryAdjustment"("inventoryId", "createdAt");
ALTER TABLE "BranchInventoryAdjustment" ADD CONSTRAINT "BranchInventoryAdjustment_inventoryId_fkey"
  FOREIGN KEY ("inventoryId") REFERENCES "BranchInventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BranchInventoryAdjustment" ADD CONSTRAINT "BranchInventoryAdjustment_adminId_fkey"
  FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
