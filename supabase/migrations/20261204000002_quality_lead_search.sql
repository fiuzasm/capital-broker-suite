CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;

CREATE FUNCTION public.search_operational_leads(
  p_term text DEFAULT '',
  p_status text DEFAULT 'all',
  p_product text DEFAULT 'all',
  p_client_type text DEFAULT 'all',
  p_asset text DEFAULT 'all',
  p_sort text DEFAULT 'recent',
  p_page integer DEFAULT 0
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  WITH criteria AS (
    SELECT lower(extensions.unaccent(left(btrim(coalesce(p_term, '')), 160))) AS term,
           regexp_replace(p_term, '[^0-9]', '', 'g') AS phone,
           p_term ~ '^[+0-9(). -]+$' AS phone_search
  ),
  filtered AS MATERIALIZED (
    SELECT l.id, l.client_name, l.email, l.city, l.client_type, l.property_value,
           l.desired_credit, l.status, l.created_at, l.origin,
           coalesce(product.display_name, p.name) AS product_name, b.full_name AS broker_name
    FROM public.leads l
    LEFT JOIN public.products p ON p.id = l.product_id
    LEFT JOIN public.brokers b ON b.id = l.broker_id
    LEFT JOIN LATERAL (
      SELECT product_key, display_name
      FROM (VALUES
        ('cgi', 'Home Equity'),
        ('real_estate_financing', 'Financiamento Imobiliário'),
        ('auto_equity', 'Auto Equity'),
        ('vehicle_financing', 'Financiamento de Automóvel'),
        ('aval', 'Crédito com Aval'),
        ('receivables', 'Crédito com Garantia de Recebíveis')
      ) labels(product_key, display_name)
      WHERE product_key = CASE WHEN l.operation_type = 'home_equity' THEN 'cgi' ELSE l.operation_type END
    ) product ON true
    CROSS JOIN criteria c
    WHERE (c.term = '' OR
      strpos(lower(extensions.unaccent(l.client_name)), c.term) > 0 OR
      strpos(lower(extensions.unaccent(l.email)), c.term) > 0 OR
      strpos(lower(extensions.unaccent(l.city)), c.term) > 0 OR
      strpos(lower(l.phone), c.term) > 0 OR
      (c.phone_search AND c.phone <> '' AND strpos(regexp_replace(l.phone, '[^0-9]', '', 'g'), c.phone) > 0))
      AND (p_status = 'all' OR p_status = CASE WHEN l.origin = 'rascunho' THEN 'rascunho' ELSE l.status::text END)
      AND (p_product = 'all' OR p_product = coalesce(product.product_key, CASE p.name
        WHEN 'Home Equity' THEN 'cgi'
        WHEN 'Financiamento Imobiliário' THEN 'real_estate_financing'
        WHEN 'Auto Equity' THEN 'auto_equity'
        WHEN 'Financiamento de Automóvel' THEN 'vehicle_financing'
        WHEN 'Crédito com Aval' THEN 'aval'
        WHEN 'Crédito com Garantia de Recebíveis' THEN 'receivables'
      END))
      AND (p_client_type = 'all' OR p_client_type = l.client_type::text)
      AND (p_asset = 'all' OR p_asset = CASE
        WHEN lower(l.public_has_property) LIKE '%outra%' OR lower(l.public_has_property) LIKE '%terceiro%' THEN 'third-party'
        WHEN lower(l.public_has_property) IN ('nao', 'não') THEN 'no'
        WHEN lower(l.public_has_property) = 'sim' OR l.property_value > 0 THEN 'yes'
        ELSE 'unknown'
      END)
  ),
  page AS (
    SELECT *
    FROM filtered
    ORDER BY CASE WHEN p_sort = 'amount' THEN coalesce(desired_credit, 0) END DESC,
             CASE WHEN p_sort = 'oldest' THEN created_at END ASC,
             created_at DESC, id ASC
    LIMIT 50 OFFSET greatest(p_page, 0)::bigint * 50
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM filtered),
    'rows', coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY
      CASE WHEN p_sort = 'amount' THEN coalesce(desired_credit, 0) END DESC,
      CASE WHEN p_sort = 'oldest' THEN created_at END ASC,
      created_at DESC, id ASC) FROM page), '[]'::jsonb)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.search_operational_leads(text,text,text,text,text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_operational_leads(text,text,text,text,text,text,integer) TO authenticated;
