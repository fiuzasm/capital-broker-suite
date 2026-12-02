ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS public_capture jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS public_has_property text,
  ADD COLUMN IF NOT EXISTS public_monthly_income_range text,
  ADD COLUMN IF NOT EXISTS public_best_contact_time text,
  ADD COLUMN IF NOT EXISTS public_consent boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS public_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS utm_source text,
  ADD COLUMN IF NOT EXISTS utm_medium text,
  ADD COLUMN IF NOT EXISTS utm_campaign text,
  ADD COLUMN IF NOT EXISTS utm_term text,
  ADD COLUMN IF NOT EXISTS utm_content text;

CREATE INDEX IF NOT EXISTS idx_leads_public_submitted_at
  ON public.leads(public_submitted_at DESC)
  WHERE origin = 'formulario_credito_publico';

CREATE INDEX IF NOT EXISTS idx_leads_utm_source
  ON public.leads(utm_source)
  WHERE utm_source IS NOT NULL;

INSERT INTO public.lead_funnel_stages (key, label, description, sort_order)
VALUES
  ('entrar_em_contato', 'Entrar em contato', 'Lead qualificado para primeira abordagem.', 15),
  ('em_atendimento', 'Em atendimento', 'Contato iniciado com o cliente.', 25),
  ('aguardando_documentos', 'Aguardando documentos', 'Cliente precisa enviar documentação inicial.', 35),
  ('em_analise', 'Em análise', 'Perfil ou operação em análise.', 45),
  ('nao_aprovado', 'Não aprovado', 'Solicitação não aprovada após análise.', 75),
  ('sem_retorno', 'Sem retorno', 'Cliente não retornou aos contatos.', 85)
ON CONFLICT (key) DO UPDATE
SET label = EXCLUDED.label,
    description = EXCLUDED.description,
    sort_order = EXCLUDED.sort_order;

CREATE OR REPLACE FUNCTION public.create_public_credit_lead(_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_client_type public.client_type;
BEGIN
  IF length(trim(coalesce(_payload->>'client_name', ''))) < 3 THEN
    RAISE EXCEPTION 'Nome completo obrigatório';
  END IF;

  IF length(regexp_replace(coalesce(_payload->>'phone', ''), '\D', '', 'g')) < 10 THEN
    RAISE EXCEPTION 'WhatsApp inválido';
  END IF;

  IF coalesce((_payload->>'public_consent')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Aceite obrigatório';
  END IF;

  v_client_type := CASE WHEN _payload->>'client_type' = 'PJ' THEN 'PJ'::public.client_type ELSE 'PF'::public.client_type END;

  INSERT INTO public.leads (
    client_name,
    phone,
    city,
    client_type,
    desired_credit,
    property_value,
    monthly_income,
    credit_purpose,
    broker_id,
    origin,
    status,
    internal_notes,
    public_capture,
    public_has_property,
    public_monthly_income_range,
    public_best_contact_time,
    public_consent,
    public_submitted_at,
    utm_source,
    utm_medium,
    utm_campaign,
    utm_term,
    utm_content
  )
  VALUES (
    trim(_payload->>'client_name'),
    nullif(trim(coalesce(_payload->>'phone', '')), ''),
    nullif(trim(coalesce(_payload->>'city', '')), ''),
    v_client_type,
    nullif(_payload->>'desired_credit', '')::numeric,
    nullif(_payload->>'property_value', '')::numeric,
    nullif(_payload->>'monthly_income', '')::numeric,
    nullif(trim(coalesce(_payload->>'credit_purpose', '')), ''),
    NULL,
    'formulario_credito_publico',
    'novo_lead',
    nullif(_payload->>'internal_notes', ''),
    coalesce(_payload->'public_capture', '{}'::jsonb),
    nullif(trim(coalesce(_payload->>'public_has_property', '')), ''),
    nullif(trim(coalesce(_payload->>'public_monthly_income_range', '')), ''),
    nullif(trim(coalesce(_payload->>'public_best_contact_time', '')), ''),
    coalesce((_payload->>'public_consent')::boolean, false),
    coalesce(nullif(_payload->>'public_submitted_at', '')::timestamptz, now()),
    nullif(trim(coalesce(_payload->>'utm_source', '')), ''),
    nullif(trim(coalesce(_payload->>'utm_medium', '')), ''),
    nullif(trim(coalesce(_payload->>'utm_campaign', '')), ''),
    nullif(trim(coalesce(_payload->>'utm_term', '')), ''),
    nullif(trim(coalesce(_payload->>'utm_content', '')), '')
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_public_credit_lead(jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_public_credit_lead(jsonb) TO anon, authenticated;
