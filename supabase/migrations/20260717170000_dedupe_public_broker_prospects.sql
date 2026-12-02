CREATE OR REPLACE FUNCTION public.create_broker_prospect_public(_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _id uuid;
  _full_name text := nullif(btrim(coalesce(_payload->>'full_name', _payload->>'nome', '')), '');
  _email text := lower(nullif(btrim(coalesce(_payload->>'email', '')), ''));
  _phone text := nullif(btrim(coalesce(_payload->>'whatsapp', _payload->>'phone', '')), '');
  _phone_digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g');
BEGIN
  IF _full_name IS NULL OR length(_full_name) < 3 THEN
    RAISE EXCEPTION 'Informe o nome completo.';
  END IF;

  IF _email IS NOT NULL OR length(_phone_digits) >= 10 THEN
    SELECT id
      INTO _id
      FROM public.broker_prospects
     WHERE (
        _email IS NOT NULL
        AND email IS NOT NULL
        AND lower(btrim(email)) = _email
      )
      OR (
        length(_phone_digits) >= 10
        AND phone IS NOT NULL
        AND regexp_replace(phone, '\D', '', 'g') = _phone_digits
      )
     ORDER BY created_at ASC
     LIMIT 1;

    IF _id IS NOT NULL THEN
      RETURN _id;
    END IF;
  END IF;

  INSERT INTO public.broker_prospects (
    full_name,
    email,
    phone,
    city,
    source,
    notes,
    stage,
    priority,
    partner_role,
    credit_experience,
    client_type_focus,
    property_clients,
    monthly_volume,
    has_potential_client,
    meeting_consent,
    outra_area_atuacao,
    principal_interesse,
    submission_page,
    submitted_at,
    simulation,
    raw_payload,
    created_by
  )
  VALUES (
    _full_name,
    _email,
    _phone,
    nullif(btrim(coalesce(_payload->>'city', '')), ''),
    'formulario_captacao_parceiros',
    nullif(btrim(coalesce(_payload->>'notes', '')), ''),
    'novo',
    'media',
    nullif(btrim(coalesce(_payload->>'area_atuacao', _payload->>'partner_role', '')), ''),
    nullif(btrim(coalesce(_payload->>'credit_experience', '')), ''),
    nullif(btrim(coalesce(_payload->>'client_type_focus', '')), ''),
    nullif(btrim(coalesce(_payload->>'carteira_clientes', _payload->>'property_clients', '')), ''),
    nullif(btrim(coalesce(_payload->>'monthly_volume', '')), ''),
    nullif(btrim(coalesce(_payload->>'possui_cliente_credito', _payload->>'has_potential_client', '')), ''),
    nullif(btrim(coalesce(_payload->>'meeting_consent', '')), ''),
    nullif(btrim(coalesce(_payload->>'outra_area_atuacao', '')), ''),
    nullif(btrim(coalesce(_payload->>'principal_interesse', '')), ''),
    nullif(btrim(coalesce(_payload->>'submission_page', '')), ''),
    coalesce(nullif(btrim(coalesce(_payload->>'submitted_at', '')), '')::timestamptz, now()),
    nullif(_payload->'simulation', 'null'::jsonb),
    _payload,
    null
  )
  RETURNING id INTO _id;

  RETURN _id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_broker_prospect_public(jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_broker_prospect_public(jsonb) TO anon, authenticated;
