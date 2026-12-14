ALTER TYPE "UserRole" ADD VALUE 'SUPER_ADMIN';
ALTER TYPE "UserRole" ADD VALUE 'BRANCH_1_STAFF';
ALTER TYPE "UserRole" ADD VALUE 'BRANCH_2_STAFF';

CREATE TYPE "ServiceZoneVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'SUPERSEDED');

ALTER TABLE "Store" ADD COLUMN "latitude" DOUBLE PRECISION;
ALTER TABLE "Store" ADD COLUMN "longitude" DOUBLE PRECISION;
ALTER TABLE "Store" ADD COLUMN "boundaryVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Store" ADD CONSTRAINT "Store_coordinates_check"
  CHECK (("latitude" IS NULL AND "longitude" IS NULL) OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180));

ALTER TABLE "ServiceZone" ALTER COLUMN "polygon" DROP NOT NULL;

CREATE TABLE "ServiceZoneVersion" (
  "id" UUID NOT NULL,
  "zoneId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "polygon" JSONB NOT NULL,
  "status" "ServiceZoneVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "createdById" UUID,
  "publishedById" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedAt" TIMESTAMP(3),
  CONSTRAINT "ServiceZoneVersion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceZoneVersion_zoneId_version_key" ON "ServiceZoneVersion"("zoneId", "version");
CREATE INDEX "ServiceZoneVersion_zoneId_status_createdAt_idx" ON "ServiceZoneVersion"("zoneId", "status", "createdAt");
ALTER TABLE "ServiceZoneVersion" ADD CONSTRAINT "ServiceZoneVersion_zoneId_fkey"
  FOREIGN KEY ("zoneId") REFERENCES "ServiceZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceZoneVersion" ADD CONSTRAINT "ServiceZoneVersion_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ServiceZoneVersion" ADD CONSTRAINT "ServiceZoneVersion_publishedById_fkey"
  FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
