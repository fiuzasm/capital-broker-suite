CREATE FUNCTION public.record_lead_contact(
  p_intent uuid,
  p_lead uuid,
  p_channel text,
  p_direction text,
  p_summary text,
  p_next_contact timestamptz DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT public.can_access_lead_file(actor, p_lead) THEN
    RAISE insufficient_privilege;
  END IF;
  IF p_intent IS NULL OR p_channel IS NULL OR p_channel NOT IN ('whatsapp', 'ligacao', 'email', 'presencial', 'outro')
    OR p_direction IS NULL OR p_direction NOT IN ('saida', 'entrada')
    OR p_summary IS NULL OR btrim(p_summary) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid contact details';
  END IF;

  INSERT INTO public.contact_logs (id, lead_id, channel, direction, summary, next_contact_at, created_by)
  VALUES (p_intent, p_lead, p_channel, p_direction, p_summary, p_next_contact, actor)
  ON CONFLICT (id) DO NOTHING;

  IF NOT FOUND AND NOT EXISTS (
    SELECT 1 FROM public.contact_logs
    WHERE id = p_intent AND lead_id = p_lead AND created_by = actor
      AND channel = p_channel AND direction = p_direction AND summary = p_summary
      AND next_contact_at IS NOT DISTINCT FROM p_next_contact
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Contact intent could not be confirmed';
  END IF;
  RETURN p_intent;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_lead_contact(uuid,uuid,text,text,text,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_lead_contact(uuid,uuid,text,text,text,timestamptz) TO authenticated;
