-- Reuse established templates, numbering and history. Only verified administrators handle documents.
create function public.legacy_contract_admin() returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(auth.jwt()->>'aal'='aal2',false) and public.is_operational_user()
    and public.has_role(auth.uid(),'admin'::public.app_role)
$$;
revoke all on function public.legacy_contract_admin() from public,anon;
grant execute on function public.legacy_contract_admin() to authenticated;

create policy legacy_contract_mfa on public.contract_templates as restrictive for all to authenticated
  using (public.legacy_contract_admin()) with check (public.legacy_contract_admin());
create policy legacy_contract_mfa on public.contract_template_versions as restrictive for all to authenticated
  using (public.legacy_contract_admin()) with check (public.legacy_contract_admin());
create policy legacy_contract_mfa on public.generated_contracts as restrictive for all to authenticated
  using (public.legacy_contract_admin()) with check (public.legacy_contract_admin());
create policy legacy_contract_mfa on public.contract_audit_logs as restrictive for all to authenticated
  using (public.legacy_contract_admin()) with check (public.legacy_contract_admin());

revoke insert,update,delete on public.generated_contracts from anon,authenticated;
revoke insert,update,delete on public.contract_audit_logs from anon,authenticated;
revoke all on public.contract_counters from anon,authenticated;

create or replace function public.next_contract_number() returns text language plpgsql security definer set search_path='' as $$
declare
  v_year integer := extract(year from now())::integer;
  v_next integer;
begin
  if not public.legacy_contract_admin() then raise insufficient_privilege; end if;
  insert into public.contract_counters(year,last_number) values(v_year,1)
    on conflict(year) do update set last_number=public.contract_counters.last_number+1,updated_at=now()
    returning last_number into v_next;
  return 'FCC-CTR-'||v_year||'-'||lpad(v_next::text,6,'0');
end $$;
revoke all on function public.next_contract_number() from public,anon;
grant execute on function public.next_contract_number() to authenticated;

create function public.legacy_contract_record(p_action text,p_data jsonb,p_actor uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_contract public.generated_contracts;
  v_action text;
begin
  if not exists (
    select 1 from public.profiles p join public.user_roles r on r.user_id=p.id
    where p.id=p_actor and p.approval_status='approved' and r.role='admin'
  ) then
    raise insufficient_privilege;
  end if;
  if p_action='cancel' then
    if length(trim(coalesce(p_data->>'reason',''))) not between 4 and 500 then raise invalid_parameter_value; end if;
    update public.generated_contracts set status='cancelado',cancelled_at=now(),cancelled_by=p_actor,
      cancellation_reason=trim(p_data->>'reason')
      where id=(p_data->>'id')::uuid and status<>'cancelado'
      returning * into strict v_contract;
    v_action := 'contract_cancelled';
  elsif p_action in ('draft','generate') then
    v_contract := jsonb_populate_record(null::public.generated_contracts,p_data);
    insert into public.generated_contracts(template_id,template_version_id,counterparty_name,counterparty_document,
      status,data_snapshot,created_by,contract_number,docx_file,docx_filename,generated_at)
    select v.template_id,v.id,v_contract.counterparty_name,v_contract.counterparty_document,
      case when p_action='draft' then 'rascunho' else 'gerado' end,v_contract.data_snapshot,p_actor,
      case when p_action='generate' then v_contract.contract_number end,
      case when p_action='generate' then v_contract.docx_file end,
      case when p_action='generate' then v_contract.docx_filename end,
      case when p_action='generate' then now() end
    from public.contract_template_versions v join public.contract_templates t on t.id=v.template_id
    where v.id=v_contract.template_version_id and v.status='ativo' and t.status='ativo'
      and length(v_contract.counterparty_name) between 1 and 160
      and jsonb_typeof(v_contract.data_snapshot)='object'
      and (p_action='draft' or (
        v_contract.contract_number ~ '^FCC-CTR-[0-9]{4}-[0-9]{6}$'
        and v_contract.docx_filename ~ '^[A-Za-z0-9._-]+[.]docx$'
        and v_contract.docx_file='contratos/'||v_contract.contract_number||'/'||v_contract.docx_filename))
    returning * into strict v_contract;
    v_action := case when p_action='draft' then 'contract_draft_saved' else 'contract_generated' end;
  elsif p_action in ('docx','pdf') then
    select * into strict v_contract from public.generated_contracts where id=(p_data->>'id')::uuid;
    v_action := 'contract_'||p_action||'_downloaded';
  else
    raise invalid_parameter_value;
  end if;
  insert into public.contract_audit_logs(user_id,action,entity_type,entity_id,metadata)
    values(p_actor,v_action,'contract',v_contract.id,jsonb_build_object('contract_number',v_contract.contract_number));
  return to_jsonb(v_contract);
end $$;
revoke all on function public.legacy_contract_record(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.legacy_contract_record(text,jsonb,uuid) to service_role;

-- Copy the historical 'local:' template to a private bucket, preserving its existing version.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('legacy-contract-templates','legacy-contract-templates',false,1048576,
  array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do nothing;
