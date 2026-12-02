CREATE TABLE IF NOT EXISTS public.contract_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'ativo', 'arquivado')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contract_template_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.contract_templates(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  source_file TEXT NOT NULL,
  source_filename TEXT NOT NULL,
  fields_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
  placeholder_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'ativo', 'arquivado')),
  observations TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(template_id, version)
);

CREATE TABLE IF NOT EXISTS public.contract_counters (
  year INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.generated_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_number TEXT UNIQUE,
  template_id UUID NOT NULL REFERENCES public.contract_templates(id) ON DELETE RESTRICT,
  template_version_id UUID NOT NULL REFERENCES public.contract_template_versions(id) ON DELETE RESTRICT,
  counterparty_name TEXT NOT NULL,
  counterparty_document TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'gerado', 'cancelado', 'enviado', 'aguardando_assinatura', 'assinado', 'vencido')),
  data_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  docx_file TEXT,
  docx_filename TEXT,
  pdf_file TEXT,
  pdf_filename TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  generated_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  cancellation_reason TEXT
);

CREATE TABLE IF NOT EXISTS public.contract_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contract_templates_status ON public.contract_templates(status);

CREATE INDEX IF NOT EXISTS idx_contract_template_versions_template ON public.contract_template_versions(template_id);

CREATE INDEX IF NOT EXISTS idx_generated_contracts_status ON public.generated_contracts(status);

CREATE INDEX IF NOT EXISTS idx_generated_contracts_number ON public.generated_contracts(contract_number);

CREATE INDEX IF NOT EXISTS idx_generated_contracts_counterparty ON public.generated_contracts(counterparty_name);

CREATE INDEX IF NOT EXISTS idx_contract_audit_logs_entity ON public.contract_audit_logs(entity_type, entity_id);

ALTER TABLE public.contract_templates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contract_template_versions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contract_counters ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.generated_contracts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contract_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "contract_templates_admin_all" ON public.contract_templates;

CREATE POLICY "contract_templates_admin_all"
ON public.contract_templates FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "contract_template_versions_admin_all" ON public.contract_template_versions;

CREATE POLICY "contract_template_versions_admin_all"
ON public.contract_template_versions FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "contract_counters_admin_all" ON public.contract_counters;

CREATE POLICY "contract_counters_admin_all"
ON public.contract_counters FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "generated_contracts_admin_all" ON public.generated_contracts;

CREATE POLICY "generated_contracts_admin_all"
ON public.generated_contracts FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "contract_audit_logs_admin_read" ON public.contract_audit_logs;

CREATE POLICY "contract_audit_logs_admin_read"
ON public.contract_audit_logs FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "contract_audit_logs_admin_insert" ON public.contract_audit_logs;

CREATE POLICY "contract_audit_logs_admin_insert"
ON public.contract_audit_logs FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.next_contract_number()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM now())::INTEGER;
  v_next INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Acesso nao autorizado.';
  END IF;

  INSERT INTO public.contract_counters(year, last_number)
  VALUES (v_year, 1)
  ON CONFLICT (year)
  DO UPDATE SET last_number = public.contract_counters.last_number + 1, updated_at = now()
  RETURNING last_number INTO v_next;

  RETURN 'FCC-CTR-' || v_year || '-' || LPAD(v_next::TEXT, 6, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.touch_contract_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contract_templates_updated_at ON public.contract_templates;

CREATE TRIGGER trg_contract_templates_updated_at
BEFORE UPDATE ON public.contract_templates
FOR EACH ROW EXECUTE FUNCTION public.touch_contract_updated_at();

DROP TRIGGER IF EXISTS trg_generated_contracts_updated_at ON public.generated_contracts;

CREATE TRIGGER trg_generated_contracts_updated_at
BEFORE UPDATE ON public.generated_contracts
FOR EACH ROW EXECUTE FUNCTION public.touch_contract_updated_at();
