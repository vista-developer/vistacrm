-- LeadSource checks that Prisma cannot express.
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_name_not_blank_check"
  CHECK (btrim("name") <> '');
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_normalized_name_lower_check"
  CHECK ("normalizedName" = lower("normalizedName"));
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_position_check"
  CHECK ("position" >= 0);
