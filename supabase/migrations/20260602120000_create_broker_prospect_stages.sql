CREATE TABLE IF NOT EXISTS public.broker_prospect_stages (
  key text PRIMARY KEY,
  label text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_broker_prospect_stages_sort_order
  ON public.broker_prospect_stages(sort_order);

DROP TRIGGER IF EXISTS trg_broker_prospect_stages_touch ON public.broker_prospect_stages;

CREATE TRIGGER trg_broker_prospect_stages_touch
BEFORE UPDATE ON public.broker_prospect_stages
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.broker_prospect_stages (key, label, description, sort_order) VALUES
  ('novo', 'Novos', 'Base importada ou indicação recém adicionada', 10),
  ('contato', 'Entrar em contato', 'Ligar, mandar WhatsApp ou iniciar conversa', 20),
  ('reuniao', 'Fazer reunião', 'Apresentar a operação e alinhar próximos passos', 30),
  ('proposta', 'Enviar proposta', 'Enviar condições, materiais e convite formal', 40),
  ('retorno', 'Aguardando retorno', 'Prospect avaliando ou pendente de resposta', 50),
  ('convertido', 'Virou corretor', 'Corretor aprovado para entrar na operação', 60),
  ('descartado', 'Descartado', 'Sem aderência ou sem interesse no momento', 70)
ON CONFLICT (key) DO UPDATE SET
  label = EXCLUDED.label,
  description = EXCLUDED.description;

ALTER TABLE public.broker_prospect_stages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and managers can view broker prospect stages" ON public.broker_prospect_stages;

CREATE POLICY "Admins and managers can view broker prospect stages"
ON public.broker_prospect_stages
FOR SELECT
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can insert broker prospect stages" ON public.broker_prospect_stages;

CREATE POLICY "Admins and managers can insert broker prospect stages"
ON public.broker_prospect_stages
FOR INSERT
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can update broker prospect stages" ON public.broker_prospect_stages;

CREATE POLICY "Admins and managers can update broker prospect stages"
ON public.broker_prospect_stages
FOR UPDATE
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DROP POLICY IF EXISTS "Admins and managers can delete broker prospect stages" ON public.broker_prospect_stages;

CREATE POLICY "Admins and managers can delete broker prospect stages"
ON public.broker_prospect_stages
FOR DELETE
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'gerente')
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'broker_prospect_stages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.broker_prospect_stages;
  END IF;
END $$;
