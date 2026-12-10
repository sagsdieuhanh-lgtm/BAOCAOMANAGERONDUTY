-- Applied to existing MANAGER Supabase project on 2026-12-10.
CREATE TABLE public.ops_shift_report_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 service_date date NOT NULL CHECK (service_date >= DATE '2026-12-01'),
 shift text NOT NULL CHECK (shift IN ('Sáng','Tối')),
 revision integer NOT NULL CHECK (revision > 0),
 report_data jsonb NOT NULL CHECK (jsonb_typeof(report_data)='object' AND octet_length(report_data::text)<=1000000),
 saved_by uuid NOT NULL DEFAULT auth.uid(), saved_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(service_date,shift,revision),
 CHECK (report_data->>'date'=service_date::text AND report_data->>'shift'=shift AND report_data->>'revision'=revision::text AND report_data->'complete'='true'::jsonb),
 CHECK (jsonb_typeof(report_data->'items')='array' AND jsonb_array_length(report_data->'items')=9 AND jsonb_typeof(report_data->'criteria')='array' AND jsonb_array_length(report_data->'criteria')=10)
);
ALTER TABLE public.ops_shift_report_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ops_shift_report_history FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.ops_shift_report_history TO authenticated;
GRANT USAGE,SELECT ON SEQUENCE public.ops_shift_report_history_id_seq TO authenticated;
CREATE POLICY shift_report_read ON public.ops_shift_report_history FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL AND ops_internal.my_unit() IN ('ADMIN','DH'));
CREATE POLICY shift_report_insert ON public.ops_shift_report_history FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND saved_by=auth.uid() AND ops_internal.my_unit() IN ('ADMIN','DH'));
CREATE VIEW public.ops_shift_report_latest WITH (security_invoker=true) AS SELECT DISTINCT ON (service_date,shift) id,service_date,shift,revision,report_data,saved_by,saved_at FROM public.ops_shift_report_history ORDER BY service_date,shift,revision DESC;
REVOKE ALL ON public.ops_shift_report_latest FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ops_shift_report_latest TO authenticated;
NOTIFY pgrst,'reload schema';