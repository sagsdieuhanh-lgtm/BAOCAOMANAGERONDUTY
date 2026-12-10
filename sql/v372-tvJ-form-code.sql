-- Apply before releasing V3.72; preserves all existing form codes and rows.
BEGIN;
ALTER TABLE public.ops_ereport_revisions DROP CONSTRAINT ops_ereport_revisions_form_code_check, ADD CONSTRAINT ops_ereport_revisions_form_code_check CHECK (form_code IN ('fsags421','fsags423','fsags551','fsags54','bbbt','tvj_gof_035'));
COMMIT;
