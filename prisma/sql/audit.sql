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

-- ───────────── 4. Marks saved by a student's own request ─────────────
-- A student's photo or program may FILL a mark, never change one: the first record/test mark stands,
-- the code mark only goes up, and one set by a teacher isn't touched. Every such write is logged with
-- who and from where (app.user_id and app.ip, set by asStudent()), so no code path can skip the log.
CREATE OR REPLACE FUNCTION labledger_student_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  change text;
BEGIN
  IF session_user <> 'labledger_student' THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (OLD."recordMark" IS NOT NULL AND NEW."recordMark" IS DISTINCT FROM OLD."recordMark")
       OR (OLD."testMark" IS NOT NULL AND NEW."testMark" IS DISTINCT FROM OLD."testMark")
       OR (NEW."codeMark" IS DISTINCT FROM OLD."codeMark"
           AND (OLD."codeMarkByTeacher" OR NEW."codeMark" IS NULL OR NEW."codeMark" < OLD."codeMark")) THEN
      RAISE EXCEPTION 'a saved mark can only be changed by a teacher' USING ERRCODE = 'insufficient_privilege';
    END IF;
    SELECT string_agg(format('%s: %s to %s', field, COALESCE(was::text, 'none'), now), '; ') INTO change
    FROM (VALUES ('recordMark', OLD."recordMark", NEW."recordMark"), ('testMark', OLD."testMark", NEW."testMark"),
                 ('codeMark', OLD."codeMark", NEW."codeMark")) AS m(field, was, now)
    WHERE was IS DISTINCT FROM now;
    IF change IS NULL THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO "AuditEvent" (id, "actorUserId", action, "targetType", "targetId", reason, ip)
  VALUES (gen_random_uuid()::text, current_setting('app.user_id'), CASE TG_OP WHEN 'INSERT' THEN 'CHECK_IN' ELSE 'MARK_AUTO' END,
          'LabEntry', NEW.id, change, NULLIF(current_setting('app.ip', true), ''));
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS labentry_student ON "LabEntry";
CREATE TRIGGER labentry_student AFTER INSERT OR UPDATE ON "LabEntry"
  FOR EACH ROW EXECUTE FUNCTION labledger_student_entry();

-- ───────────── 5. A new password signs out every device and is logged ─────────────
-- The app may only change the password of the person whose request it is.
CREATE OR REPLACE FUNCTION labledger_password_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
BEGIN
  IF session_user = 'labledger_app' AND actor IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'people can only change their own password' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW."sessionVersion" := OLD."sessionVersion" + 1;
  INSERT INTO "AuditEvent" (id, "actorUserId", action, "targetType", "targetId", ip)
  VALUES (gen_random_uuid()::text, COALESCE(actor, session_user), 'PASSWORD_CHANGE', 'User', OLD.id,
          NULLIF(current_setting('app.ip', true), ''));
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS user_password_changed ON "User";
CREATE TRIGGER user_password_changed BEFORE UPDATE ON "User"
  FOR EACH ROW WHEN (NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash") EXECUTE FUNCTION labledger_password_changed();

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
