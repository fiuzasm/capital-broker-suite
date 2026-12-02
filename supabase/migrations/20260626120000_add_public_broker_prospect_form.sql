ALTER TABLE public.broker_prospects
  ADD COLUMN IF NOT EXISTS partner_role text,
  ADD COLUMN IF NOT EXISTS credit_experience text,
  ADD COLUMN IF NOT EXISTS client_type_focus text,
  ADD COLUMN IF NOT EXISTS property_clients text,
  ADD COLUMN IF NOT EXISTS monthly_volume text,
  ADD COLUMN IF NOT EXISTS has_potential_client text,
  ADD COLUMN IF NOT EXISTS meeting_consent text,
  ADD COLUMN IF NOT EXISTS submission_page text,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS simulation jsonb,
  ADD COLUMN IF NOT EXISTS raw_payload jsonb;

CREATE INDEX IF NOT EXISTS idx_broker_prospects_email_lower
  ON public.broker_prospects (lower(email))
  WHERE email IS NOT NULL;

DROP POLICY IF EXISTS "Admins and managers can view broker prospects" ON public.broker_prospects;

CREATE POLICY "Admins and managers can view broker prospects"
ON public.broker_prospects
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can insert broker prospects" ON public.broker_prospects;

CREATE POLICY "Admins and managers can insert broker prospects"
ON public.broker_prospects
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can update broker prospects" ON public.broker_prospects;

CREATE POLICY "Admins and managers can update broker prospects"
ON public.broker_prospects
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can delete broker prospects" ON public.broker_prospects;

CREATE POLICY "Admins and managers can delete broker prospects"
ON public.broker_prospects
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

GRANT INSERT ON public.broker_prospects TO anon, authenticated;

DROP POLICY IF EXISTS "Public partner form can create broker prospects" ON public.broker_prospects;

CREATE POLICY "Public partner form can create broker prospects"
ON public.broker_prospects
FOR INSERT
TO anon, authenticated
WITH CHECK (
  source = 'landing_parceiros_ferreira_costa_capital'
  AND stage = 'novo'
  AND priority = 'media'
  AND created_by IS NULL
  AND full_name IS NOT NULL
  AND length(btrim(full_name)) >= 3
);
