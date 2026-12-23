BEGIN;

INSERT INTO auth.users (id,email,email_confirmed_at) VALUES
 ('ade00000-0000-4000-8000-000000000001','portfolio-admin@example.invalid',now()),
 ('ade00000-0000-4000-8000-000000000002','portfolio-user@example.invalid',now());
UPDATE public.profiles SET approval_status='approved'
  WHERE id IN ('ade00000-0000-4000-8000-000000000001','ade00000-0000-4000-8000-000000000002');
INSERT INTO public.user_roles (user_id,role) VALUES ('ade00000-0000-4000-8000-000000000001','admin')
  ON CONFLICT DO NOTHING;

DO $$
DECLARE
  actor_id uuid := 'ade00000-0000-4000-8000-000000000001';
  batch_id uuid := 'ade00000-0000-4000-8000-000000000099';
  holder jsonb := '{"name":"Titular sintético Portfolio","document":"52998224725",
    "participants":[{"role":"comprador","name":"Comprador sintético"},
                    {"role":"vendedor","name":"Vendedor sintético"},
                    {"role":"anuente","name":"Anuente sintético"}]}';
  initial jsonb := '[{"revision":1,"moved":"2026-12-10","detected":"2026-12-12T10:00:00Z",
    "data":{"normalized_status":"IN_ANALYSIS","raw_status":"Em análise","current_stage":"Comitê"}}]';
  rejected jsonb := '[{"revision":1,"moved":"2026-12-10","detected":"2026-12-12T10:00:00Z",
    "data":{"normalized_status":"REJECTED","raw_status":"Reprovada"}}]';
  answer jsonb;
  lead_id_result uuid;
  cred uuid;
  gall uuid;
  hist uuid;
  existing_lead uuid;
