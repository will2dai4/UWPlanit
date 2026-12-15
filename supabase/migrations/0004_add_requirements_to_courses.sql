-- -----------------------------------------------------------------------------
-- 0004_add_requirements_to_courses.sql — Add requirement text, and/or structure and archived flag
-- -----------------------------------------------------------------------------

ALTER TABLE public.courses
ADD COLUMN IF NOT EXISTS prerequisite_tree JSONB,
ADD COLUMN IF NOT EXISTS requirements_text TEXT,
ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.courses.prerequisite_tree IS 'Prerequisites as nested and/or groups (see RequirementNode in src/types/course.ts)';
COMMENT ON COLUMN public.courses.requirements_text IS 'Original requirements text from the UW API';
COMMENT ON COLUMN public.courses.archived IS 'True when UW no longer lists the course. Kept because saved plans may use it';
COMMENT ON COLUMN public.courses.terms IS 'Up to 6 most recent UW term codes the course was scheduled in, newest first (e.g., 1269 = Fall 2026)';
