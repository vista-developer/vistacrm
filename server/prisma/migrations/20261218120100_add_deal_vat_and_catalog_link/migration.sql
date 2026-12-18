-- Deal VAT option and stored split, and an optional link to one catalog service or package.
-- Hand-written. Raw SQL: the backfill and the Deal CHECK constraints.

-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "netAmount" DECIMAL(14,2),
ADD COLUMN     "packageId" UUID,
ADD COLUMN     "serviceId" UUID,
ADD COLUMN     "vatAmount" DECIMAL(14,2),
ADD COLUMN     "vatMode" "VatMode" NOT NULL DEFAULT 'ADDED',
ADD COLUMN     "vatRate" DECIMAL(5,2);

-- CreateIndex
CREATE INDEX "Deal_serviceId_idx" ON "Deal"("serviceId");

-- CreateIndex
CREATE INDEX "Deal_packageId_idx" ON "Deal"("packageId");

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ServicePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill. Until now Deal.amount meant the price without VAT, so every existing deal becomes
-- vatMode ADDED (the column default) at 5.00 percent. Zero-decimal currencies get whole VAT
-- (the list is the 0-decimal entries of SUPPORTED_CURRENCIES in src/settings/currencies.ts).
UPDATE "Deal" SET
  "vatRate"   = 5.00,
  "netAmount" = "amount",
  "vatAmount" = round("amount" * 5.00 / 100,
                      CASE WHEN "currency" IN ('BIF','CLP','DJF','GNF','ISK','JPY','KMF','KRW',
                                               'PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF')
                           THEN 0 ELSE 2 END)
WHERE "amount" IS NOT NULL;

-- Raw SQL: CHECK constraints.
-- Deal_vat_split: the four figures are all null or all set. Written so no branch can evaluate to NULL:
-- the second branch tests IS NOT NULL on every column before it compares them, and "vatMode" is NOT NULL.
-- Deal_one_catalog_item: num_nonnulls never returns NULL.
ALTER TABLE "Deal"
  ADD CONSTRAINT "Deal_vat_split" CHECK (
    ("amount" IS NULL AND "vatRate" IS NULL AND "netAmount" IS NULL AND "vatAmount" IS NULL)
    OR ("amount" IS NOT NULL AND "vatRate" IS NOT NULL AND "netAmount" IS NOT NULL AND "vatAmount" IS NOT NULL
        AND "vatRate" >= 0 AND "vatRate" <= 100 AND "netAmount" >= 0 AND "vatAmount" >= 0
        AND (("vatMode" = 'ADDED' AND "netAmount" = "amount")
          OR ("vatMode" = 'INCLUDED' AND "netAmount" + "vatAmount" = "amount")))),
  ADD CONSTRAINT "Deal_one_catalog_item" CHECK (num_nonnulls("serviceId", "packageId") <= 1);
