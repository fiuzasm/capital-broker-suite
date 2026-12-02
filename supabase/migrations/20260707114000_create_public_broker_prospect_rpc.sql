CREATE OR REPLACE FUNCTION public.create_broker_prospect_public(_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _id uuid;
  _full_name text := nullif(btrim(coalesce(_payload->>'full_name', _payload->>'nome', '')), '');
BEGIN
  IF _full_name IS NULL OR length(_full_name) < 3 THEN
    RAISE EXCEPTION 'Informe o nome completo.';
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
    property_clients,
    has_potential_client,
    outra_area_atuacao,
    principal_interesse,
    submission_page,
    submitted_at,
    raw_payload,
    created_by
  )
  VALUES (
    _full_name,
    nullif(btrim(coalesce(_payload->>'email', '')), ''),
    nullif(btrim(coalesce(_payload->>'whatsapp', _payload->>'phone', '')), ''),
    nullif(btrim(coalesce(_payload->>'city', '')), ''),
    'formulario_captacao_parceiros',
    nullif(btrim(coalesce(_payload->>'notes', '')), ''),
    'novo',
    'media',
    nullif(btrim(coalesce(_payload->>'area_atuacao', _payload->>'partner_role', '')), ''),
    nullif(btrim(coalesce(_payload->>'carteira_clientes', _payload->>'property_clients', '')), ''),
    nullif(btrim(coalesce(_payload->>'possui_cliente_credito', _payload->>'has_potential_client', '')), ''),
    nullif(btrim(coalesce(_payload->>'outra_area_atuacao', '')), ''),
    nullif(btrim(coalesce(_payload->>'principal_interesse', '')), ''),
    nullif(btrim(coalesce(_payload->>'submission_page', '')), ''),
    coalesce(nullif(btrim(coalesce(_payload->>'submitted_at', '')), '')::timestamptz, now()),
    _payload,
    null
  )
  RETURNING id INTO _id;

  RETURN _id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_broker_prospect_public(jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_broker_prospect_public(jsonb) TO anon, authenticated;
