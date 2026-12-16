-- Raw SQL that Prisma cannot express: CHECK constraints for accounts and tags.

ALTER TABLE "Account" ADD CONSTRAINT "Account_not_own_parent_check"
  CHECK ("parentAccountId" IS NULL OR "parentAccountId" <> "id");

ALTER TABLE "Account" ADD CONSTRAINT "Account_trn_format_check"
  CHECK ("trn" IS NULL OR "trn" ~ '^[0-9]{15}$');

ALTER TABLE "Account" ADD CONSTRAINT "Account_normalized_domain_check"
  CHECK ("normalizedDomain" IS NULL OR ("normalizedDomain" = lower("normalizedDomain") AND "normalizedDomain" NOT LIKE 'www.%'));

ALTER TABLE "Account" ADD CONSTRAINT "Account_country_format_check"
  CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');

ALTER TABLE "Account" ADD CONSTRAINT "Account_name_not_blank_check"
  CHECK (btrim("name") <> '');

ALTER TABLE "Tag" ADD CONSTRAINT "Tag_normalized_name_lower_check"
  CHECK ("normalizedName" = lower("normalizedName"));

ALTER TABLE "Tag" ADD CONSTRAINT "Tag_name_not_blank_check"
  CHECK (btrim("name") <> '');

-- Exactly one entity link. Later features drop and recreate this with the new FK columns.
ALTER TABLE "EntityTag" ADD CONSTRAINT "EntityTag_exactly_one_link"
  CHECK (num_nonnulls("accountId") = 1);
