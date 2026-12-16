-- Deal: value checks. closedAt against the stage type cannot be checked here
-- (the type is in another table); the service enforces it.
ALTER TABLE "Deal"
  ADD CONSTRAINT "Deal_title_not_blank" CHECK (btrim("title") <> ''),
  ADD CONSTRAINT "Deal_amount_not_negative" CHECK ("amount" IS NULL OR "amount" >= 0),
  ADD CONSTRAINT "Deal_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "Deal_lost_is_closed" CHECK ("lostReason" IS NULL OR "closedAt" IS NOT NULL),
  ADD CONSTRAINT "Deal_lost_note_needs_reason" CHECK ("lostNote" IS NULL OR "lostReason" IS NOT NULL),
  ADD CONSTRAINT "Deal_other_needs_note" CHECK (
    "lostReason" IS DISTINCT FROM 'OTHER' OR btrim(coalesce("lostNote", '')) <> '');

ALTER TABLE "Setting" ADD CONSTRAINT "Setting_key_format" CHECK ("key" ~ '^[A-Z][A-Z_]*$');

ALTER TABLE "DealStageHistory" ADD CONSTRAINT "DealStageHistory_real_move"
  CHECK ("fromStageId" IS NULL OR "fromStageId" <> "toStageId");

-- DealStageHistory is append-only: reject UPDATE, DELETE and TRUNCATE.
CREATE FUNCTION "deal_stage_history_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'DealStageHistory is append-only';
END;
$$;
CREATE TRIGGER "DealStageHistory_no_change" BEFORE UPDATE OR DELETE ON "DealStageHistory"
  FOR EACH ROW EXECUTE FUNCTION "deal_stage_history_append_only"();
CREATE TRIGGER "DealStageHistory_no_truncate" BEFORE TRUNCATE ON "DealStageHistory"
  FOR EACH STATEMENT EXECUTE FUNCTION "deal_stage_history_append_only"();

-- A tag now links to exactly one of account, contact, lead or deal.
ALTER TABLE "EntityTag"
  DROP CONSTRAINT "EntityTag_exactly_one_link",
  ADD CONSTRAINT "EntityTag_exactly_one_link"
    CHECK (num_nonnulls("accountId", "contactId", "leadId", "dealId") = 1);

-- A converted lead may have a deal; any other lead has none. Existing rows already satisfy this.
ALTER TABLE "Lead"
  DROP CONSTRAINT "Lead_conversion_targets",
  ADD CONSTRAINT "Lead_conversion_targets" CHECK (
    ("status" = 'CONVERTED' AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId") = 3)
    OR ("status" <> 'CONVERTED'
      AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId", "convertedDealId") = 0));