BEGIN
  -- A and J: official CRM tables, initial stage, history and participant roles.
  answer := public.bank_import_proposal(actor_id,'creditas','synthetic-port-a','create',NULL,NULL,
    batch_id,holder,'cgi',initial,now());
  ASSERT answer->>'result'='created';
  ASSERT EXISTS (SELECT FROM public.bank_operation_audit
    WHERE operation_id=(answer->>'operation')::uuid AND action='portfolio_import'
      AND details @> '{"confirmed_admin":true}' AND NOT details ? 'confirmed_mfa');
  lead_id_result := (answer->>'lead')::uuid;
  cred := (answer->>'operation')::uuid;
  ASSERT (SELECT origin='Importação de proposta bancária existente' AND phone IS NULL AND status='novo_lead'
          FROM public.leads WHERE id=lead_id_result);
  ASSERT (SELECT stage='defesa_enviada_banco' AND revision=1 AND jsonb_array_length(import_context->'participants')=3
          FROM public.bank_operations WHERE id=cred);
  ASSERT NOT EXISTS (SELECT FROM public.leads WHERE client_name IN ('Vendedor sintético','Anuente sintético','Comprador sintético'));
  ASSERT NOT EXISTS (SELECT FROM public.notifications WHERE type='bank_operation_update');

  -- B: same validated person across institutions, independent statuses.
  answer := public.bank_import_proposal(actor_id,'galleria','synthetic-port-b','create',NULL,NULL,
    batch_id,holder,'cgi',rejected,now());
  gall := (answer->>'operation')::uuid;
  ASSERT answer->>'result'='linked' AND (answer->>'lead')::uuid=lead_id_result AND gall<>cred;
  ASSERT (SELECT stage='reprovado' FROM public.bank_operations WHERE id=gall);

  -- C: match an existing lead with formatted document and retain its data.
  INSERT INTO public.leads(client_name,tax_id,email) VALUES
    ('Cadastro confirmado','111.444.777-35','confirmed@example.invalid') RETURNING id INTO existing_lead;
  answer := public.bank_import_proposal(actor_id,'cashme','synthetic-port-c','link',existing_lead,NULL,
    batch_id,'{"name":"Cadastro bancário","document":"11144477735","email":"other@example.invalid"}',NULL,initial,now());
  ASSERT answer->>'result'='linked' AND (answer->>'lead')::uuid=existing_lead;
  ASSERT (SELECT client_name='Cadastro confirmado' AND email='confirmed@example.invalid'
          FROM public.leads WHERE id=existing_lead);

  -- D and I: replay neither creates cards nor replays baseline notifications.
  answer := public.bank_import_proposal(actor_id,'creditas','synthetic-port-a','create',NULL,NULL,
    batch_id,holder,'cgi',initial,now());
  ASSERT answer->>'result'='already' AND (answer->>'operation')::uuid=cred;
  ASSERT (SELECT count(*) FROM public.bank_observations WHERE operation_id=cred)=1;
  ASSERT NOT EXISTS (SELECT FROM public.notifications WHERE type='bank_operation_update');

  -- E: repeated delivery emits one notification, the commercial pipeline is untouched.
  FOR attempt IN 1..2 LOOP
    PERFORM public.bank_project_observation(cred,'synthetic-port-a',2,'webhook',NULL,
      '{"normalized_status":"APPROVED","raw_status":"Aprovada"}','2026-12-13','2026-12-13 10:00:00Z');
  END LOOP;
  ASSERT (SELECT stage='aprovado' FROM public.bank_operations WHERE id=cred);
  ASSERT (SELECT count(*) FROM public.notifications WHERE type='bank_operation_update' AND user_id=actor_id)=1;
  ASSERT (SELECT status='novo_lead' FROM public.leads WHERE id=lead_id_result);
  PERFORM public.bank_project_observation(cred,'synthetic-port-a',3,'webhook',NULL,
    '{"normalized_status":"REJECTED","raw_status":"Reprovada"}','2026-12-11','2026-12-14 10:00:00Z');
  ASSERT (SELECT stage='aprovado' AND bank_data->>'raw_status'='Aprovada' FROM public.bank_operations WHERE id=cred);

  -- F: manual card remains in its column even on a new relevant bank movement.
  PERFORM public.bank_change_operation(lead_id_result,'creditas',actor_id,'mode','{"mode":"manual"}');
  PERFORM public.bank_project_observation(cred,'synthetic-port-a',4,'webhook',NULL,
    '{"normalized_status":"CONTRACTED","raw_status":"Contratada"}','2026-12-14','2026-12-14 11:00:00Z');
  ASSERT (SELECT stage='aprovado' AND bank_data->>'raw_status'='Contratada' FROM public.bank_operations WHERE id=cred);
  ASSERT (SELECT count(*) FROM public.notifications WHERE type='bank_operation_update' AND user_id=actor_id)=2;
  ASSERT NOT EXISTS (SELECT FROM public.notifications WHERE type='bank_operation_update' AND user_id='ade00000-0000-4000-8000-000000000002');

  -- G: a name alone cannot create a lead. The operator may confirm one individually.
  BEGIN
    PERFORM public.bank_import_proposal(actor_id,'creditas','synthetic-port-mask','create',NULL,NULL,
      batch_id,'{"name":"Titular sintético Portfolio"}',NULL,initial,now());
    RAISE EXCEPTION 'Aceitou identidade incompleta';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  answer := public.bank_import_proposal(actor_id,'creditas','synthetic-port-mask','review',lead_id_result,
    'Confirmação em documento sintético',batch_id,'{"name":"Titular sintético Portfolio"}',NULL,initial,now());
  hist := (answer->>'operation')::uuid;
  ASSERT hist<>cred AND (answer->>'historical')::boolean;
  ASSERT (SELECT count(*) FROM public.bank_operations WHERE lead_id=lead_id_result AND institution='creditas' AND active)=1;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"ade00000-0000-4000-8000-000000000001","aal":"aal1","role":"authenticated"}',true);
SELECT 1 / CASE WHEN (SELECT count(*) FROM public.notifications WHERE type='bank_operation_update')=2 THEN 1 ELSE 0 END;
SELECT 1 / CASE WHEN NOT has_function_privilege(current_user,
  'public.bank_import_proposal(uuid,text,text,text,uuid,text,uuid,jsonb,text,jsonb,timestamptz)','EXECUTE') THEN 1 ELSE 0 END;
SELECT set_config('request.jwt.claims','{"sub":"ade00000-0000-4000-8000-000000000002","aal":"aal1","role":"authenticated"}',true);
SELECT 1 / CASE WHEN NOT public.bank_integration_admin() THEN 1 ELSE 0 END;
SELECT 1 / CASE WHEN NOT EXISTS (SELECT FROM public.notifications WHERE type='bank_operation_update') THEN 1 ELSE 0 END;

ROLLBACK;
