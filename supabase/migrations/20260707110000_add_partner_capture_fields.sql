ALTER TABLE public.broker_prospects
  ADD COLUMN IF NOT EXISTS outra_area_atuacao text,
  ADD COLUMN IF NOT EXISTS principal_interesse text;

CREATE INDEX IF NOT EXISTS idx_broker_prospects_source_created_at
  ON public.broker_prospects(source, created_at DESC);

DROP POLICY IF EXISTS "Public partner form can create broker prospects" ON public.broker_prospects;

CREATE POLICY "Public partner form can create broker prospects"
ON public.broker_prospects
FOR INSERT
TO anon, authenticated
WITH CHECK (
  source IN ('landing_parceiros_ferreira_costa_capital', 'formulario_captacao_parceiros')
  AND stage = 'novo'
  AND priority = 'media'
  AND created_by IS NULL
  AND full_name IS NOT NULL
  AND length(btrim(full_name)) >= 3
);
