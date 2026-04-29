-- ============================================================
-- ACCESS LOGS
-- ============================================================
CREATE TABLE public.access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  actor_email TEXT,
  event_type TEXT NOT NULL, -- login, logout, user_approved, user_rejected, role_changed, data_deletion_requested, data_deletion_approved, data_deletion_rejected
  target_user_id UUID,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_access_logs_user ON public.access_logs(user_id, created_at DESC);
CREATE INDEX idx_access_logs_event ON public.access_logs(event_type, created_at DESC);
CREATE INDEX idx_access_logs_created ON public.access_logs(created_at DESC);

ALTER TABLE public.access_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY access_logs_select_own_or_admin ON public.access_logs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY access_logs_insert_own ON public.access_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR user_id IS NULL);

-- Função pública para registrar log do próprio usuário (login/logout do client)
CREATE OR REPLACE FUNCTION public.log_access_event(
  _event_type TEXT,
  _ip TEXT DEFAULT NULL,
  _ua TEXT DEFAULT NULL,
  _metadata JSONB DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.access_logs (user_id, actor_email, event_type, ip_address, user_agent, metadata)
  VALUES (auth.uid(), v_email, _event_type, _ip, _ua, COALESCE(_metadata, '{}'::jsonb));
END;
$$;

-- ============================================================
-- TRIGGERS DE AÇÕES SENSÍVEIS
-- ============================================================
-- Aprovar / Rejeitar usuário (profiles.approval_status)
CREATE OR REPLACE FUNCTION public.log_profile_approval_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_event TEXT; v_email TEXT; v_actor_email TEXT;
BEGIN
  IF NEW.approval_status IS DISTINCT FROM OLD.approval_status THEN
    IF NEW.approval_status = 'approved' THEN v_event := 'user_approved';
    ELSIF NEW.approval_status = 'rejected' THEN v_event := 'user_rejected';
    ELSE RETURN NEW;
    END IF;
    SELECT email INTO v_email FROM auth.users WHERE id = NEW.id;
    SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();
    INSERT INTO public.access_logs (user_id, actor_email, event_type, target_user_id, metadata)
    VALUES (auth.uid(), v_actor_email, v_event, NEW.id,
      jsonb_build_object('target_email', v_email, 'from', OLD.approval_status, 'to', NEW.approval_status));
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_log_profile_approval
AFTER UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.log_profile_approval_change();

-- Mudança de role
CREATE OR REPLACE FUNCTION public.log_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_email TEXT; v_actor_email TEXT; v_target UUID; v_role TEXT; v_action TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_target := NEW.user_id; v_role := NEW.role::text; v_action := 'role_added';
  ELSIF TG_OP = 'DELETE' THEN
    v_target := OLD.user_id; v_role := OLD.role::text; v_action := 'role_removed';
  ELSE
    RETURN NEW;
  END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = v_target;
  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.access_logs (user_id, actor_email, event_type, target_user_id, metadata)
  VALUES (auth.uid(), v_actor_email, 'role_changed', v_target,
    jsonb_build_object('action', v_action, 'role', v_role, 'target_email', v_email));
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_log_role_insert
AFTER INSERT ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.log_role_change();

CREATE TRIGGER trg_log_role_delete
AFTER DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.log_role_change();

-- ============================================================
-- DATA DELETION REQUESTS (LGPD)
-- ============================================================
CREATE TABLE public.data_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  user_email TEXT,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, approved, rejected
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID,
  review_notes TEXT,
  UNIQUE (user_id, status) -- evita múltiplos pendentes; permite histórico
);

CREATE INDEX idx_ddr_status ON public.data_deletion_requests(status, requested_at DESC);

ALTER TABLE public.data_deletion_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY ddr_select ON public.data_deletion_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY ddr_insert_own ON public.data_deletion_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending');

CREATE POLICY ddr_update_admin ON public.data_deletion_requests
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Função: usuário cria pedido
CREATE OR REPLACE FUNCTION public.request_account_deletion(_reason TEXT DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id UUID; v_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '28000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.data_deletion_requests WHERE user_id = auth.uid() AND status = 'pending') THEN
    RAISE EXCEPTION 'Já existe uma solicitação pendente' USING ERRCODE = '23505';
  END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.data_deletion_requests (user_id, user_email, reason)
  VALUES (auth.uid(), v_email, _reason)
  RETURNING id INTO v_id;
  INSERT INTO public.access_logs (user_id, actor_email, event_type, target_user_id, metadata)
  VALUES (auth.uid(), v_email, 'data_deletion_requested', auth.uid(), jsonb_build_object('request_id', v_id));
  RETURN v_id;
END;
$$;

-- Função: admin aprova (anonimiza profile e broker; mantém leads p/ histórico)
CREATE OR REPLACE FUNCTION public.admin_approve_deletion(_request_id UUID, _notes TEXT DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_user UUID; v_email TEXT; v_actor_email TEXT;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem aprovar' USING ERRCODE = '42501';
  END IF;
  SELECT user_id INTO v_user FROM public.data_deletion_requests WHERE id = _request_id AND status = 'pending';
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Solicitação não encontrada ou já processada' USING ERRCODE = '02000';
  END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = v_user;
  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();

  -- Anonimiza profile
  UPDATE public.profiles
     SET full_name = '[Removido pelo titular]',
         phone = NULL, city = NULL, avatar_url = NULL,
         approval_status = 'rejected'
   WHERE id = v_user;

  -- Anonimiza broker (preserva leads/comissões)
  UPDATE public.brokers
     SET full_name = '[Removido pelo titular]',
         email = 'removido-' || v_user::text || '@anonimizado.local',
         phone = NULL, city = NULL, status = 'inativo'
   WHERE user_id = v_user;

  UPDATE public.data_deletion_requests
     SET status = 'approved', reviewed_at = now(), reviewed_by = auth.uid(), review_notes = _notes
   WHERE id = _request_id;

  INSERT INTO public.access_logs (user_id, actor_email, event_type, target_user_id, metadata)
  VALUES (auth.uid(), v_actor_email, 'data_deletion_approved', v_user,
    jsonb_build_object('request_id', _request_id, 'target_email', v_email));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_deletion(_request_id UUID, _notes TEXT DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_user UUID; v_actor_email TEXT;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem rejeitar' USING ERRCODE = '42501';
  END IF;
  SELECT user_id INTO v_user FROM public.data_deletion_requests WHERE id = _request_id AND status = 'pending';
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Solicitação não encontrada ou já processada' USING ERRCODE = '02000';
  END IF;
  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();
  UPDATE public.data_deletion_requests
     SET status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid(), review_notes = _notes
   WHERE id = _request_id;
  INSERT INTO public.access_logs (user_id, actor_email, event_type, target_user_id, metadata)
  VALUES (auth.uid(), v_actor_email, 'data_deletion_rejected', v_user, jsonb_build_object('request_id', _request_id));
END;
$$;