\set ON_ERROR_STOP on
begin;
do $$
begin
  if jsonb_array_length(public.credit_finance_catalog())<>1
     or exists(select from capital_private.partner_features where enabled)
     or has_function_privilege('anon','public.partner_funnel_read(text,text,uuid,integer,uuid)','execute')
     or has_function_privilege('authenticated','public.partner_external_projection(text,uuid,uuid,boolean,timestamptz)','execute')
     or has_table_privilege('authenticated','capital_private.partner_commissions','select')
  then raise exception 'default activation or grants'; end if;
end $$;

update capital_private.partner_features set enabled=true;
update capital_private.commercial_settings set interface_enabled=true;
insert into capital_private.commercial_operators values
  ('11111111-0000-4000-8000-000000000001'),('11111111-0000-4000-8000-000000000002')
  on conflict do nothing;
insert into capital_private.partner_financial_operators select * from capital_private.commercial_operators;

do $$
declare
  admin uuid := '11111111-0000-4000-8000-000000000001';
  manager uuid := '11111111-0000-4000-8000-000000000002';
  organization uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  subject uuid := gen_random_uuid();
  beneficiary uuid;
  partner uuid;
  lead uuid;
  reference uuid := gen_random_uuid();
  referral_id uuid := gen_random_uuid();
  opportunity uuid;
  rule uuid;
  commission uuid;
  receipt jsonb;
  referral jsonb;
  payment jsonb;
  v_projection jsonb;
  v_event uuid;
  v_time timestamptz;
  v_snapshot jsonb;
  v_entry jsonb;
  v_amount numeric;
  stages text[] := array['analysis','proposal','approved','contracted','disbursed','revenue_recognized','revenue_received'];
  amounts numeric[] := array[0,500000,500000,500000,500000,20000,20000];
