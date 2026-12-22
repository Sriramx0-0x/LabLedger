-- Least privilege + row-level security. Run as the OWNER by scripts/db-apply.ts,
-- after the roles exist. Safe to run again.
--
--   labledger            OWNER: schema, seed, backups. Bypasses RLS (owners do, unless FORCEd).
--   labledger_app        the running app for teachers / system work. Only the grants the code
--                        uses. Can't DROP, ALTER, TRUNCATE, or switch triggers off (not the owner),
--                        and can't UPDATE/DELETE audit rows even if the triggers were gone.
--   labledger_student    every STUDENT request. RLS shows only rows that belong to the user id
--                        set for the transaction (app.user_id). Not set → sees nothing.

-- ───────────── start from zero, then grant exactly what's needed ─────────────
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM labledger_app, labledger_student;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO labledger_app, labledger_student;

-- reference data: read-only for both
GRANT SELECT ON "Subject", "Section", "Batch", "LabProgram", "LabSlot" TO labledger_app, labledger_student;

-- the app (teacher + system paths)
GRANT SELECT ON "User", "Teacher", "TeacherSubject", "Student" TO labledger_app;
-- column-level grant: sign out, and change a password (only the signed-in person's own: see the
-- trigger in audit.sql). Never a role, a name or a login.
GRANT UPDATE ("sessionVersion", "passwordHash", "mustChangePassword") ON "User" TO labledger_app;
GRANT SELECT, INSERT, UPDATE ON "LabSession", "LabEntry" TO labledger_app;
GRANT SELECT, UPDATE ON "Sheet" TO labledger_app; -- teachers review sheets; only students create them
GRANT SELECT, INSERT ON "MarkEdit", "AuditEvent" TO labledger_app; -- insert-only: history can't be rewritten

-- students: their own rows only (RLS below decides which rows)
GRANT SELECT ON "Student", "LabEntry", "Sheet" TO labledger_student;
-- every column of a lab except "secret": whoever has it can make QR codes at home
GRANT SELECT (id, "subjectId", "batchId", "labNumber", "teacherId", status, "lastHeartbeat", "openedAt", "closedAt",
              "lockedAt", "lockedById") ON "LabSession" TO labledger_student;
-- check in (an entry starts with no marks), then save what the readers and the C judge decide.
-- Never attendance, the portal marks or "a teacher set this"; audit.sql adds "never over a saved mark".
GRANT INSERT (id, "sessionId", "studentId", present, "scannedAt", "codeMarkByTeacher", "updatedAt") ON "LabEntry" TO labledger_student;
GRANT UPDATE ("recordMark", "testMark", "codeMark", "updatedAt") ON "LabEntry" TO labledger_student;
GRANT INSERT ON "Sheet" TO labledger_student;
GRANT UPDATE (status, "readMark", reason, reasons, readings, focus, "decidedBy", "decidedAt") ON "Sheet" TO labledger_student;
GRANT SELECT, INSERT, DELETE ON "StudentNote" TO labledger_student;
-- appearance: read + upsert their own row. No DELETE (nothing needs it), and the app role gets
-- nothing at all: only student requests ever touch this table.
GRANT SELECT, INSERT, UPDATE ON "StudentPreference" TO labledger_student;

-- C programs. Teachers write problems and tests (through the app role, after the
-- subject check in src/lib/teacher.ts). Students may read published problems and ONLY
-- the visible example tests: hidden tests decide the mark, so the student role can't
-- read them at all, even through a bug in our code. Grading reads them as the app role.
GRANT SELECT, INSERT, UPDATE, DELETE ON "LabProblem", "ProblemTest" TO labledger_app;
GRANT SELECT ON "CodeSubmission" TO labledger_app; -- teachers read submitted code; only students submit
GRANT SELECT ON "LabProblem", "ProblemTest" TO labledger_student;
GRANT SELECT, INSERT ON "CodeSubmission" TO labledger_student; -- no UPDATE/DELETE: attempts can't be undone

