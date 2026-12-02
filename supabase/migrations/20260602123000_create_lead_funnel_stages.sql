CREATE TABLE IF NOT EXISTS public.lead_funnel_stages (
  key text PRIMARY KEY,
  label text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_funnel_stages_sort_order
  ON public.lead_funnel_stages(sort_order);

DROP TRIGGER IF EXISTS trg_lead_funnel_stages_touch ON public.lead_funnel_stages;

CREATE TRIGGER trg_lead_funnel_stages_touch
BEFORE UPDATE ON public.lead_funnel_stages
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.lead_funnel_stages (key, label, description, sort_order) VALUES
  ('novo_lead', 'Novo Lead', NULL, 10),
  ('em_contato', 'Em Contato', NULL, 20),
  ('documentacao_pendente', 'Doc. Pendente', NULL, 30),
  ('documentacao_recebida', 'Doc. Recebida', NULL, 40),
  ('em_analise_interna', 'Análise Interna', NULL, 50),
  ('defesa_enviada_banco', 'Defesa Enviada', NULL, 60),
  ('aprovado', 'Aprovado', NULL, 70),
  ('reprovado', 'Reprovado', NULL, 80),
  ('contrato_emitido', 'Contrato Emitido', NULL, 90),
  ('pago', 'Pago', NULL, 100)
ON CONFLICT (key) DO UPDATE SET
  label = EXCLUDED.label,
  description = EXCLUDED.description;

ALTER TABLE public.lead_funnel_stages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view lead funnel stages" ON public.lead_funnel_stages;

CREATE POLICY "Authenticated users can view lead funnel stages"
ON public.lead_funnel_stages
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Admins and managers can insert lead funnel stages" ON public.lead_funnel_stages;

CREATE POLICY "Admins and managers can insert lead funnel stages"
ON public.lead_funnel_stages
FOR INSERT
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can update lead funnel stages" ON public.lead_funnel_stages;

CREATE POLICY "Admins and managers can update lead funnel stages"
ON public.lead_funnel_stages
FOR UPDATE
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can delete lead funnel stages" ON public.lead_funnel_stages;

CREATE POLICY "Admins and managers can delete lead funnel stages"
ON public.lead_funnel_stages
FOR DELETE
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'leads'
      AND column_name = 'status'
      AND udt_name = 'lead_status'
  ) THEN
    DROP TRIGGER IF EXISTS trg_prevent_lead_status_change_by_broker ON public.leads;
    DROP TRIGGER IF EXISTS trg_notify_lead_stage_change ON public.leads;

    ALTER TABLE public.leads
      ALTER COLUMN status DROP DEFAULT;

    ALTER TABLE public.leads
      ALTER COLUMN status TYPE text
      USING status::text;

    ALTER TABLE public.leads
      ALTER COLUMN status SET DEFAULT 'novo_lead';

    CREATE TRIGGER trg_prevent_lead_status_change_by_broker
    BEFORE UPDATE OF status ON public.leads
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_lead_status_change_by_broker();

    CREATE TRIGGER trg_notify_lead_stage_change
    AFTER UPDATE OF status ON public.leads
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_lead_stage_change();
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'lead_funnel_stages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.lead_funnel_stages;
  END IF;
END $$;
