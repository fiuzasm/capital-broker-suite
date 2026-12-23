BEGIN;

ALTER TABLE public.bank_operations ADD COLUMN active boolean NOT NULL DEFAULT true,
  ADD COLUMN import_context jsonb NOT NULL DEFAULT '{}';
ALTER TABLE public.bank_operations DROP CONSTRAINT bank_operations_lead_id_institution_key;
CREATE UNIQUE INDEX bank_operations_one_active ON public.bank_operations (lead_id, institution) WHERE active;

CREATE INDEX leads_bank_import_document ON public.leads
  ((upper(regexp_replace(tax_id, '[./[:space:]-]', '', 'g')))) WHERE tax_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.bank_change_operation(
  p_lead uuid, p_institution text, p_actor uuid, p_action text, p_data jsonb
) RETURNS public.bank_operations LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE op public.bank_operations;
DECLARE prior text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_lead::text || ':' || p_institution, 0));
  SELECT * INTO op FROM public.bank_operations WHERE lead_id = p_lead AND institution = p_institution
    AND CASE WHEN p_action IN ('mode','stage') AND p_data ? 'operation_id'
      THEN id = (p_data->>'operation_id')::uuid ELSE active END FOR UPDATE;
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
      UPDATE public.bank_operations SET mode = p_data->>'mode', updated_at = now(),
        stage = CASE WHEN p_data->>'mode' = 'automatic' THEN coalesce(
          (SELECT stage FROM public.bank_status_rules WHERE institution = op.institution
           AND bank_status = op.bank_data->>'normalized_status'), op.stage) ELSE op.stage END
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

CREATE OR REPLACE FUNCTION public.bank_project_observation(p_operation uuid, p_proposal text,
  p_revision integer, p_source text, p_event uuid, p_data jsonb, p_moved text, p_detected timestamptz)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE op public.bank_operations;
DECLARE next_stage public.lead_status;
BEGIN
  SELECT * INTO op FROM public.bank_operations WHERE id = p_operation FOR UPDATE;
  IF op.id IS NULL OR op.proposal_id IS DISTINCT FROM p_proposal THEN RETURN; END IF;
  SELECT stage INTO next_stage FROM public.bank_status_rules
    WHERE institution = op.institution AND bank_status = p_data->>'normalized_status';
  p_data := p_data || jsonb_build_object('mapped_stage',next_stage);
  INSERT INTO public.bank_observations VALUES
    (p_operation, p_proposal, p_revision, p_source, p_event, p_data, p_moved, p_detected)
    ON CONFLICT DO NOTHING;
  IF op.revision >= p_revision THEN RETURN; END IF;
  -- Keep the revision cursor and observation even when an older portal snapshot arrives.
  IF nullif(p_moved, '') IS NOT NULL AND nullif(op.bank_moved_at, '') IS NOT NULL
    AND p_moved ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' AND op.bank_moved_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
    AND (left(p_moved,10) < left(op.bank_moved_at,10) OR
      (left(p_moved,10) = left(op.bank_moved_at,10) AND
       length(p_moved) = length(op.bank_moved_at) AND p_moved < op.bank_moved_at)) THEN
    UPDATE public.bank_operations SET revision = p_revision WHERE id = op.id;
    RETURN;
  END IF;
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

CREATE INDEX leads_bank_import_name ON public.leads
  ((lower(regexp_replace(trim(client_name), '[[:space:]]+', ' ', 'g'))));

CREATE FUNCTION public.bank_portfolio_candidates(p_document text, p_name text)
RETURNS TABLE(id uuid, client_name text, exact boolean)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT l.id, l.client_name,
    coalesce(upper(regexp_replace(l.tax_id, '[./[:space:]-]', '', 'g')) = p_document, false)
  FROM public.leads l
  WHERE (l.tax_id IS NOT NULL AND upper(regexp_replace(l.tax_id, '[./[:space:]-]', '', 'g')) = p_document)
     OR (length(trim(p_name)) > 0 AND
         lower(regexp_replace(trim(l.client_name), '[[:space:]]+', ' ', 'g'))
          = lower(regexp_replace(trim(p_name), '[[:space:]]+', ' ', 'g')))
  ORDER BY 3 DESC, l.id LIMIT 30
$$;

