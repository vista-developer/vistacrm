-- Data fix, no schema change (plan 22 3.3, question 10 answered yes). A deal that has an ACCEPTED
-- quotation takes its billing interval, currency and price from it. Quotation_vat is added on top of the
-- net, so vatMode becomes ADDED and the deal's price is the net (Deal_vat_split: netAmount = amount).
-- No audit rows (raw SQL).
UPDATE "Deal" d
SET "billingInterval" = q."billingInterval",
    "currency" = q."currency",
    "vatMode" = 'ADDED',
    "vatRate" = q."vatRate",
    "vatAmount" = q."vatAmount",
    "netAmount" = q."total" - q."vatAmount",
    "amount" = q."total" - q."vatAmount"
FROM "Quotation" q
WHERE q."dealId" = d."id"
  AND q."status" = 'ACCEPTED'
  AND (d."billingInterval" IS DISTINCT FROM q."billingInterval"
    OR d."currency" IS DISTINCT FROM q."currency"
    OR d."vatMode" <> 'ADDED'
    OR d."vatRate" IS DISTINCT FROM q."vatRate"
    OR d."vatAmount" IS DISTINCT FROM q."vatAmount"
    OR d."netAmount" IS DISTINCT FROM q."total" - q."vatAmount"
    OR d."amount" IS DISTINCT FROM q."total" - q."vatAmount");
