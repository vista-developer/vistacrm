-- Raw SQL that Prisma cannot express: action format CHECK and append-only triggers for AuditLog.

ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_action_format_check"
  CHECK ("action" ~ '^[a-z]+\.[a-z_]+$');

CREATE FUNCTION "audit_log_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$;

CREATE TRIGGER "AuditLog_no_change" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION "audit_log_append_only"();
CREATE TRIGGER "AuditLog_no_truncate" BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_log_append_only"();