-- ───────────── row-level security ─────────────
-- "Whose request is this?" The app sets it per transaction (src/lib/db.ts asStudent()).
CREATE OR REPLACE FUNCTION labledger_user_id() RETURNS text
LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.user_id', true), '') $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Student', 'LabSession', 'LabEntry', 'Sheet', 'StudentNote', 'StudentPreference',
                           'LabProblem', 'ProblemTest', 'CodeSubmission'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    -- the app role keeps full row access (its checks live in src/lib/authz.ts)
    EXECUTE format('DROP POLICY IF EXISTS app_all ON %I', t);
    EXECUTE format('CREATE POLICY app_all ON %I TO labledger_app USING (true) WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS student_own ON %I', t);
  END LOOP;
END $$;

-- A student sees their own Student row...
CREATE POLICY student_own ON "Student" TO labledger_student
  USING ("userId" = labledger_user_id());

-- ...the labs held for their own batch...
CREATE POLICY student_own ON "LabSession" TO labledger_student
  USING ("batchId" IN (SELECT "batchId" FROM "Student")); -- "Student" is itself filtered to their own row

-- ...their own lab entries (and may only write entries that are theirs, in their batch's labs)...
CREATE POLICY student_own ON "LabEntry" TO labledger_student
  USING ("studentId" IN (SELECT id FROM "Student"))
  WITH CHECK ("studentId" IN (SELECT id FROM "Student") AND "sessionId" IN (SELECT id FROM "LabSession"));

-- ...sheets on their own entries...
CREATE POLICY student_own ON "Sheet" TO labledger_student
  USING ("entryId" IN (SELECT id FROM "LabEntry"))
  WITH CHECK ("entryId" IN (SELECT id FROM "LabEntry"));

-- ...and their own calendar notes.
CREATE POLICY student_own ON "StudentNote" TO labledger_student
  USING ("studentId" IN (SELECT id FROM "Student"))
  WITH CHECK ("studentId" IN (SELECT id FROM "Student"));

-- ...and their own appearance settings.
CREATE POLICY student_own ON "StudentPreference" TO labledger_student
  USING ("studentId" IN (SELECT id FROM "Student"))
  WITH CHECK ("studentId" IN (SELECT id FROM "Student"));

-- ...published C problems...
CREATE POLICY student_own ON "LabProblem" TO labledger_student
  USING ("published");

-- ...only the VISIBLE example tests of a published problem (hidden ones never)...
CREATE POLICY student_own ON "ProblemTest" TO labledger_student
  USING ("visible" AND "problemId" IN (SELECT id FROM "LabProblem"));

-- ...and their own code submissions, only on their own entries.
CREATE POLICY student_own ON "CodeSubmission" TO labledger_student
  USING ("entryId" IN (SELECT id FROM "LabEntry"))
  WITH CHECK ("entryId" IN (SELECT id FROM "LabEntry"));

-- ───────────── class average without exposing classmates ─────────────
-- Students may compare against the class average, but must never receive another
-- student's marks. This function runs as its OWNER (security definer) so it can read
-- the batch, and returns marks with NO student id or name, only:
--   - for the caller's own batch (from app.user_id, not a parameter they could change)
--   - only closed labs, and only labs with at least 5 students present
--     (with fewer, the "average" would give someone's mark away)
-- (dropped first: CREATE OR REPLACE can't change the columns a function returns)
DROP FUNCTION IF EXISTS labledger_classmate_marks(text);
CREATE FUNCTION labledger_classmate_marks(p_subject text)
RETURNS TABLE (lab_number int, present boolean, record_mark double precision, test_mark double precision,
               portal_mark1 double precision, portal_mark2 double precision, code_mark double precision)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s."labNumber", e."present", e."recordMark", e."testMark", e."portalMark1", e."portalMark2", e."codeMark"
  FROM "LabSession" s
  JOIN "LabEntry" e ON e."sessionId" = s.id
  WHERE s."subjectId" = p_subject
    AND s.status = 'CLOSED'
    AND s."batchId" = (SELECT "batchId" FROM "Student" WHERE "userId" = labledger_user_id())
    AND (SELECT count(*) FROM "LabEntry" c WHERE c."sessionId" = s.id AND c."present") >= 5
$$;
REVOKE ALL ON FUNCTION labledger_classmate_marks(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION labledger_classmate_marks(text) TO labledger_student;
GRANT EXECUTE ON FUNCTION labledger_user_id() TO labledger_app, labledger_student;
