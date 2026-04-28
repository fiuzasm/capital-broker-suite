
-- === 1) Bancos parceiros: critérios avançados ===
ALTER TABLE public.banks
  ADD COLUMN IF NOT EXISTS max_ltv numeric,
  ADD COLUMN IF NOT EXISTS min_value numeric,
  ADD COLUMN IF NOT EXISTS max_value numeric,
  ADD COLUMN IF NOT EXISTS accepted_property_types text[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS accepted_products text[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS accepted_client_types text[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS min_income numeric,
  ADD COLUMN IF NOT EXISTS observations text;

-- === 2) Leads: campos para pré-análise e novos dados ===
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS marital_status text,
  ADD COLUMN IF NOT EXISTS property_paid_off boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS credit_purpose text,
  ADD COLUMN IF NOT EXISTS operation_type text,
  ADD COLUMN IF NOT EXISTS ltv numeric,
  ADD COLUMN IF NOT EXISTS max_releasable numeric,
  ADD COLUMN IF NOT EXISTS internal_score integer,
  ADD COLUMN IF NOT EXISTS pre_analysis_status text,
  ADD COLUMN IF NOT EXISTS docs_completion_percent integer,
  ADD COLUMN IF NOT EXISTS commercial_defense text,
  ADD COLUMN IF NOT EXISTS commercial_defense_generated_at timestamptz,
  ADD COLUMN IF NOT EXISTS loss_reason_id uuid,
  ADD COLUMN IF NOT EXISTS last_stage_change_at timestamptz DEFAULT now();

-- === 3) Motivos padronizados de perda/reprovação ===
CREATE TABLE IF NOT EXISTS public.loss_reasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  category text NOT NULL DEFAULT 'perda', -- perda | reprovacao
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.loss_reasons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loss_reasons_read ON public.loss_reasons;
CREATE POLICY loss_reasons_read ON public.loss_reasons FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS loss_reasons_write ON public.loss_reasons;
CREATE POLICY loss_reasons_write ON public.loss_reasons FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid())) WITH CHECK (is_admin_or_manager(auth.uid()));

INSERT INTO public.loss_reasons (label, category) VALUES
  ('Cliente desistiu', 'perda'),
  ('Sem retorno do cliente', 'perda'),
  ('Fechou com concorrente', 'perda'),
  ('Renda insuficiente', 'reprovacao'),
  ('Restrição cadastral (SPC/Serasa)', 'reprovacao'),
  ('Imóvel não aceito pelo banco', 'reprovacao'),
  ('Documentação incompleta', 'reprovacao'),
  ('LTV acima do permitido', 'reprovacao'),
  ('Avaliação do imóvel abaixo do esperado', 'reprovacao')
ON CONFLICT DO NOTHING;

-- === 4) SLA por etapa do funil ===
CREATE TABLE IF NOT EXISTS public.stage_sla (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage text NOT NULL UNIQUE,
  max_days integer NOT NULL,
  warning_days integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.stage_sla ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stage_sla_read ON public.stage_sla;
CREATE POLICY stage_sla_read ON public.stage_sla FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS stage_sla_write ON public.stage_sla;
CREATE POLICY stage_sla_write ON public.stage_sla FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid())) WITH CHECK (is_admin_or_manager(auth.uid()));

INSERT INTO public.stage_sla (stage, max_days, warning_days) VALUES
  ('novo_lead', 2, 1),
  ('em_analise', 5, 3),
  ('documentacao', 7, 5),
  ('proposta_enviada', 7, 5),
  ('aprovado', 10, 7),
  ('contrato', 15, 10)
ON CONFLICT (stage) DO NOTHING;

-- === 5) Tarefas / Lembretes ===
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  assigned_to uuid,
  created_by uuid,
  due_at timestamptz,
  status text NOT NULL DEFAULT 'pendente', -- pendente | em_andamento | concluida | cancelada
  priority text NOT NULL DEFAULT 'media',  -- baixa | media | alta
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tasks_select ON public.tasks;
CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated
USING (
  is_admin_or_manager(auth.uid())
  OR assigned_to = auth.uid()
  OR created_by = auth.uid()
  OR (lead_id IS NOT NULL AND lead_id IN (
    SELECT l.id FROM public.leads l
    JOIN public.brokers b ON b.id = l.broker_id
    WHERE b.user_id = auth.uid()
  ))
);

