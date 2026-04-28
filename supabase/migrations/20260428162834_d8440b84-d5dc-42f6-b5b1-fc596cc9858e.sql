
-- =========================================================
-- ENUMS
-- =========================================================
CREATE TYPE public.app_role AS ENUM ('admin', 'gerente', 'corretor');
CREATE TYPE public.client_type AS ENUM ('PF', 'PJ');
CREATE TYPE public.lead_status AS ENUM (
  'novo_lead','em_contato','documentacao_pendente','documentacao_recebida',
  'em_analise_interna','defesa_enviada_banco','aprovado','reprovado',
  'contrato_emitido','pago'
);
CREATE TYPE public.doc_status AS ENUM ('pendente','recebido','invalido','aprovado');
CREATE TYPE public.commission_status AS ENUM ('pendente','liberada','paga');
CREATE TYPE public.broker_status AS ENUM ('ativo','inativo');

-- =========================================================
-- PROFILES
-- =========================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  city TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- USER ROLES
-- =========================================================
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_manager(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('admin','gerente')
  );
$$;

-- =========================================================
-- BROKERS
-- =========================================================
CREATE TABLE public.brokers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  city TEXT,
  status broker_status NOT NULL DEFAULT 'ativo',
  commission_percent NUMERIC(5,2) NOT NULL DEFAULT 1.5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.brokers ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- LEADS / PROPOSALS (1 lead -> 1 proposal in this version)
-- =========================================================
CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  city TEXT,
  client_type client_type NOT NULL DEFAULT 'PF',
  property_type TEXT,
  property_value NUMERIC(14,2),
  desired_credit NUMERIC(14,2),
  monthly_income NUMERIC(14,2),
  broker_id UUID REFERENCES public.brokers(id) ON DELETE SET NULL,
  origin TEXT,
  status lead_status NOT NULL DEFAULT 'novo_lead',
  internal_notes TEXT,
  bank_id UUID,
  product_id UUID,
  rejection_reason TEXT,
  approved_at TIMESTAMPTZ,
  contract_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_leads_status ON public.leads(status);
CREATE INDEX idx_leads_broker ON public.leads(broker_id);

-- =========================================================
-- DOCUMENTS
-- =========================================================
CREATE TABLE public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  doc_name TEXT NOT NULL,
  doc_status doc_status NOT NULL DEFAULT 'pendente',
  file_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- COMMISSIONS
-- =========================================================
CREATE TABLE public.commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  broker_id UUID NOT NULL REFERENCES public.brokers(id) ON DELETE CASCADE,
  operation_value NUMERIC(14,2) NOT NULL,
  percent NUMERIC(5,2) NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  status commission_status NOT NULL DEFAULT 'pendente',
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- BANKS / PRODUCTS / TEMPLATES / HISTORY
-- =========================================================
CREATE TABLE public.banks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.banks ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.message_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  category TEXT,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.proposal_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.proposal_history ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- POLICIES
-- =========================================================
-- profiles
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE TO authenticated
USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT TO authenticated
WITH CHECK (id = auth.uid());

-- user_roles
CREATE POLICY "roles_select_own_or_admin" ON public.user_roles FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin_or_manager(auth.uid()));
CREATE POLICY "roles_admin_manage" ON public.user_roles FOR ALL TO authenticated
USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- brokers: admin/gerente full; corretor sees own row
CREATE POLICY "brokers_select" ON public.brokers FOR SELECT TO authenticated
USING (public.is_admin_or_manager(auth.uid()) OR user_id = auth.uid());
CREATE POLICY "brokers_admin_manage" ON public.brokers FOR ALL TO authenticated
USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- leads: admin/gerente full; corretor only own (matched via brokers.user_id)
CREATE POLICY "leads_select" ON public.leads FOR SELECT TO authenticated
USING (
  public.is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
);
CREATE POLICY "leads_insert" ON public.leads FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
);
CREATE POLICY "leads_update" ON public.leads FOR UPDATE TO authenticated
USING (
  public.is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
);
CREATE POLICY "leads_delete_admin" ON public.leads FOR DELETE TO authenticated
USING (public.has_role(auth.uid(),'admin'));

-- documents: tied to lead access
CREATE POLICY "documents_select" ON public.documents FOR SELECT TO authenticated
USING (
  public.is_admin_or_manager(auth.uid())
  OR lead_id IN (SELECT id FROM public.leads WHERE broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid()))
);
CREATE POLICY "documents_modify" ON public.documents FOR ALL TO authenticated
USING (
  public.is_admin_or_manager(auth.uid())
  OR lead_id IN (SELECT id FROM public.leads WHERE broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid()))
)
WITH CHECK (
  public.is_admin_or_manager(auth.uid())
  OR lead_id IN (SELECT id FROM public.leads WHERE broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid()))
);

-- commissions
CREATE POLICY "commissions_select" ON public.commissions FOR SELECT TO authenticated
USING (
  public.is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
);
CREATE POLICY "commissions_admin_manage" ON public.commissions FOR ALL TO authenticated
USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- banks/products/templates: read all authenticated; write admin/gerente
CREATE POLICY "banks_read" ON public.banks FOR SELECT TO authenticated USING (true);
CREATE POLICY "banks_write" ON public.banks FOR ALL TO authenticated
USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "products_read" ON public.products FOR SELECT TO authenticated USING (true);
CREATE POLICY "products_write" ON public.products FOR ALL TO authenticated
USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));
CREATE POLICY "templates_read" ON public.message_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY "templates_write" ON public.message_templates FOR ALL TO authenticated
USING (public.is_admin_or_manager(auth.uid())) WITH CHECK (public.is_admin_or_manager(auth.uid()));

-- proposal_history
CREATE POLICY "history_select" ON public.proposal_history FOR SELECT TO authenticated
USING (
  public.is_admin_or_manager(auth.uid())
  OR lead_id IN (SELECT id FROM public.leads WHERE broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid()))
);
CREATE POLICY "history_insert" ON public.proposal_history FOR INSERT TO authenticated
WITH CHECK (auth.uid() IS NOT NULL);

-- =========================================================
-- TRIGGERS
-- =========================================================
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TRIGGER trg_profiles_touch BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_brokers_touch BEFORE UPDATE ON public.brokers FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_leads_touch BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_documents_touch BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Auto-create profile + role on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email));
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'corretor');
  RETURN NEW;
END $$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
