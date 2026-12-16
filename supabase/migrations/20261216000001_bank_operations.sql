CREATE FUNCTION public.bank_integration_admin()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(auth.jwt()->>'aal' = 'aal2', false)
    AND public.has_role(auth.uid(), 'admin')
$$;
REVOKE ALL ON FUNCTION public.bank_integration_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bank_integration_admin() TO authenticated, service_role;

CREATE TABLE public.bank_lead_clients (
  lead_id uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,
  engine_client_id text UNIQUE NOT NULL CHECK (engine_client_id ~ '^[a-f0-9]{64}$')
);

CREATE TABLE public.bank_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  institution text NOT NULL CHECK (institution IN ('creditas','cashme','galleria')),
  proposal_id text CHECK (length(proposal_id) BETWEEN 1 AND 100),
  product text,
  preparation_id uuid,
  preview_id uuid,
  stage public.lead_status NOT NULL DEFAULT 'em_analise_interna',
  mode text NOT NULL DEFAULT 'automatic' CHECK (mode IN ('automatic','manual')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  bank_data jsonb NOT NULL DEFAULT '{}',
  bank_moved_at text,
  bank_detected_at timestamptz,
  checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lead_id, institution),
  UNIQUE (institution, proposal_id)
);
CREATE INDEX bank_operations_pending_check ON public.bank_operations (checked_at NULLS FIRST, id) WHERE proposal_id IS NOT NULL;

CREATE TABLE public.bank_status_rules (
  institution text NOT NULL CHECK (institution IN ('creditas','cashme','galleria')),
  bank_status text NOT NULL CHECK (bank_status ~ '^[A-Z_]{1,50}$'),
  stage public.lead_status NOT NULL,
  PRIMARY KEY (institution, bank_status)
);
INSERT INTO public.bank_status_rules
  SELECT institution, status, stage::public.lead_status
  FROM unnest(ARRAY['creditas','cashme','galleria']) institution
  CROSS JOIN (VALUES ('IN_ANALYSIS','defesa_enviada_banco'), ('APPROVED','aprovado'),
    ('REJECTED','reprovado'), ('CONTRACTED','contrato_emitido'))
    AS defaults(status, stage);

CREATE TABLE public.bank_operation_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id uuid,
  operation_id uuid,
  institution text,
  actor uuid,
  source text NOT NULL,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bank_operation_audit_lead ON public.bank_operation_audit (lead_id, id DESC);

CREATE TABLE public.bank_observations (
  operation_id uuid NOT NULL REFERENCES public.bank_operations(id) ON DELETE CASCADE,
  proposal_id text NOT NULL,
  revision integer NOT NULL,
  source text NOT NULL,
  engine_event_id uuid,
  data jsonb NOT NULL,
  bank_moved_at text,
  detected_at timestamptz NOT NULL,
  PRIMARY KEY (operation_id, proposal_id, revision)
);

