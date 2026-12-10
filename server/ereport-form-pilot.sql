-- E-REPORT FORM pilot. Isolated, append-only drafts; no modification to MANAGER or legacy Firebase data.
BEGIN;
CREATE TABLE public.ereport_form_drafts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 service_date date NOT NULL,
 flight_key text NOT NULL CHECK(length(flight_key) BETWEEN 3 AND 100),
 form_id text NOT NULL CHECK(form_id IN ('fsags421','fsags423','fsags551','fsags54','fsags94','fsags208')),
 revision integer NOT NULL CHECK(revision>0),
 template_commit text NOT NULL CHECK(template_commit='bd4e3a0f3ac8bdbed29a6159b6aff4cc1b5aeabe'),
 flight_snapshot jsonb NOT NULL CHECK(jsonb_typeof(flight_snapshot)='object' AND octet_length(flight_snapshot::text)<=20000),
 field_values jsonb NOT NULL CHECK(jsonb_typeof(field_values)='object' AND octet_length(field_values::text)<=300000),
 saved_by uuid NOT NULL DEFAULT auth.uid(),
 saved_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(service_date,flight_key,form_id,revision)
);
ALTER TABLE public.ereport_form_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ereport_form_drafts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.ereport_form_drafts TO authenticated;
GRANT USAGE ON SEQUENCE public.ereport_form_drafts_id_seq TO authenticated;
CREATE POLICY ereport_pilot_read ON public.ereport_form_drafts FOR SELECT TO authenticated
 USING ((SELECT auth.uid()) IS NOT NULL AND (SELECT ops_internal.my_unit())='ADMIN');
CREATE POLICY ereport_pilot_insert ON public.ereport_form_drafts FOR INSERT TO authenticated
 WITH CHECK (saved_by=(SELECT auth.uid()) AND (SELECT auth.uid()) IS NOT NULL AND (SELECT ops_internal.my_unit())='ADMIN');
COMMIT;
NOTIFY pgrst,'reload schema';
