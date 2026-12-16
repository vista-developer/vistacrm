-- One default pipeline per company.
CREATE UNIQUE INDEX "Pipeline_one_default_per_company" ON "Pipeline"("companyId") WHERE "isDefault";
-- At most one Won and one Lost stage per pipeline.
CREATE UNIQUE INDEX "PipelineStage_one_won_one_lost" ON "PipelineStage"("pipelineId", "type") WHERE "type" <> 'OPEN';
-- A removed stage's name can be used again.
CREATE UNIQUE INDEX "PipelineStage_active_name" ON "PipelineStage"("pipelineId", "normalizedName") WHERE "archivedAt" IS NULL;

ALTER TABLE "Pipeline" ADD CONSTRAINT "Pipeline_name_not_blank_check" CHECK (btrim("name") <> '');
ALTER TABLE "PipelineStage"
  ADD CONSTRAINT "PipelineStage_name_not_blank_check" CHECK (btrim("name") <> ''),
  ADD CONSTRAINT "PipelineStage_normalized_name_lower_check" CHECK ("normalizedName" = lower("normalizedName")),
  ADD CONSTRAINT "PipelineStage_position_check" CHECK ("position" >= 0),
  ADD CONSTRAINT "PipelineStage_probability_check" CHECK (
    "probability" BETWEEN 0 AND 100
    AND ("type" <> 'WON' OR "probability" = 100)
    AND ("type" <> 'LOST' OR "probability" = 0)),
  ADD CONSTRAINT "PipelineStage_key_open_check" CHECK ("systemKey" IS NULL OR "type" = 'OPEN'),
  ADD CONSTRAINT "PipelineStage_fixed_not_archived_check" CHECK (
    "archivedAt" IS NULL OR ("type" = 'OPEN' AND "systemKey" IS NULL));
