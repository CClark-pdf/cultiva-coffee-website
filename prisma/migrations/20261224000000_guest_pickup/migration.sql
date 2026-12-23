ALTER TABLE "Order" ADD COLUMN "isGuest" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "guestDeadline" TIMESTAMP(3),
  ADD CONSTRAINT "guest_pickup_only" CHECK (NOT "isGuest" OR
    ("userId" IS NULL AND channel='PICKUP' AND "paymentChoice" IS NOT NULL AND "usedPoints"=0 AND "earnedPoints"=0));
CREATE INDEX "Order_guest_deadline" ON "Order" ("guestDeadline") WHERE "guestDeadline" IS NOT NULL;

CREATE TABLE "GuestPickup" (
  "orderId" TEXT PRIMARY KEY REFERENCES "Order"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "phoneKey" TEXT NOT NULL,
  "trackingHash" TEXT NOT NULL UNIQUE,
  "returnReason" TEXT,
  "holdMinutes" INTEGER NOT NULL CHECK ("holdMinutes" BETWEEN 5 AND 60)
);
CREATE INDEX "GuestPickup_phoneKey_idx" ON "GuestPickup" ("phoneKey");

CREATE TABLE "GuestChallenge" (
  "phoneKey" TEXT PRIMARY KEY,
  challenge TEXT NOT NULL UNIQUE,
  "codeHash" TEXT NOT NULL,
  "proofHash" TEXT,
  failures INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "GuestChallenge_expiresAt_idx" ON "GuestChallenge" ("expiresAt");
