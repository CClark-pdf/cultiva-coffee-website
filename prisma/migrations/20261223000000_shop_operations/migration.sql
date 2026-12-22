BEGIN;
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "favorites" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "points" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "options" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "discount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "earnedPoints" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "note" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "promo" TEXT,
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "usedPoints" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "agreement" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "extraHours" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Closing" (
    "date" TEXT NOT NULL,
    "cash" INTEGER NOT NULL,
    "gcash" INTEGER NOT NULL,
    "expectedCash" INTEGER NOT NULL,
    "expectedGcash" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Closing_pkey" PRIMARY KEY ("date")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRef" (
    "key" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentRef_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "Expense_date_idx" ON "Expense"("date");

-- CreateIndex
CREATE INDEX "Review_createdAt_idx" ON "Review"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Review_orderId_productId_key" ON "Review"("orderId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_requestId_key" ON "Order"("requestId");

ALTER TABLE "SiteImage" DROP CONSTRAINT "SiteImage_slot_check";
ALTER TABLE "SiteImage" ADD CONSTRAINT "SiteImage_slot_check" CHECK ("slot" IN ('hero','story','cart','logo','gcash') OR "slot" LIKE 'package-%');
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_positive" CHECK ("amount">0);
ALTER TABLE "Review" ADD CONSTRAINT "Review_stars" CHECK ("stars" BETWEEN 1 AND 5);
ALTER TABLE "User" ADD CONSTRAINT "User_points" CHECK ("points">=0);
CREATE INDEX "Audit_createdAt_idx" ON "Audit"("createdAt");
INSERT INTO "PaymentRef" ("key","orderId")
SELECT lower(trim(entry->>'reference')),o.id FROM "Order" o CROSS JOIN LATERAL jsonb_array_elements(o.payments) entry
WHERE entry->>'method'='GCash' AND (entry->>'amount')::int>0 AND entry->>'reference' IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO "PaymentRef" ("key","orderId")
SELECT lower(trim(entry->>'reference')),b.id FROM "Booking" b CROSS JOIN LATERAL jsonb_array_elements(b.payments) entry
WHERE entry->>'method'='GCash' AND (entry->>'amount')::int>0 AND entry->>'reference' IS NOT NULL ON CONFLICT DO NOTHING;
ALTER TABLE "Review" ADD FOREIGN KEY ("orderId") REFERENCES "Order"(id), ADD FOREIGN KEY ("productId") REFERENCES "Product"(id), ADD FOREIGN KEY ("userId") REFERENCES "User"(id);
ALTER TABLE "Order" ADD CONSTRAINT "Order_rewards_check" CHECK ("usedPoints">=0 AND "earnedPoints">=0 AND "discount">="usedPoints"*100);
COMMIT;
