\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF (public.search_operational_leads('QA fronteira qualidade')->>'total')::int <> 0 THEN
    RAISE EXCEPTION 'Empty search returned results';
  END IF;
END $$;
RESET ROLE;

INSERT INTO public.leads (client_name, client_type, operation_type, broker_id, phone, city, public_has_property, desired_credit, created_at)
SELECT 'QA fronteira qualidade ' || i, 'PJ', 'home_equity',
       '22222222-0000-4000-8000-000000000003', '(81) 98888-1234',
       'São Lourenço', 'terceiro', 50000, '2026-11-01'
FROM generate_series(1, 1000) i;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF (public.search_operational_leads('QA fronteira qualidade', 'novo_lead', 'cgi', 'PJ', 'third-party', 'amount', 19)->>'total')::int <> 1000 THEN
    RAISE EXCEPTION 'Exact count at row cap failed';
  END IF;
END $$;
RESET ROLE;
INSERT INTO public.leads (client_name, client_type, operation_type, broker_id, phone, city, public_has_property, desired_credit, created_at)
VALUES ('QA fronteira qualidade marcador três', 'PJ', 'home_equity',
        '22222222-0000-4000-8000-000000000003', '(81) 98888-1234',
        'São Lourenço', 'terceiro', 50000, '2020-01-01');
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF (public.search_operational_leads('QA fronteira qualidade', p_page => 20)->>'total')::int <> 1001
    OR jsonb_array_length(public.search_operational_leads('marcador tres')->'rows') <> 1 THEN
    RAISE EXCEPTION 'Older record after cap missing';
  END IF;
END $$;
RESET ROLE;
INSERT INTO public.leads (client_name, client_type, operation_type, broker_id, phone, city, public_has_property, desired_credit, created_at)
SELECT 'QA fronteira qualidade ' || i, 'PJ', 'home_equity',
       '22222222-0000-4000-8000-000000000003', '(81) 98888-1234',
       'São Lourenço', 'terceiro', 50000, '2026-11-01'
FROM generate_series(1002, 1012) i;
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  seen integer;
  distinct_seen integer;
  replay uuid := gen_random_uuid();
  independent uuid := gen_random_uuid();
  lead uuid := '33333333-0000-4000-8000-000000000001';
BEGIN
  SELECT count(*), count(DISTINCT result->>'id') INTO seen, distinct_seen
  FROM generate_series(0, 20) i
  CROSS JOIN LATERAL jsonb_array_elements(public.search_operational_leads(
    '81988881234', 'novo_lead', 'cgi', 'PJ', 'third-party', 'amount', i
  )->'rows') result;
  IF seen <> 1012 OR distinct_seen <> 1012 THEN
    RAISE EXCEPTION 'Pagination lost or repeated records';
  END IF;
  IF (public.search_operational_leads('sao lourenco', p_client_type => 'PJ')->>'total')::int <> 1012 THEN
    RAISE EXCEPTION 'Accent-insensitive filter or exact count failed';
  END IF;
  PERFORM public.record_lead_contact(replay, lead, 'ligacao', 'saida', 'QA intenção');
  PERFORM public.record_lead_contact(replay, lead, 'ligacao', 'saida', 'QA intenção');
  PERFORM public.record_lead_contact(independent, lead, 'ligacao', 'saida', 'QA intenção');
  IF (SELECT count(*) FROM public.contact_logs WHERE id IN (replay, independent)) <> 2 THEN
    RAISE EXCEPTION 'Intent replay or independent submission failed';
  END IF;
  BEGIN
    PERFORM public.record_lead_contact(replay, lead, 'ligacao', 'saida', 'QA conteúdo alterado');
    RAISE EXCEPTION 'A replay with a different payload was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);
  IF (public.search_operational_leads('QA fronteira qualidade')->>'total')::int <> 0 THEN
    RAISE EXCEPTION 'Cross-broker search exposed another portfolio';
  END IF;
  BEGIN
    PERFORM public.record_lead_contact(replay, lead, 'ligacao', 'saida', 'QA intenção');
    RAISE EXCEPTION 'Cross-broker contact was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;
ROLLBACK;
