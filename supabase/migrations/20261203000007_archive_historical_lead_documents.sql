-- Document versions that refer to the historical store are archived with their metadata intact.
create table capital_private.legacy_document_archive_audit (
  id bigint generated always as identity primary key,
  lead_id uuid not null,
  document_name text not null,
  versions uuid[] not null,
  actor uuid not null,
  archived_at timestamptz not null
);
alter table capital_private.legacy_document_archive_audit enable row level security;
revoke all on capital_private.legacy_document_archive_audit from public,anon,authenticated,service_role;

create function public.archive_legacy_lead_document(p_lead uuid,p_name text) returns integer
language plpgsql security definer set search_path='' as $$
declare
  v_versions uuid[];
  v_archived timestamptz := clock_timestamp();
begin
  if not public.is_operational_user() or coalesce(auth.jwt()->>'aal','')<>'aal2'
     or not public.can_access_lead_file(auth.uid(),p_lead) then raise insufficient_privilege; end if;
  if p_name is null or length(p_name) not between 1 and 250 then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_lead||':'||p_name,0));
  if not exists(select from public.document_versions where lead_id=p_lead and doc_name=p_name
     and file_path like 'leads/%') then raise invalid_parameter_value; end if;
  with archived as (
    update public.document_versions set archived_at=v_archived,is_current=false
      where lead_id=p_lead and doc_name=p_name and archived_at is null
      returning id
  )
  select array_agg(id) into v_versions from archived;
  if v_versions is null then return 0; end if;
  insert into capital_private.legacy_document_archive_audit(lead_id,document_name,versions,actor,archived_at)
    values(p_lead,p_name,v_versions,auth.uid(),v_archived);
  return cardinality(v_versions);
end $$;
revoke all on function public.archive_legacy_lead_document(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.archive_legacy_lead_document(uuid,text) to authenticated;
