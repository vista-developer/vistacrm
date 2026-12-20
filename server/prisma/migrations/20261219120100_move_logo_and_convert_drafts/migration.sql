-- Feature 19a, part 2: moves the company logo onto BrandImage and converts existing drafts to the
-- block-JSON content. Safe to run once; it only touches rows that still have the old shape.

-- 1. Logo. COMPANY_BRANDING used to hold { "logo": { storageKey, contentType, byteSize, width, height,
--    uploadedAt } }; it becomes { "logo": { "imageId": "<BrandImage id>" } }. The stored file is not
--    moved: BrandImage.storageKey is the same key. sha256 is a placeholder (64 zeros) for the migrated
--    rows only: the original bytes are not read here. Rows with "logo": null are left as they are.
DO $$
DECLARE
  r RECORD;
  new_id uuid;
BEGIN
  FOR r IN
    SELECT "id", "companyId", "value" FROM "Setting"
    WHERE "key" = 'COMPANY_BRANDING' AND jsonb_typeof("value"->'logo') = 'object'
      AND ("value"->'logo') ? 'storageKey'
  LOOP
    new_id := gen_random_uuid();
    INSERT INTO "BrandImage" ("id", "companyId", "kind", "storageKey", "contentType", "byteSize",
                              "width", "height", "sha256", "name", "createdById", "createdAt")
    VALUES (new_id, r."companyId", 'LOGO', r."value"->'logo'->>'storageKey',
            r."value"->'logo'->>'contentType', (r."value"->'logo'->>'byteSize')::int,
            (r."value"->'logo'->>'width')::int, (r."value"->'logo'->>'height')::int,
            repeat('0', 64), 'Logo', NULL,
            COALESCE((r."value"->'logo'->>'uploadedAt')::timestamptz, now()));
    UPDATE "Setting"
    SET "value" = jsonb_build_object('logo', jsonb_build_object('imageId', new_id::text)),
        "updatedAt" = now()
    WHERE "id" = r."id";
  END LOOP;
END $$;

-- 2. Drafts. Every draft gets a "Classic" content (no template, no cover) with one PRICING section and
--    one TERMS section holding the old terms text as one paragraph (or no blocks), and terms = NULL.
--    Non-draft rows are not touched: the freeze trigger would refuse it and their PDF is stored.
UPDATE "Quotation" q
SET "content" = jsonb_build_object(
      'schema', 1,
      'template', jsonb_build_object(
        'id', NULL, 'name', 'Classic', 'numberPrefix', NULL,
        'primaryColor', '#1E9E4F', 'accentColor', '#0B3D5C', 'pricingStyle', 'DETAILED',
        'cover', jsonb_build_object('submittedToLabel', 'Submitted to', 'serviceLabel', 'Service :-')),
      'fields', jsonb_build_object('serviceTitle', NULL, 'contractPeriod', NULL),
      'sections', jsonb_build_array(
        jsonb_build_object('id', gen_random_uuid()::text, 'kind', 'PRICING', 'enabled', true,
          'title', NULL, 'newPage', false, 'blocks', '[]'::jsonb, 'packageIds', '[]'::jsonb),
        jsonb_build_object('id', gen_random_uuid()::text, 'kind', 'TERMS', 'enabled', true,
          'title', NULL, 'newPage', false,
          'blocks', CASE WHEN q."terms" IS NULL OR btrim(q."terms") = '' THEN '[]'::jsonb
                         ELSE jsonb_build_array(jsonb_build_object('type', 'paragraph', 'text', q."terms")) END,
          'packageIds', '[]'::jsonb)),
      'frozen', NULL),
    "terms" = NULL
WHERE q."status" = 'DRAFT' AND q."content" IS NULL;

-- 3. From now on a draft always has content.
ALTER TABLE "Quotation"
  ADD CONSTRAINT "Quotation_content_draft" CHECK ("content" IS NOT NULL OR "status" <> 'DRAFT');
