ALTER TYPE "PaymentStatus" ADD VALUE 'REFUND_PENDING';
ALTER TYPE "PaymentStatus" ADD VALUE 'REFUND_FAILED';

ALTER TABLE "Payment"
ADD COLUMN "providerRefundId" VARCHAR(100);

CREATE UNIQUE INDEX "Payment_providerRefundId_key" ON "Payment"("providerRefundId");
CREATE INDEX "Payment_provider_status_updatedAt_idx" ON "Payment"("provider", "status", "updatedAt");
