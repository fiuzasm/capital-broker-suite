-- 1) Revogar EXECUTE público de funções que são SÓ triggers
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;

-- 2) Garantir que anon NUNCA execute funções de autorização
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_admin_or_manager(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.can_access_lead_file(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_user_approved(uuid) FROM anon;

-- 3) RPCs dedicados de aprovação com checagem interna de admin (defesa em profundidade)
CREATE OR REPLACE FUNCTION public.admin_approve_user(_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '28000';
  END IF;
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem aprovar usuários' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles
  SET approval_status = 'approved',
      approved_at = now(),
      approved_by = auth.uid()
  WHERE id = _target_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_user(_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '28000';
  END IF;
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem rejeitar usuários' USING ERRCODE = '42501';
  END IF;
  IF _target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Você não pode rejeitar a si mesmo' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles
  SET approval_status = 'rejected',
      approved_at = now(),
      approved_by = auth.uid()
  WHERE id = _target_user_id;
END;
$$;

-- 4) Trancar EXECUTE: somente authenticated pode invocar (admin é checado dentro)
REVOKE EXECUTE ON FUNCTION public.admin_approve_user(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_reject_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_user(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_user(uuid) TO authenticated;