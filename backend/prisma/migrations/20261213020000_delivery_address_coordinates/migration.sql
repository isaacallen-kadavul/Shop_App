ALTER TABLE "Address" ADD COLUMN "deliveryLatitude" DOUBLE PRECISION;
ALTER TABLE "Address" ADD COLUMN "deliveryLongitude" DOUBLE PRECISION;
ALTER TABLE "Address" ADD CONSTRAINT "Address_delivery_coordinates_check"
  CHECK (("deliveryLatitude" IS NULL AND "deliveryLongitude" IS NULL) OR ("deliveryLatitude" BETWEEN -90 AND 90 AND "deliveryLongitude" BETWEEN -180 AND 180));
