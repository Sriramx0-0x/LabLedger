-- Database-level guarantees that application code cannot get around.
-- Applied after every `prisma db push` (pnpm db:push / db:reset) and by the seed.
-- Safe to run again: everything is CREATE OR REPLACE / DROP IF EXISTS.
--
-- Why in the database and not only in TypeScript: a bug, a forgotten check, a
-- future script, or an attacker who gets the app to run a query all go through
-- Postgres. A trigger runs for every one of them.

-- ───────────── 1. Audit tables are append-only ─────────────
-- INSERT is allowed; UPDATE, DELETE and TRUNCATE are refused.
CREATE OR REPLACE FUNCTION labledger_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit log is append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS markedit_append_only ON "MarkEdit";
CREATE TRIGGER markedit_append_only BEFORE UPDATE OR DELETE ON "MarkEdit"
  FOR EACH ROW EXECUTE FUNCTION labledger_append_only();
DROP TRIGGER IF EXISTS markedit_no_truncate ON "MarkEdit";
CREATE TRIGGER markedit_no_truncate BEFORE TRUNCATE ON "MarkEdit"
  FOR EACH STATEMENT EXECUTE FUNCTION labledger_append_only();

DROP TRIGGER IF EXISTS auditevent_append_only ON "AuditEvent";
CREATE TRIGGER auditevent_append_only BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION labledger_append_only();
DROP TRIGGER IF EXISTS auditevent_no_truncate ON "AuditEvent";
CREATE TRIGGER auditevent_no_truncate BEFORE TRUNCATE ON "AuditEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION labledger_append_only();

-- ───────────── 2. A locked lab's marks can't change ─────────────
-- Refuses: changing marks/attendance of an entry in a locked lab, adding an
-- entry to a locked lab, or deleting one.
CREATE OR REPLACE FUNCTION labledger_lab_locked() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  sid text := COALESCE(NEW."sessionId", OLD."sessionId");
BEGIN
  IF EXISTS (SELECT 1 FROM "LabSession" WHERE id = sid AND "lockedAt" IS NOT NULL) THEN
    IF TG_OP = 'UPDATE'
       AND NEW."present"     IS NOT DISTINCT FROM OLD."present"
       AND NEW."recordMark"  IS NOT DISTINCT FROM OLD."recordMark"
       AND NEW."testMark"    IS NOT DISTINCT FROM OLD."testMark"
       AND NEW."portalMark1" IS NOT DISTINCT FROM OLD."portalMark1"
       AND NEW."portalMark2" IS NOT DISTINCT FROM OLD."portalMark2"
       AND NEW."codeMark"    IS NOT DISTINCT FROM OLD."codeMark" THEN
      RETURN NEW; -- nothing that matters changed
    END IF;
    RAISE EXCEPTION 'lab % is locked: marks cannot change', sid
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS labentry_locked ON "LabEntry";
CREATE TRIGGER labentry_locked BEFORE INSERT OR UPDATE OR DELETE ON "LabEntry"
  FOR EACH ROW EXECUTE FUNCTION labledger_lab_locked();

-- ───────────── 3. Code submissions are history ─────────────
-- An attempt can't be edited after the fact (by anyone, including the app role).
DROP TRIGGER IF EXISTS codesubmission_no_update ON "CodeSubmission";
CREATE TRIGGER codesubmission_no_update BEFORE UPDATE ON "CodeSubmission"
  FOR EACH ROW EXECUTE FUNCTION labledger_append_only();

-- At most 3 graded attempts per student per lab problem (the app checks first; this is the backstop).
-- Was 5 until 2026-12-11. NOT VALID: the new limit applies to every new attempt, while
-- attempts 4-5 already made under the old rule stay as history instead of blocking this script.
ALTER TABLE "CodeSubmission" DROP CONSTRAINT IF EXISTS codesubmission_attempt_range;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'codesubmission_attempt_range3') THEN
    ALTER TABLE "CodeSubmission" ADD CONSTRAINT codesubmission_attempt_range3 CHECK ("attemptNo" BETWEEN 1 AND 3) NOT VALID;
  END IF;
END $$;

-- The rubric's numbers stay in range even if the app were bypassed.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'labproblem_rubric_range') THEN
    ALTER TABLE "LabProblem" ADD CONSTRAINT labproblem_rubric_range CHECK (
      "formatCredit" BETWEEN 0 AND 100 AND "partialCredit" BETWEEN 0 AND 100 AND "warningPenalty" BETWEEN 0 AND 50);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'problemtest_weight_range') THEN
    ALTER TABLE "ProblemTest" ADD CONSTRAINT problemtest_weight_range CHECK ("weight" BETWEEN 1 AND 10);
  END IF;
END $$;