CREATE TABLE public.bank_document_transfers (
  document_version_id uuid PRIMARY KEY REFERENCES public.document_versions(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  sha256 text CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  engine_document_id text,
  status text NOT NULL CHECK (status IN ('pending','failed','completed')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.bank_inbox (
  event_id uuid PRIMARY KEY,
  event_hash text NOT NULL,
  institution text NOT NULL,
  proposal_id text NOT NULL,
  revision integer NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['bank_lead_clients','bank_operations','bank_status_rules',
    'bank_operation_audit','bank_observations','bank_document_transfers','bank_inbox'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', name);
    IF name <> 'bank_inbox' THEN
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', name);
      EXECUTE format('CREATE POLICY bank_admin_read ON public.%I FOR SELECT TO authenticated USING ((SELECT public.bank_integration_admin()))', name);
    END IF;
  END LOOP;
END $$;
GRANT USAGE ON SEQUENCE public.bank_operation_audit_id_seq TO service_role;

CREATE FUNCTION public.bank_change_operation(
  p_lead uuid, p_institution text, p_actor uuid, p_action text, p_data jsonb
) RETURNS public.bank_operations LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE op public.bank_operations;
DECLARE prior text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_lead::text || ':' || p_institution, 0));
  SELECT * INTO op FROM public.bank_operations WHERE lead_id = p_lead AND institution = p_institution FOR UPDATE;
  prior := op.proposal_id;
  IF op.id IS NULL AND p_action IN ('link','prepare') THEN
    INSERT INTO public.bank_operations (lead_id,institution) VALUES (p_lead,p_institution) RETURNING * INTO op;
  END IF;
  IF op.id IS NULL THEN
    RAISE EXCEPTION 'Operação indisponível' USING ERRCODE = '23514';
  END IF;
  CASE p_action
    WHEN 'link' THEN
      IF prior = p_data->>'proposal_id' THEN RETURN op; END IF;
      IF prior IS NOT NULL OR p_data->>'proposal_id' IS NULL THEN
        RAISE EXCEPTION 'Vínculo conflitante' USING ERRCODE = '23505';
      END IF;
      UPDATE public.bank_operations SET proposal_id = p_data->>'proposal_id', revision = 0, checked_at = NULL,
        bank_data = '{}', bank_moved_at = NULL, bank_detected_at = NULL, product = NULL,
        preparation_id = NULL, preview_id = NULL, updated_at = now()
      WHERE id = op.id RETURNING * INTO op;
    WHEN 'unlink' THEN
      IF prior IS NULL OR prior IS DISTINCT FROM p_data->>'proposal_id'
          OR coalesce(length(trim(p_data->>'reason')), 0) < 8 THEN
        RAISE EXCEPTION 'Vínculo ou motivo inválido' USING ERRCODE = '23514';
      END IF;
      UPDATE public.bank_operations SET proposal_id = NULL, revision = 0, checked_at = NULL,
        bank_data = '{}', bank_moved_at = NULL, bank_detected_at = NULL, updated_at = now()
      WHERE id = op.id RETURNING * INTO op;
    WHEN 'prepare' THEN
      IF prior IS NOT NULL THEN RAISE EXCEPTION 'Proposta já vinculada' USING ERRCODE = '23505'; END IF;
      IF op.preparation_id = (p_data->>'job_id')::uuid THEN RETURN op; END IF;
      UPDATE public.bank_operations SET product = p_data->>'product', preparation_id = (p_data->>'job_id')::uuid,
        preview_id = NULL, updated_at = now() WHERE id = op.id RETURNING * INTO op;
    WHEN 'preview' THEN
      IF prior IS NOT NULL OR op.preparation_id IS DISTINCT FROM (p_data->>'preparation_id')::uuid THEN
        RAISE EXCEPTION 'Preparação mudou' USING ERRCODE = '23505';
      END IF;
      IF op.preview_id = (p_data->>'job_id')::uuid THEN RETURN op; END IF;
      UPDATE public.bank_operations SET preview_id = (p_data->>'job_id')::uuid, updated_at = now()
      WHERE id = op.id RETURNING * INTO op;
    WHEN 'mode' THEN
      UPDATE public.bank_operations SET mode = p_data->>'mode', updated_at = now()
      WHERE id = op.id RETURNING * INTO op;
    WHEN 'stage' THEN
      UPDATE public.bank_operations SET stage = (p_data->>'stage')::public.lead_status, updated_at = now()
      WHERE id = op.id RETURNING * INTO op;
    ELSE RAISE EXCEPTION 'Operação desconhecida' USING ERRCODE = '23514';
  END CASE;
  INSERT INTO public.bank_operation_audit (lead_id, operation_id, institution, actor, source, action, details)
    VALUES (p_lead, op.id, p_institution, p_actor, 'admin', p_action, p_data);
  RETURN op;
END $$;

CREATE FUNCTION public.bank_project_observation(p_operation uuid, p_proposal text,
  p_revision integer, p_source text, p_event uuid, p_data jsonb, p_moved text, p_detected timestamptz)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE op public.bank_operations;
DECLARE next_stage public.lead_status;
BEGIN
  SELECT * INTO op FROM public.bank_operations WHERE id = p_operation FOR UPDATE;
  IF op.id IS NULL OR op.proposal_id IS DISTINCT FROM p_proposal THEN RETURN; END IF;
  INSERT INTO public.bank_observations VALUES
    (p_operation, p_proposal, p_revision, p_source, p_event, p_data, p_moved, p_detected)
    ON CONFLICT DO NOTHING;
  IF op.revision >= p_revision THEN RETURN; END IF;
  SELECT stage INTO next_stage FROM public.bank_status_rules
    WHERE institution = op.institution AND bank_status = p_data->>'normalized_status';
  UPDATE public.bank_operations SET revision = p_revision, bank_data = p_data, bank_moved_at = p_moved,
    bank_detected_at = p_detected, updated_at = now(),
    stage = CASE WHEN mode = 'automatic' THEN coalesce(next_stage, stage) ELSE stage END
  WHERE id = op.id;
  IF op.mode = 'automatic' AND next_stage IS NOT NULL AND next_stage <> op.stage THEN
    INSERT INTO public.bank_operation_audit (lead_id, operation_id, institution, source, action, details)
    VALUES (op.lead_id, op.id, op.institution, p_source, 'stage',
      jsonb_build_object('previous', op.stage, 'stage', next_stage, 'revision', p_revision));
  END IF;
END $$;

CREATE FUNCTION public.bank_set_rule(p_actor uuid, p_institution text, p_status text, p_stage public.lead_status)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE previous public.lead_status;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_institution || ':' || p_status, 0));
  SELECT stage INTO previous FROM public.bank_status_rules WHERE institution=p_institution AND bank_status=p_status;
  IF previous IS NOT DISTINCT FROM p_stage THEN RETURN; END IF;
  IF p_stage IS NULL THEN
    DELETE FROM public.bank_status_rules WHERE institution=p_institution AND bank_status=p_status;
  ELSE
    INSERT INTO public.bank_status_rules VALUES (p_institution,p_status,p_stage)
      ON CONFLICT (institution,bank_status) DO UPDATE SET stage=excluded.stage;
  END IF;
  INSERT INTO public.bank_operation_audit (institution,actor,source,action,details)
    VALUES (p_institution,p_actor,'admin','rule',jsonb_build_object('status',p_status,'previous',previous,'stage',p_stage));
END $$;

REVOKE ALL ON FUNCTION public.bank_change_operation(uuid,text,uuid,text,jsonb),
  public.bank_project_observation(uuid,text,integer,text,uuid,jsonb,text,timestamptz),
  public.bank_set_rule(uuid,text,text,public.lead_status) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bank_change_operation(uuid,text,uuid,text,jsonb),
  public.bank_project_observation(uuid,text,integer,text,uuid,jsonb,text,timestamptz),
  public.bank_set_rule(uuid,text,text,public.lead_status) TO service_role;

-- Reserve one destination name for each content hash across distinct CRM versions.
CREATE TABLE public.bank_document_blobs (
  engine_client_id text NOT NULL REFERENCES public.bank_lead_clients(engine_client_id) ON DELETE CASCADE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  filename text NOT NULL,
  PRIMARY KEY (engine_client_id,sha256)
);
ALTER TABLE public.bank_document_blobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bank_document_blobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.bank_document_blobs TO service_role;

CREATE FUNCTION public.bank_pending_documents(p_limit integer)
RETURNS TABLE (lead_id uuid, version_id uuid, engine_client_id text)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH latest AS (
    SELECT DISTINCT ON (d.lead_id,d.doc_name) d.lead_id,d.id,c.engine_client_id
    FROM public.bank_lead_clients c JOIN public.document_versions d ON d.lead_id=c.lead_id
    WHERE d.archived_at IS NULL
    ORDER BY d.lead_id,d.doc_name,d.version DESC,d.id
  )
  SELECT l.lead_id,l.id,l.engine_client_id FROM latest l
  LEFT JOIN public.bank_document_transfers t ON t.document_version_id=l.id
  WHERE t.status IS DISTINCT FROM 'completed'
  ORDER BY t.updated_at NULLS FIRST,l.id LIMIT LEAST(GREATEST(p_limit,1),20)
$$;
REVOKE ALL ON FUNCTION public.bank_pending_documents(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bank_pending_documents(integer) TO service_role;