begin
  receipt := public.subscriber_receive_event('local',jsonb_build_object(
    'schema_version','1.0','type','subscriber.activated.v1','event_id',gen_random_uuid(),'activation_id',gen_random_uuid(),
    'source',jsonb_build_object('system','fcc_imob','organization_id',organization,'subscription_id',gen_random_uuid(),'responsible_id',subject),
    'subscriber_kind','agency','activated_at',clock_timestamp(),
    'sharing',jsonb_build_object('revision',1,'purpose','subscriber_commercial_outreach','evidence_id',gen_random_uuid(),'notice_version','fixture'),
    'organization',jsonb_build_object('display_name','Imobiliária de teste'),
    'contact',jsonb_build_object('display_name','Contato sintético','allowed_channels',jsonb_build_array('email'),
      'email','synthetic-partner@example.test')), repeat('a',64));
  lead := (receipt#>>'{receipt,commercial_lead_id}')::uuid;
  if lead is null or exists(select from capital_private.commercial_partners) then raise exception 'automatic approval'; end if;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'aal','aal1')::text,true);
  begin
    perform public.commercial_launch_status();
    raise exception 'launch status exposed without MFA';
  exception when insufficient_privilege then null; end;
  begin
    perform public.partner_funnel_action(lead,1,'assign',jsonb_build_object('note','Distribuição de teste','responsible',admin));
    raise exception 'MFA was bypassed';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'aal','aal2')::text,true);
  if public.commercial_launch_status()->'features'->>'funnel' is distinct from 'true'
    or (public.partner_funnel_read(null,'unapproached',null,0,lead)->>'total')::int<>1
  then raise exception 'commercial status or first-approach queue inconsistent'; end if;
  perform public.partner_funnel_action(lead,1,'assign',jsonb_build_object('note','Distribuição de teste','responsible',admin));
  update capital_private.partner_funnel set preferred_channels='{}' where lead_id=lead;
  v_projection := public.partner_funnel_read(null,null,null,0,lead);
  if v_projection#>'{items,0,channels}' is distinct from '[]'::jsonb or v_projection#>>'{items,0,email}' is not null
  then raise exception 'contact outside latest preference'; end if;
  update capital_private.partner_funnel set preferred_channels=null where lead_id=lead;
  perform public.partner_funnel_action(lead,2,'attempt','{"note":"Contato comercial sintético","channel":"email"}');
  perform public.partner_funnel_action(lead,3,'stage','{"note":"Contato registrado","stage":"contacted"}');
  perform public.partner_funnel_action(lead,4,'meeting_scheduled',jsonb_build_object('note','Reunião sintética','due',clock_timestamp()+interval '1 day'));
  if (public.partner_funnel_read(null,'meeting_pending',null,0,lead)->>'total')::int<>1
  then raise exception 'pending meeting queue'; end if;
  perform public.partner_funnel_action(lead,5,'stage','{"note":"Interesse documentado","stage":"interested"}');
  perform public.partner_funnel_action(lead,6,'stage','{"note":"Qualificação de teste","stage":"qualifying"}');
  perform public.partner_funnel_action(lead,7,'stage','{"note":"Revisão comercial de teste","stage":"review"}');
  perform public.partner_funnel_action(lead,8,'meeting_held','{"note":"Reunião sintética realizada"}');
  if (public.partner_funnel_read(null,'meeting_held',null,0,lead)->>'total')::int<>1
    or (public.partner_funnel_read(null,'meeting_pending',null,0,lead)->>'total')::int<>0
  then raise exception 'completed meeting queue'; end if;
  v_entry := '{"note":"Acordo sintético aprovado","display_name":"Imobiliária de teste",
    "partner_type":"agency","legal_type":"company","products":["home_equity"]}';
  begin
    perform public.partner_funnel_action(lead,9,'approve',v_entry);
    raise exception 'self approval was allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'aal','aal2')::text,true);
  partner := public.partner_funnel_action(lead,9,'approve',v_entry);
  perform public.partner_funnel_action(lead,10,'access',jsonb_build_object(
    'note','Acesso sintético','subject',subject,'refer',true,'read',true,'statement',true));
  if public.partner_external_can_refer('local',organization,subject) is not true or
     public.partner_external_can_refer('local',other_org,subject) is not false then
    raise exception 'portal scope';
  end if;

  referral := jsonb_build_object('case_reference',reference,'origin','partner_portal','product','home_equity','requested_amount','500000.00');
  receipt := public.partner_receive_referral('local',organization,subject,referral_id,referral);
  if receipt is distinct from public.partner_receive_referral('local',organization,subject,referral_id,referral)
    then raise exception 'non idempotent receipt'; end if;
  if (select count(*) from capital_private.partner_opportunities where case_reference=reference)<>1 then
    raise exception 'duplicate opportunity'; end if;
  select id into strict opportunity from capital_private.partner_opportunities where case_reference=reference;
  if (public.partner_operations_read('open',null,0,opportunity)->>'total')::int<>1
    or (public.partner_operations_read('stalled',null,0,opportunity)->>'total')::int<>0
  then raise exception 'operation queue selection'; end if;
  begin
    perform public.partner_receive_referral('local',organization,subject,referral_id,referral || '{"requested_amount":"550000.00"}');
    raise exception 'changed event replay accepted';
  exception when sqlstate 'PT409' then null; end;
  perform public.partner_receive_referral('local',organization,subject,gen_random_uuid(),referral || '{"requested_amount":"510000.00"}');
  select id into strict v_event from capital_private.partner_attribution_claims where opportunity_id=opportunity;
  perform public.partner_operation_action(opportunity,'resolve_claim',jsonb_build_object(
    'claim_id',v_event,'decision','duplicate','evidence','Conferência sintética da indicação'));
  perform public.partner_operation_action(opportunity,'clear_legacy','{"evidence":"Conferência sintética dos ledgers legados"}');
  perform public.partner_operation_action(opportunity,'assign',jsonb_build_object('user_id',admin,'evidence','Atribuição sintética'));
  beneficiary := public.partner_operation_action(null,'beneficiary',jsonb_build_object(
    'name','Beneficiário sintético','evidence','Acordo sintético 001','partner_id',partner));
  perform public.partner_operation_action(null,'beneficiary_access',jsonb_build_object(
    'evidence','Permissão sintética de extrato','beneficiary',beneficiary,'subject',subject,'active',true));
  perform public.partner_operation_action(opportunity,'entitlement',jsonb_build_object(
    'evidence','Direito econômico sintético','beneficiary',beneficiary,'allocation_bps',10000));
  if exists(select from capital_private.partner_commissions) then raise exception 'implicit obligation'; end if;
  v_time := clock_timestamp();
  begin
    perform public.partner_operation_action(opportunity,'economic',jsonb_build_object(
      'event','revenue_received','amount',20000,'evidence','Recibo sintético fora de ordem','evidence_key',gen_random_uuid(),'occurred_at',v_time));
    raise exception 'out-of-order accepted';
  exception when sqlstate 'PT409' then null; end;
  for i in 1..cardinality(stages) loop
    perform public.partner_operation_action(opportunity,'economic',jsonb_build_object(
      'event',stages[i],'amount',amounts[i],'evidence','Evidência econômica sintética','evidence_key',gen_random_uuid(),'occurred_at',v_time));
  end loop;

  v_entry := jsonb_build_object('agreement_reference','Acordo sintético 001','product','home_equity',
    'basis','credit','gross_pct',4,'deduction_pct',16.33,'partner_pct',25,'valid_from',now()-interval '1 day',
    'valid_until',now()+interval '90 days','recognition_event','revenue_received','rounding','half_up',
    'reversal_policy','proportional','terms','Regra exclusivamente sintética de teste');
  rule := public.partner_rule_action('draft',null,v_entry);
  begin
    perform public.partner_commission_action(opportunity,beneficiary,'recognize',jsonb_build_object(
      'rule_id',rule,'evidence','Reconhecimento sintético','evidence_key',gen_random_uuid()));
    raise exception 'draft was applied';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'aal','aal2')::text,true);
  perform public.partner_rule_action('approve',rule,'{"evidence":"Aprovação financeira de teste"}');
  v_entry := jsonb_build_object('rule_id',rule,'evidence','Reconhecimento sintético','evidence_key',gen_random_uuid());
  commission := public.partner_commission_action(opportunity,beneficiary,'recognize',v_entry);
  if commission<>public.partner_commission_action(opportunity,beneficiary,'recognize',v_entry) then
    raise exception 'recognition replay'; end if;
  begin
    perform public.partner_commission_action(opportunity,beneficiary,'recognize',v_entry || jsonb_build_object('evidence_key',gen_random_uuid()));
    raise exception 'second recognition';
  exception when invalid_parameter_value then null; end;
  select snapshot into strict v_snapshot from capital_private.partner_commissions where id=commission;
  if ((v_snapshot->>'gross')::numeric,(v_snapshot->>'deduction')::numeric,(v_snapshot->>'net')::numeric,
      (v_snapshot->>'commission')::numeric,(v_snapshot->>'retained')::numeric)
     is distinct from (20000::numeric,3266::numeric,16734::numeric,4183.50::numeric,12550.50::numeric)
  then raise exception 'unexpected decimal calculation'; end if;
  if capital_private.partner_round(1.005,'half_even')<>1 or capital_private.partner_round(1.005,'half_up')<>1.01 then
    raise exception 'rounding policy'; end if;

  perform public.partner_commission_action(opportunity,beneficiary,'payable',jsonb_build_object(
    'evidence','Conciliação sintética','evidence_key',gen_random_uuid()));
  perform public.partner_commission_action(opportunity,beneficiary,'payment_review',jsonb_build_object(
    'evidence','Conferência solicitada em teste','evidence_key',gen_random_uuid()));
  payment := jsonb_build_object('evidence','Comprovante sintético único','evidence_key',gen_random_uuid());
  begin
    perform public.partner_commission_action(opportunity,beneficiary,'payment',payment);
    raise exception 'payment self approval';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'aal','aal2')::text,true);
  perform public.partner_commission_action(opportunity,beneficiary,'payment',payment);
  perform public.partner_commission_action(opportunity,beneficiary,'payment',payment);
  if (select count(*) from capital_private.partner_commission_entries where commission_id=commission and action='payment')<>1
    then raise exception 'duplicate payment'; end if;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'aal','aal1')::text,true);
  begin
    perform public.partner_payment_receipt_attach(commission,'255044462d312e370a');
    raise exception 'receipt attached without MFA';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'aal','aal2')::text,true);
  if public.partner_payment_receipt_attach(commission,'255044462d312e370a') is not true or
     public.partner_payment_receipt_attach(commission,'255044462d312e370a') is not false
    then raise exception 'receipt replay'; end if;
  begin
    perform public.partner_payment_receipt_attach(commission,'255044462d312e360a');
    raise exception 'existing receipt replaced';
  exception when sqlstate 'PT409' then null; end;
  if not (public.partner_payment_receipt_read('local',organization,subject,commission) ? 'file') or
     public.partner_payment_receipt_read('local',other_org,subject,commission) is not null or
     public.partner_payment_receipt_read('local',organization,gen_random_uuid(),commission) is not null
    then raise exception 'receipt disclosure'; end if;
  if (select count(*) from capital_private.partner_payment_receipt_reads where commission_id=commission)<>1
    then raise exception 'receipt download missing audit'; end if;
  begin
    perform public.partner_reconcile_legacy(opportunity,'33333333-0000-4000-8000-000000000001','Reconciliação sintética');
    raise exception 'overlapping ledger accepted';
  exception when sqlstate 'PT409' then null; end;

  v_projection := public.partner_external_projection('local',organization,subject,true);
  if v_projection#>>'{items,0,state}' is distinct from 'paid' or v_projection::text ~ '(retained|deduction|Comprovante)' or
     public.partner_external_projection('local',other_org,subject,true) is not null or
     public.partner_external_projection('local',organization,gen_random_uuid(),true) is not null
  then raise exception 'statement disclosure'; end if;
  foreach v_amount in array array[5000,15000] loop
    v_event := gen_random_uuid();
    perform public.partner_operation_action(opportunity,'economic',jsonb_build_object(
      'event','revenue_reversed','amount',v_amount,'evidence','Estorno econômico sintético','evidence_key',v_event,'occurred_at',clock_timestamp()));
    perform public.partner_commission_action(opportunity,beneficiary,'reverse',jsonb_build_object(
      'evidence','Estorno sintético conciliado','evidence_key',v_event));
  end loop;
  if (select sum(amount) from capital_private.partner_commission_entries where commission_id=commission and action='reverse')<>-4183.50
    or (select state from capital_private.partner_commissions where id=commission)<>'reversed'
    or (select snapshot from capital_private.partner_commissions where id=commission) is distinct from v_snapshot
  then raise exception 'compensating entries'; end if;

  v_event := lead;
  perform public.partner_funnel_action(v_event,(select revision from capital_private.partner_funnel where lead_id=v_event),'contact_effective',
    '{"note":"Resposta sintética confirmada","channel":"email"}');
  begin
    perform public.partner_funnel_action(v_event,(select revision from capital_private.partner_funnel where lead_id=v_event),'service_end',
      '{"note":"Encerramento sem abertura"}');
    raise exception 'completed without service start';
  exception when invalid_parameter_value then null; end;
  perform public.partner_funnel_action(v_event,(select revision from capital_private.partner_funnel where lead_id=v_event),'service_start',
    '{"note":"Atendimento sintético iniciado"}');
  update capital_private.partner_history set occurred_at=clock_timestamp()-interval '2 hours'
    where lead_id=v_event and action='service_start';
  if (public.partner_funnel_read(null,null,null,0,v_event)#>>'{items,0,service_in_progress}')::boolean is not true
  then raise exception 'service not marked in progress'; end if;
  perform public.partner_funnel_action(v_event,(select revision from capital_private.partner_funnel where lead_id=v_event),'service_end',
    '{"note":"Atendimento sintético concluído"}');
  perform public.partner_funnel_action(lead,(select revision from capital_private.partner_funnel where lead_id=lead),'stage','{"note":"Suspensão sintética da parceria","stage":"suspended"}');
  if public.partner_external_can_refer('local',organization,subject) or
    public.partner_external_projection('local',organization,subject,false) is not null or
    public.partner_external_projection('local',organization,subject,true) is null
  then raise exception 'suspension access'; end if;
  perform public.partner_operation_action(null,'beneficiary_access',jsonb_build_object(
    'evidence','Revogação sintética de extrato','beneficiary',beneficiary,'subject',subject,'active',false));
  if public.partner_external_projection('local',organization,subject,true)->'items' <> '[]'::jsonb then
    raise exception 'revoked statement access'; end if;

  if public.partner_payment_receipt_read('local',organization,subject,commission) is not null then
    raise exception 'revoked receipt access';
  end if;

  v_projection := public.partner_dashboard(now()-interval '1 day',clock_timestamp()+interval '1 day',organization);
  if (v_projection->>'eligible')::int<>1 or (v_projection->>'approved')::int<>1
    or (v_projection->>'requested_credit')::numeric<>500000
    or (v_projection->>'average_first_attempt_days')::numeric is null
    or (v_projection->>'overdue_followups')::int<>0
    or (v_projection->>'effective_contacts')::int<>1
    or (v_projection->>'services_completed')::int<>1
    or (v_projection->>'average_completed_service_hours')::numeric<>2 then raise exception 'dashboard totals'; end if;
end $$;

-- A version created before the current Storage path constraint represents a historical Nextcloud file.
alter table public.document_versions disable trigger check_document_version_path;
insert into public.document_versions(id,lead_id,doc_name,version,file_path,original_filename,mime_type)
values ('53000000-0000-4000-8000-000000000001','33333333-0000-4000-8000-000000000001',
  'Histórico sintético',1,'leads/Sintetico-A/Cliente-00000001/Documento/v1-sintetico.pdf','sintetico.pdf','application/pdf');
alter table public.document_versions enable trigger check_document_version_path;
do $$
declare v_lead uuid := '33333333-0000-4000-8000-000000000001';
begin
  perform set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000004","aal":"aal2"}',true);
  begin
    perform public.archive_legacy_lead_document(v_lead,'Histórico sintético');
    raise exception 'other team archived a document';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000003","aal":"aal1"}',true);
  begin
    perform public.archive_legacy_lead_document(v_lead,'Histórico sintético');
    raise exception 'document archived without MFA';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000003","aal":"aal2"}',true);
  if public.archive_legacy_lead_document(v_lead,'Histórico sintético')<>1 or
     public.archive_legacy_lead_document(v_lead,'Histórico sintético')<>0 then
    raise exception 'document archive replay';
  end if;
  if not exists(select from public.document_versions where lead_id=v_lead and doc_name='Histórico sintético'
      and archived_at is not null and file_path like 'leads/%') or
     (select count(*) from capital_private.legacy_document_archive_audit where lead_id=v_lead)<>1 then
    raise exception 'archive changed the historical path or lost audit';
  end if;
end $$;
do $test$
declare
  sample jsonb := '[{"client_name":"Importação teste","phone":"(11) 99999-9888"},
    {"client_name":"Repetição teste","phone":"+55 11 99999-9888"},
    {"client_name":"","email":"inválido","desired_credit":"malformado"}]';
  result jsonb;
  count_before int;
