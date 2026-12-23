BEGIN;

CREATE OR REPLACE FUNCTION public.bank_import_proposal(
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
                            'reason',p_reason,'created',created,'confirmed_admin',true,'historical',historical));
  RETURN jsonb_build_object('result',CASE WHEN created THEN 'created' ELSE 'linked' END,
                            'lead',target,'operation',op.id,'historical',historical);
END $$;

ALTER POLICY bank_notifications_admin ON public.notifications
  USING (type <> 'bank_operation_update' OR public.bank_integration_admin());

COMMIT;
