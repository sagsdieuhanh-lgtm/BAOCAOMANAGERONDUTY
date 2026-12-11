-- V3.95: read-only full operational archive, same authorized scope as ops_manager_archive_now.
-- No auth credentials, tokens, document-library files or EREPORT local values are accessed.
begin;
create or replace function public.ops_manager_full_backup()
returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare payload jsonb := '{}'::jsonb; t text; rows jsonb;
begin
 if auth.uid() is null or coalesce(ops_internal.my_unit(),'') not in ('ADMIN','DH') then
   raise exception 'NOT_AUTHORIZED' using errcode='42501';
 end if;
 foreach t in array array['ops_flights','ops_gse_capacity','ops_staff_capacity','ops_controls','ops_day_status','ops_daily_totals','ops_airline_totals','ops_forecast_snapshots','ops_doorclose_times','ops_schedule_uploads','ops_report_notes','ops_gse_issues','ops_warehouse_cargo_plan','ops_shift_transport','ops_shift_transport_v2','ops_shift_transport_rows','ops_unit_forecasts','ops_unit_quick_reports','ops_shuttle_delete_audit','ops_service_contracts','ops_report_history','ops_shuttle_zalo_delivery','ops_shuttle_reason_audit','ops_shift_report_history','ops_ereport_revisions','ops_staff_norms','ops_minimum_service_norms','ops_daily_archive','ops_archive_settings'] loop
   execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r',t) into rows;
   payload := payload || jsonb_build_object(t,rows);
 end loop;
 return jsonb_build_object('schema','sags-manager-cloud-full-v1','captured_at',statement_timestamp(),'tables',payload);
end;
$function$;
revoke all on function public.ops_manager_full_backup() from public,anon;
grant execute on function public.ops_manager_full_backup() to authenticated;
commit;