begin
  if has_function_privilege('anon','public.legacy_lead_import(jsonb,boolean)','EXECUTE') then
    raise exception 'anonymous spreadsheet import allowed';
  end if;
  perform set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000001","aal":"aal1"}',true);
  begin
    perform public.legacy_lead_import(sample,false);
    raise exception 'spreadsheet import allowed without MFA';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000001","aal":"aal2"}',true);
  select count(*) into count_before from public.leads;
  result := public.legacy_lead_import(sample,false);
  if result#>'{rows,0,errors}'<>'[]'::jsonb or result#>>'{rows,1,errors,0}'<>'duplicado'
    or jsonb_array_length(result#>'{rows,2,errors}')<>3 or (select count(*) from public.leads)<>count_before then
    raise exception 'wrong spreadsheet preview';
  end if;
  if (public.legacy_lead_import(sample,true)->>'inserted')::int<>1 then
    raise exception 'wrong spreadsheet commit';
  end if;
  if (public.legacy_lead_import(sample,true)->>'inserted')::int<>0
    or (select count(*) from public.leads)<>count_before+1
    or (select count(*) from public.proposal_history h join public.leads l on l.id=h.lead_id
        where l.client_name='Importação teste' and h.action='lead_imported')<>1 then
    raise exception 'spreadsheet replay or audit invalid';
  end if;
end $test$;

rollback;
