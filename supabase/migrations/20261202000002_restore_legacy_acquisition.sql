-- Keep receipt admission and both records of a public financing submission in one transaction.
create table capital_private.legacy_public_receipts (
  channel text not null check(channel in ('credit','financing','prospect')),
  request_key text not null check(request_key ~ '^[0-9a-f]{64}$'),
  content_hash text not null check(content_hash ~ '^[0-9a-f]{64}$'),
  protocol text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(channel,request_key)
);
alter table capital_private.legacy_public_receipts enable row level security;
revoke all on capital_private.legacy_public_receipts from public,anon,authenticated,service_role;

create function public.legacy_acquisition_submit(
  p_channel text,p_key text,p_hash text,p_client text,p_payload jsonb,p_crm jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_receipt capital_private.legacy_public_receipts;
  v_finance public.financing_leads;
  v_protocol text;
  v_rate jsonb;
begin
  if p_channel is null or p_channel not in ('credit','financing','prospect')
     or p_key is null or p_key !~ '^[0-9a-f]{64}$'
     or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
     or p_client is null or p_client !~ '^[0-9a-f]{64}$' then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended('legacy-acquisition:'||p_channel||':'||p_key,0));
  select * into v_receipt from capital_private.legacy_public_receipts
    where channel=p_channel and request_key=p_key;
  if found then
    if v_receipt.content_hash<>p_hash then raise exception 'request_conflict' using errcode='PT409'; end if;
    return jsonb_build_object('ok',true,'protocol',v_receipt.protocol);
  end if;
  v_rate := public.consume_public_rate_limit('legacy-acquisition:'||p_channel,p_client,12,900);
  if v_rate->'allowed' is distinct from 'true'::jsonb then
    return jsonb_build_object('ok',false,'retry',v_rate->'retryAfterSeconds');
  end if;
  if p_channel='prospect' then
    if p_payload->'lgpd_consent' is distinct from 'true'::jsonb or
       p_payload->'privacy_consent' is distinct from 'true'::jsonb then raise invalid_parameter_value; end if;
    perform pg_advisory_xact_lock(hashtextextended('legacy-prospect-email:'||(p_payload->>'email'),0));
    perform pg_advisory_xact_lock(hashtextextended('legacy-prospect-phone:'||(p_payload->>'phone'),0));
    perform public.create_broker_prospect_public(p_payload);
    v_protocol := 'PAR-'||upper(left(p_key,12));
  else
    if p_channel='financing' then
      if p_payload->'consent_accepted' is distinct from 'true'::jsonb then raise invalid_parameter_value; end if;
      v_finance := jsonb_populate_record(null::public.financing_leads,p_payload);
      insert into public.financing_leads(full_name,whatsapp,email,journey_type,property_selected,
        purchase_timeline,property_purpose,property_type,property_condition,property_value,down_payment,
        financing_amount,property_city,property_state,has_fgts,monthly_family_income,work_profile,combine_income,
        previous_simulation,purchase_proposal_in_progress,best_contact_time,consent_accepted,consent_text_version,
        lead_temperature,source,landing_page,utm_source,utm_medium,utm_campaign,utm_content,utm_term,submission_id,
        idempotency_key,simulation_id,term_months,term_years,amortization_system,annual_reference_rate,
        monthly_reference_rate,estimated_payment,estimated_first_payment,estimated_last_payment,
        suggested_monthly_income,customer_monthly_income,simulation_settings_updated_at,
        simulation_disclaimer_version,simulated_at,accepted_simulation,form_started_at,lead_submitted_at)
      values(v_finance.full_name,v_finance.whatsapp,v_finance.email,v_finance.journey_type,v_finance.property_selected,
        v_finance.purchase_timeline,v_finance.property_purpose,v_finance.property_type,v_finance.property_condition,
        v_finance.property_value,v_finance.down_payment,v_finance.financing_amount,v_finance.property_city,
        v_finance.property_state,v_finance.has_fgts,v_finance.monthly_family_income,v_finance.work_profile,
        v_finance.combine_income,v_finance.previous_simulation,v_finance.purchase_proposal_in_progress,
        v_finance.best_contact_time,true,v_finance.consent_text_version,v_finance.lead_temperature,
        'site_financiamento',v_finance.landing_page,v_finance.utm_source,v_finance.utm_medium,v_finance.utm_campaign,
        v_finance.utm_content,v_finance.utm_term,v_finance.submission_id,p_key,v_finance.simulation_id,
        v_finance.term_months,v_finance.term_years,v_finance.amortization_system,v_finance.annual_reference_rate,
        v_finance.monthly_reference_rate,v_finance.estimated_payment,v_finance.estimated_first_payment,
        v_finance.estimated_last_payment,v_finance.suggested_monthly_income,v_finance.monthly_family_income,
        v_finance.simulation_settings_updated_at,v_finance.simulation_disclaimer_version,v_finance.simulated_at,
        v_finance.accepted_simulation,v_finance.form_started_at,clock_timestamp());
      v_protocol := v_finance.submission_id;
    else v_protocol := 'CRE-'||upper(left(p_key,12)); end if;
    perform public.create_public_credit_lead(p_crm);
  end if;
  insert into capital_private.legacy_public_receipts(channel,request_key,content_hash,protocol)
    values(p_channel,p_key,p_hash,v_protocol);
  return jsonb_build_object('ok',true,'protocol',v_protocol);
end $$;
revoke execute on function public.legacy_acquisition_submit(text,text,text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.legacy_acquisition_submit(text,text,text,text,jsonb,jsonb) to service_role;

-- Browser submissions use the first-party adapter to validate origin, consent, volume and retries.
revoke execute on function public.create_public_credit_lead(jsonb),public.create_broker_prospect_public(jsonb)
  from public,anon,authenticated;
drop policy if exists "Public partner form can create broker prospects" on public.broker_prospects;
