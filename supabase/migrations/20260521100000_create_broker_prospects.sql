CREATE TABLE IF NOT EXISTS public.broker_prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text,
  phone text,
  city text,
  source text,
  notes text,
  stage text NOT NULL DEFAULT 'novo',
  priority text NOT NULL DEFAULT 'media',
  last_contact_at timestamptz,
  next_action_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_broker_prospects_stage
  ON public.broker_prospects(stage);

CREATE INDEX IF NOT EXISTS idx_broker_prospects_next_action_at
  ON public.broker_prospects(next_action_at);

CREATE INDEX IF NOT EXISTS idx_broker_prospects_created_at
  ON public.broker_prospects(created_at DESC);

DROP TRIGGER IF EXISTS trg_broker_prospects_touch ON public.broker_prospects;

CREATE TRIGGER trg_broker_prospects_touch
BEFORE UPDATE ON public.broker_prospects
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.broker_prospects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and managers can view broker prospects" ON public.broker_prospects;

CREATE POLICY "Admins and managers can view broker prospects"
ON public.broker_prospects
FOR SELECT
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can insert broker prospects" ON public.broker_prospects;

CREATE POLICY "Admins and managers can insert broker prospects"
ON public.broker_prospects
FOR INSERT
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can update broker prospects" ON public.broker_prospects;

CREATE POLICY "Admins and managers can update broker prospects"
ON public.broker_prospects
FOR UPDATE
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
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);
