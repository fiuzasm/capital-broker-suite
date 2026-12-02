ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS operation_id uuid DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS operation_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS workflow_status text NOT NULL DEFAULT 'documentacao_pendente';

CREATE UNIQUE INDEX IF NOT EXISTS leads_operation_id_key
  ON public.leads(operation_id);

CREATE INDEX IF NOT EXISTS leads_operation_type_idx
  ON public.leads(operation_type);

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_workflow_status_check;

ALTER TABLE public.leads ADD CONSTRAINT leads_workflow_status_check CHECK (
  workflow_status IN (
    'rascunho', 'documentacao_pendente', 'documentacao_completa',
    'em_analise', 'aprovado', 'recusado', 'cancelado'
  )
);

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS requirement_key text,
  ADD COLUMN IF NOT EXISTS uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  ALTER TYPE public.doc_status ADD VALUE IF NOT EXISTS 'em_analise';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

INSERT INTO public.products (name, description, active)
SELECT v.name, v.description, true
FROM (VALUES
  ('Financiamento Imobiliário', 'Financiamento para aquisição de imóveis com condições competitivas e prazos de até 420 meses.'),
  ('Auto Equity', 'Crédito com garantia de veículo para clientes que desejam utilizar seu automóvel como garantia.'),
  ('Financiamento de Automóvel', 'Financiamento para aquisição de veículos novos ou usados com análise das melhores condições disponíveis.')
) AS v(name, description)
WHERE NOT EXISTS (
  SELECT 1 FROM public.products p WHERE lower(p.name) = lower(v.name)
);

INSERT INTO public.document_requirements
  (doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
SELECT * FROM (VALUES
  ('Documento de identificação - RG ou CNH', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('Comprovante de residência atualizado', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('Comprovante de estado civil', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('IRPF 2026 completo', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('Recibo de entrega do IRPF 2026', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('3 últimos holerites ou comprovantes de renda', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('3 últimos extratos bancários', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('Matrícula atualizada do imóvel', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('IPTU / dados cadastrais do imóvel', NULL, 'PF', NULL, NULL, 'real_estate_financing', true, true),
  ('Documento de Identidade (CNH ou RG)', NULL, 'PF', NULL, NULL, 'auto_equity', true, true),
  ('Comprovante de residência (últimos 60 dias)', NULL, 'PF', NULL, NULL, 'auto_equity', true, true),
  ('IRPF e Recibo 2026', NULL, 'PF', NULL, NULL, 'auto_equity', true, true),
  ('Extratos bancários dos últimos 90 dias', NULL, 'PF', NULL, NULL, 'auto_equity', true, true),
  ('CRLV-e atualizado do veículo', NULL, 'PF', NULL, NULL, 'auto_equity', true, true),
  ('CNH ou RG', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true),
  ('CPF', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true),
  ('Comprovante de residência atualizado', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true),
  ('Comprovante de estado civil', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true),
  ('IRPF 2026', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true),
  ('Recibo do IRPF 2026', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true),
  ('3 últimos comprovantes de renda / holerites', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true),
  ('Extratos bancários dos últimos 90 dias', NULL, 'PF', NULL, NULL, 'vehicle_financing', true, true)
) AS v(doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
WHERE NOT EXISTS (
  SELECT 1 FROM public.document_requirements d
  WHERE d.doc_name = v.doc_name AND d.operation_type = v.operation_type
);

CREATE OR REPLACE FUNCTION public.audit_lead_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN
    INSERT INTO public.proposal_history (lead_id, user_id, action, details)
    VALUES (
      NEW.id,
      auth.uid(),
      'Lead atualizado',
      jsonb_build_object(
        'before', to_jsonb(OLD) - ARRAY['updated_at'],
        'after', to_jsonb(NEW) - ARRAY['updated_at']
      )
    );
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_audit_lead_update ON public.leads;

CREATE TRIGGER trg_audit_lead_update
AFTER UPDATE ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.audit_lead_update();