CREATE FUNCTION public.bank_import_proposal(
  p_actor uuid, p_institution text, p_proposal text, p_choice text, p_lead uuid, p_reason text,
  p_batch uuid, p_holder jsonb, p_product text, p_history jsonb, p_last_seen timestamptz
) RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  op public.bank_operations;
  holder_document text := p_holder->>'document';
  holder_name text := trim(p_holder->>'name');
  candidate record;
  document_matches uuid[] := '{}';
  same_name boolean := false;
  target uuid;
  created boolean := false;
  historical boolean;
  entry jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
    WHERE r.user_id = p_actor AND r.role = 'admin' AND p.approval_status = 'approved') THEN
    RAISE insufficient_privilege;
  END IF;

  -- Serialize against lead inserts and identifier edits, then recheck the reviewed identity.
  LOCK TABLE public.leads IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO op FROM public.bank_operations
    WHERE institution = p_institution AND proposal_id = p_proposal FOR UPDATE;
  IF op.id IS NOT NULL THEN
    RETURN jsonb_build_object('result','already','lead',op.lead_id,'operation',op.id);
  END IF;
  FOR candidate IN SELECT * FROM public.bank_portfolio_candidates(holder_document, holder_name) LOOP
    IF candidate.exact THEN document_matches := array_append(document_matches, candidate.id);
    ELSE same_name := true;
    END IF;
  END LOOP;

  CASE p_choice
  WHEN 'create' THEN
    IF holder_document IS NULL OR coalesce(length(holder_name),0) < 2 THEN
      RAISE check_violation;
    END IF;
    IF cardinality(document_matches) = 0 AND NOT same_name THEN
      INSERT INTO public.leads (client_name, tax_id, client_type, phone, email, origin, operation_type,
                                desired_credit, operation_data)
      VALUES (holder_name, holder_document,
        CASE WHEN length(holder_document)=11 THEN 'PF'::public.client_type ELSE 'PJ'::public.client_type END,
        p_holder->>'phone', p_holder->>'email', 'Importação de proposta bancária existente',
        p_product, nullif(p_holder->>'requested_amount','')::numeric,
        jsonb_build_object('bank_import',jsonb_build_object('institution',p_institution,
                            'proposal_id',p_proposal,'imported_at',now(),'operator',p_actor,
                            'pending_fields',to_jsonb(array_remove(ARRAY[
                              CASE WHEN NOT (p_holder ? 'email') OR p_holder->>'email' IS NULL THEN 'email' END,
                              CASE WHEN p_holder->>'phone' IS NULL THEN 'phone' END,
                              CASE WHEN p_product IS NULL THEN 'operation_type' END
                            ], NULL)))))
      RETURNING id INTO target;
      created := true;
    ELSIF cardinality(document_matches) = 1 AND EXISTS (SELECT 1 FROM public.bank_operation_audit
      WHERE lead_id = document_matches[1] AND actor = p_actor AND action = 'portfolio_import'
        AND details @> jsonb_build_object('batch',p_batch,'created',true)) THEN
      target := document_matches[1];
    ELSE
      RAISE check_violation;
    END IF;
  WHEN 'link' THEN
    IF cardinality(document_matches) <> 1 OR p_lead IS DISTINCT FROM document_matches[1] THEN
      RAISE check_violation;
    END IF;
    target := p_lead;
  WHEN 'review' THEN
    IF p_lead IS NULL OR coalesce(length(trim(p_reason)), 0) < 8
      OR (cardinality(document_matches) > 0 AND NOT (p_lead = ANY(document_matches)))
      OR NOT EXISTS (SELECT FROM public.leads l WHERE l.id = p_lead AND
        (holder_document IS NULL OR l.tax_id IS NULL OR
         upper(regexp_replace(l.tax_id, '[./[:space:]-]', '', 'g')) = holder_document)) THEN
      RAISE check_violation;
    END IF;
    target := p_lead;
  ELSE
    RAISE check_violation;
  END CASE;

  PERFORM pg_advisory_xact_lock(hashtextextended(target::text || ':' || p_institution, 0));
  SELECT * INTO op FROM public.bank_operations WHERE lead_id=target AND institution=p_institution AND active FOR UPDATE;
  historical := op.id IS NOT NULL AND (op.proposal_id IS NOT NULL OR op.preparation_id IS NOT NULL);
  IF op.id IS NULL OR historical THEN
    INSERT INTO public.bank_operations (lead_id, institution, proposal_id, active)
      VALUES (target, p_institution, p_proposal, NOT historical) RETURNING * INTO op;
  ELSE
    UPDATE public.bank_operations SET proposal_id=p_proposal, revision=0,
      bank_data='{}', bank_moved_at=NULL, bank_detected_at=NULL
      WHERE id=op.id RETURNING * INTO op;
  END IF;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_history) LOOP
    PERFORM public.bank_project_observation(op.id,p_proposal,(entry->>'revision')::int,
      'portfolio_import',NULL,entry->'data',entry->>'moved',(entry->>'detected')::timestamptz);
  END LOOP;
  UPDATE public.bank_operations SET checked_at=p_last_seen,
    import_context=jsonb_build_object('participants',coalesce(p_holder->'participants','[]'::jsonb))
    WHERE id=op.id;
  INSERT INTO public.bank_operation_audit(lead_id,operation_id,institution,actor,source,action,details)
  VALUES(target,op.id,p_institution,p_actor,'admin','portfolio_import',
         jsonb_build_object('proposal_id',p_proposal,'batch',p_batch,'decision',p_choice,
                            'reason',p_reason,'created',created,'confirmed_mfa',true,'historical',historical));
  RETURN jsonb_build_object('result',CASE WHEN created THEN 'created' ELSE 'linked' END,
                            'lead',target,'operation',op.id,'historical',historical);
