CREATE TABLE "SiteImage" (
  "slot" TEXT PRIMARY KEY CHECK ("slot" IN ('hero','cart','story','gcash')),
  "bytes" BYTEA NOT NULL,
  "alt" TEXT NOT NULL,
  "phone" TEXT,
  "version" TEXT NOT NULL,
  CHECK (("slot"='gcash' AND "phone" IS NOT NULL AND "phone" ~ '^09[0-9]{9}$') OR ("slot"<>'gcash' AND "phone" IS NULL))
);
ALTER TABLE "Order" ADD COLUMN "paymentChoice" TEXT CHECK ("paymentChoice" IN ('Cash','GCash')),
  ADD COLUMN "gcashReference" TEXT;
CREATE UNIQUE INDEX "Order_gcashReference_key" ON "Order"("gcashReference");
