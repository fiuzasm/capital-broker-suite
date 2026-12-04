-- Preview and commit use the same validation. Confirmed rows and their audit records share one transaction.
create function public.legacy_lead_import(p_rows jsonb, p_commit boolean default false)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_staff boolean := public.is_admin_or_manager(v_actor);
  v_digits text;
  v_phone text;
  v_email text;
  v_name text;
  v_name_key text;
  v_broker_name text;
  v_broker uuid;
  v_broker_count bigint;
  v_default_broker uuid;
  v_id uuid;
  v_row jsonb;
  v_number int := 0;
  v_result jsonb := '[]';
  v_fields text[] := array['property_value','desired_credit','monthly_income'];
  v_field text;
  v_errors text[];
  v_seen_phone text[] := '{}';
  v_seen_name text[] := '{}';
  v_inserted int := 0;
begin
  if not coalesce(public.is_operational_user(),false)
    or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500
    or pg_column_size(p_rows)>1048576 then raise invalid_parameter_value; end if;
  if not v_staff then
    select b.id into v_default_broker from public.brokers b where b.user_id=v_actor and b.status='ativo' order by b.id limit 1;
    if v_default_broker is null then
      select min(broker_id::text)::uuid into v_default_broker
        from public.get_member_broker_ids(v_actor) as membership(broker_id)
        having count(*)=1;
    end if;
    if v_default_broker is null or not public.can_access_broker(v_default_broker) then
      raise insufficient_privilege;
    end if;
  end if;
  if p_commit then perform pg_advisory_xact_lock(741228154606::bigint); end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_number := v_number+1;
    v_errors := '{}';
    v_name := btrim(coalesce(v_row->>'client_name',''));
    v_digits := regexp_replace(coalesce(v_row->>'phone',''),'[^0-9]','','g');
    if char_length(v_digits) in (12,13) and left(v_digits,2)='55' then v_digits := substr(v_digits,3); end if;
    v_phone := nullif(v_digits,'');
    v_email := nullif(lower(btrim(coalesce(v_row->>'email',''))),'');
    v_name_key := lower(regexp_replace(v_name,'[[:space:]]+',' ','g'));
    v_broker_name := nullif(btrim(coalesce(v_row->>'broker','')),'');
    v_broker := v_default_broker;

    if char_length(v_name) not between 2 and 160 then v_errors := array_append(v_errors,'nome_invalido'); end if;
    if nullif(btrim(v_row->>'phone'),'') is not null and
      (v_phone is null or char_length(v_phone) not in (10,11)) then
      v_errors := array_append(v_errors,'telefone_invalido');
    end if;
    if v_email is not null and (char_length(v_email)>254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
      v_errors := array_append(v_errors,'email_invalido');
    end if;
    if coalesce(v_row->>'client_type','') not in ('','PF','PJ') then v_errors := array_append(v_errors,'tipo_invalido'); end if;
    if char_length(coalesce(v_row->>'city',''))>160 or char_length(coalesce(v_row->>'internal_notes',''))>2000 then
      v_errors := array_append(v_errors,'texto_longo');
    end if;
    foreach v_field in array v_fields loop
      if nullif(v_row->>v_field,'') is not null and v_row->>v_field !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then
        v_errors := array_append(v_errors,v_field||'_invalido');
      end if;
    end loop;
    if v_staff and v_broker_name is not null then
      select count(*), min(b.id::text)::uuid into v_broker_count,v_broker
      from public.brokers b where lower(btrim(b.full_name))=lower(v_broker_name);
      if v_broker_count<>1 then v_errors := array_append(v_errors,'corretor_invalido'); end if;
    end if;
    if not v_staff and v_broker_name is not null and not exists (
      select from public.brokers b where b.id=v_default_broker and lower(btrim(b.full_name))=lower(v_broker_name)
    ) then v_errors := array_append(v_errors,'corretor_fora_escopo'); end if;

    if cardinality(v_errors)=0 then
      if (v_phone is not null and v_phone=any(v_seen_phone)) or
         (v_phone is null and v_name_key=any(v_seen_name)) or exists (
        select from public.leads l
        cross join lateral (select regexp_replace(coalesce(l.phone,''),'[^0-9]','','g') as digits) normalized
        where public.can_access_broker(l.broker_id) and (
          (v_phone is not null and v_phone=case when char_length(normalized.digits) in (12,13)
            and left(normalized.digits,2)='55' then substr(normalized.digits,3) else normalized.digits end)
          or (v_phone is null and normalized.digits='' and
            lower(regexp_replace(btrim(l.client_name),'[[:space:]]+',' ','g'))=v_name_key))
      ) then v_errors := array_append(v_errors,'duplicado'); end if;
    end if;

    if cardinality(v_errors)=0 then
      if v_phone is not null then v_seen_phone := array_append(v_seen_phone,v_phone);
      else v_seen_name := array_append(v_seen_name,v_name_key); end if;
      if p_commit then
        insert into public.leads(client_name,client_type,phone,email,city,broker_id,property_value,desired_credit,
          monthly_income,status,origin,internal_notes)
        values(v_name,coalesce(nullif(v_row->>'client_type',''),'PF')::public.client_type,v_phone,v_email,
          nullif(v_row->>'city',''),v_broker,nullif(v_row->>'property_value','')::numeric,
          nullif(v_row->>'desired_credit','')::numeric,nullif(v_row->>'monthly_income','')::numeric,
          'novo_lead','importacao_planilha',nullif(v_row->>'internal_notes','')) returning id into v_id;
        insert into public.proposal_history(lead_id,user_id,action,details)
          values(v_id,v_actor,'lead_imported',jsonb_build_object('line',v_number,'source','spreadsheet'));
        v_inserted := v_inserted+1;
      end if;
    end if;
    v_result := v_result || jsonb_build_array(jsonb_build_object('row',v_number,'errors',v_errors));
  end loop;
  return jsonb_build_object('rows',v_result,'inserted',v_inserted);
end;
$$;
revoke all on function public.legacy_lead_import(jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.legacy_lead_import(jsonb,boolean) to authenticated;
