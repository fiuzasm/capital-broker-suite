BEGIN;
INSERT INTO public.leads (id,client_name,client_type) VALUES
  ('ad500000-0000-4000-8000-000000000001','Lead Exemplo', 'PF'),
  ('ad500000-0000-4000-8000-000000000002','Segundo Lead Exemplo', 'PF');

DO $$
DECLARE lead uuid := 'ad500000-0000-4000-8000-000000000001';
DECLARE other_lead uuid := 'ad500000-0000-4000-8000-000000000002';
DECLARE actor uuid := 'ad500000-0000-4000-8000-000000000099';
DECLARE creditas public.bank_operations;
DECLARE cashme public.bank_operations;
DECLARE replay public.bank_operations;
BEGIN
  creditas := public.bank_change_operation(lead,'creditas',actor,'prepare',
    '{"job_id":"ad500000-0000-4000-8000-000000000008","product":"HOME_EQUITY"}');
  cashme := public.bank_change_operation(lead,'cashme',actor,'link','{"proposal_id":"original-01"}');
  ASSERT creditas.id <> cashme.id AND creditas.lead_id = cashme.lead_id;
  ASSERT creditas.proposal_id IS NULL AND creditas.stage = 'em_analise_interna';
  replay := public.bank_change_operation(lead,'cashme',actor,'link','{"proposal_id":"original-01"}');
  ASSERT replay.id = cashme.id;
  BEGIN
    PERFORM public.bank_change_operation(other_lead,'cashme',actor,'link','{"proposal_id":"original-01"}');
    RAISE EXCEPTION 'Aceitou duplicação';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.bank_change_operation(lead,'cashme',actor,'prepare',
      '{"job_id":"ad500000-0000-4000-8000-000000000009","product":"HOME_EQUITY"}');
    RAISE EXCEPTION 'Aceitou preparação duplicada';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  PERFORM public.bank_project_observation(cashme.id,'original-01',3,'webhook',NULL,
    '{"normalized_status":"APPROVED","raw_status":"Aprovado"}','2026-12-14','2026-12-16 09:00:00Z');
  PERFORM public.bank_project_observation(cashme.id,'original-01',3,'webhook',NULL,
    '{"normalized_status":"REJECTED","raw_status":"Recusada"}','2026-12-10','2026-12-16 09:00:00Z');
  PERFORM public.bank_project_observation(cashme.id,'original-01',2,'reconciliation',NULL,
    '{"normalized_status":"REJECTED","raw_status":"Recusada"}','2026-12-13','2026-12-16 08:00:00Z');
  SELECT * INTO cashme FROM public.bank_operations WHERE id=cashme.id;
  ASSERT cashme.stage='aprovado' AND cashme.revision=3 AND cashme.bank_data->>'raw_status'='Aprovado';
  ASSERT cashme.bank_moved_at='2026-12-14' AND cashme.bank_detected_at='2026-12-16 09:00:00Z';
  ASSERT (SELECT count(*) FROM public.bank_observations WHERE operation_id=cashme.id)=2;
  PERFORM public.bank_change_operation(lead,'cashme',actor,'mode','{"mode":"manual"}');
  PERFORM public.bank_project_observation(cashme.id,'original-01',4,'webhook',NULL,
    '{"normalized_status":"CONTRACTED","raw_status":"Contratado"}','2026-12-16','2026-12-16 10:00:00Z');
  SELECT * INTO cashme FROM public.bank_operations WHERE id=cashme.id;
  ASSERT cashme.stage='aprovado' AND cashme.revision=4 AND cashme.bank_data->>'raw_status'='Contratado';
  PERFORM public.bank_change_operation(lead,'cashme',actor,'unlink',
    '{"proposal_id":"original-01","reason":"Remoção sintética confirmada"}');
  ASSERT EXISTS (SELECT 1 FROM public.bank_operation_audit
    WHERE operation_id=cashme.id AND action='unlink' AND bank_operation_audit.actor='ad500000-0000-4000-8000-000000000099'::uuid);
  ASSERT EXISTS (SELECT 1 FROM public.bank_observations WHERE operation_id=cashme.id AND revision=4);
  ASSERT NOT EXISTS (SELECT 1 FROM public.bank_operations WHERE id=cashme.id AND proposal_id IS NOT NULL);
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"ad500000-0000-4000-8000-000000000099","aal":"aal1","role":"authenticated"}', true);
SELECT 1 / CASE WHEN NOT public.bank_integration_admin() THEN 1 ELSE 0 END;
SELECT 1 / CASE WHEN NOT EXISTS (SELECT 1 FROM public.bank_operations) THEN 1 ELSE 0 END;
SELECT 1 / CASE WHEN NOT has_function_privilege(
  current_user, 'public.bank_change_operation(uuid,text,uuid,text,jsonb)', 'EXECUTE'
) THEN 1 ELSE 0 END;
ROLLBACK;
