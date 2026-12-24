-- The first form let a CSV job with a NULL delimiter through (NULL in a CHECK counts as passing). Make it strict.
ALTER TABLE "ImportJob" DROP CONSTRAINT "ImportJob_delimiter";
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_delimiter" CHECK (
  ("format" = 'CSV' AND "delimiter" IS NOT NULL AND "delimiter" IN (',', ';', E'\t'))
  OR ("format" = 'XLSX' AND "delimiter" IS NULL)
);