END $$;

CREATE FUNCTION capital_private.notify_bank_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE recipient uuid;
DECLARE institution_label text;
DECLARE previous_status text;
DECLARE next_status text;
BEGIN
  IF OLD.revision = 0 OR NEW.revision <= OLD.revision OR NEW.bank_data = OLD.bank_data OR
    (SELECT source FROM public.bank_observations WHERE operation_id=NEW.id AND proposal_id=NEW.proposal_id
       AND revision=NEW.revision) IN ('portfolio_import','manual_link') THEN RETURN NEW; END IF;
  previous_status := concat_ws(' · ', OLD.bank_data->>'raw_status', OLD.bank_data->>'current_stage',
    OLD.bank_data->>'substage');
  next_status := concat_ws(' · ', NEW.bank_data->>'raw_status', NEW.bank_data->>'current_stage',
    NEW.bank_data->>'substage');
  IF previous_status = next_status AND
     OLD.bank_data->>'pending_reason' IS NOT DISTINCT FROM NEW.bank_data->>'pending_reason'
  THEN RETURN NEW; END IF;
  institution_label := CASE NEW.institution WHEN 'creditas' THEN 'Creditas' WHEN 'cashme' THEN 'CashMe'
    ELSE 'Galleria Bank' END;
  FOR recipient IN SELECT r.user_id FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id
    WHERE r.role='admin' AND p.approval_status='approved' LOOP
      -- Keep amounts, personal identifiers and free-text pending reasons out of notifications.
    PERFORM public.create_notification(recipient,'bank_operation_update',institution_label || ' — Proposta atualizada',
      'Proposta ' || NEW.proposal_id || ' · ' ||
        CASE WHEN previous_status IS DISTINCT FROM next_status
          THEN coalesce(nullif(left(previous_status,170),''),'Indisponível') || ' → ' ||
               coalesce(nullif(left(next_status,170),''),'Indisponível')
          ELSE 'Pendência atualizada' END,
      '/leads/' || NEW.lead_id,
      NEW.lead_id,jsonb_build_object('institution',NEW.institution,'operation_id',NEW.id,'revision',NEW.revision));
  END LOOP;
  RETURN NEW;
END $$;

CREATE TRIGGER bank_status_notification AFTER UPDATE OF revision ON public.bank_operations
  FOR EACH ROW EXECUTE FUNCTION capital_private.notify_bank_status();

CREATE POLICY bank_notifications_admin ON public.notifications AS RESTRICTIVE TO authenticated
  USING (type <> 'bank_operation_update' OR
    (auth.jwt()->>'aal' = 'aal2' AND public.bank_integration_admin()));

REVOKE ALL ON FUNCTION public.bank_portfolio_candidates(text,text),
  public.bank_import_proposal(uuid,text,text,text,uuid,text,uuid,jsonb,text,jsonb,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bank_portfolio_candidates(text,text),
  public.bank_import_proposal(uuid,text,text,text,uuid,text,uuid,jsonb,text,jsonb,timestamptz) TO service_role;

COMMIT;