DROP POLICY IF EXISTS tasks_insert ON public.tasks;
CREATE POLICY tasks_insert ON public.tasks FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL AND (
    is_admin_or_manager(auth.uid())
    OR (lead_id IS NOT NULL AND lead_id IN (
      SELECT l.id FROM public.leads l
      JOIN public.brokers b ON b.id = l.broker_id
      WHERE b.user_id = auth.uid()
    ))
  )
);

DROP POLICY IF EXISTS tasks_update ON public.tasks;
CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated
USING (
  is_admin_or_manager(auth.uid())
  OR assigned_to = auth.uid()
  OR created_by = auth.uid()
);

DROP POLICY IF EXISTS tasks_delete ON public.tasks;
CREATE POLICY tasks_delete ON public.tasks FOR DELETE TO authenticated
USING (is_admin_or_manager(auth.uid()) OR created_by = auth.uid());

CREATE TRIGGER trg_tasks_updated_at
BEFORE UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- === 6) Histórico de contato com cliente ===
CREATE TABLE IF NOT EXISTS public.contact_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  channel text NOT NULL, -- whatsapp | ligacao | email | presencial | outro
  direction text NOT NULL DEFAULT 'saida', -- entrada | saida
  summary text NOT NULL,
  next_contact_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.contact_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_logs_select ON public.contact_logs;
CREATE POLICY contact_logs_select ON public.contact_logs FOR SELECT TO authenticated
USING (
  is_admin_or_manager(auth.uid())
  OR lead_id IN (
    SELECT l.id FROM public.leads l
    JOIN public.brokers b ON b.id = l.broker_id
    WHERE b.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS contact_logs_insert ON public.contact_logs;
CREATE POLICY contact_logs_insert ON public.contact_logs FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL AND (
    is_admin_or_manager(auth.uid())
    OR lead_id IN (
      SELECT l.id FROM public.leads l
      JOIN public.brokers b ON b.id = l.broker_id
      WHERE b.user_id = auth.uid()
    )
  )
);

-- === 7) Checklist inteligente: regras de documentos exigidos ===
CREATE TABLE IF NOT EXISTS public.document_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_name text NOT NULL,
  client_type text, -- PF | PJ | NULL = ambos
  marital_status text, -- casado | solteiro | uniao_estavel | NULL = qualquer
  property_status text, -- quitado | alienado | NULL = qualquer
  operation_type text, -- home_equity | refinanciamento | NULL = qualquer
  required boolean NOT NULL DEFAULT true,
  description text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.document_requirements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS doc_req_read ON public.document_requirements;
CREATE POLICY doc_req_read ON public.document_requirements FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS doc_req_write ON public.document_requirements;
CREATE POLICY doc_req_write ON public.document_requirements FOR ALL TO authenticated
  USING (is_admin_or_manager(auth.uid())) WITH CHECK (is_admin_or_manager(auth.uid()));

INSERT INTO public.document_requirements (doc_name, client_type, marital_status, property_status, operation_type, required, description) VALUES
  ('RG/CNH', NULL, NULL, NULL, NULL, true, 'Documento de identidade do titular'),
  ('CPF', 'PF', NULL, NULL, NULL, true, 'CPF do titular'),
  ('Comprovante de Residência', NULL, NULL, NULL, NULL, true, 'Conta de luz/água/telefone'),
  ('Comprovante de Renda', NULL, NULL, NULL, NULL, true, 'Holerite, IR ou extrato'),
  ('Certidão de Casamento', 'PF', 'casado', NULL, NULL, true, 'Para clientes casados'),
  ('Declaração União Estável', 'PF', 'uniao_estavel', NULL, NULL, true, 'Para união estável'),
  ('Matrícula do Imóvel', NULL, NULL, NULL, NULL, true, 'Atualizada (até 30 dias)'),
  ('IPTU', NULL, NULL, NULL, NULL, true, 'Último carnê'),
  ('Certidão Negativa do Imóvel', NULL, NULL, 'quitado', NULL, true, 'Comprova que está livre de ônus'),
  ('Contrato de Financiamento Atual', NULL, NULL, 'alienado', 'refinanciamento', true, 'Para refinanciamento'),
  ('Saldo Devedor Atualizado', NULL, NULL, 'alienado', 'refinanciamento', true, 'Banco credor atual'),
  ('Contrato Social', 'PJ', NULL, NULL, NULL, true, 'Última alteração consolidada'),
  ('Faturamento últimos 12 meses', 'PJ', NULL, NULL, NULL, true, 'PJ apenas')
ON CONFLICT DO NOTHING;
