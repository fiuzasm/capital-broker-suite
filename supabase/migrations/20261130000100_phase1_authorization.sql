-- Keep the caller's approval and operational scopes separate.
CREATE SCHEMA IF NOT EXISTS capital_private;
REVOKE ALL ON SCHEMA capital_private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_user_approved(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(_user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = _user_id AND p.approval_status = 'approved'
  ), false)
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_user_approved(_user_id) AND EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = _user_id AND r.role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_manager(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.has_role(_user_id, 'admin') OR public.has_role(_user_id, 'gerente')
$$;

CREATE OR REPLACE FUNCTION public.get_member_broker_ids(_user_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.broker_id FROM public.broker_members m
  JOIN public.brokers b ON b.id = m.broker_id
  WHERE public.has_role(_user_id, 'corretor')
    AND m.member_user_id = _user_id AND m.status = 'active' AND b.status = 'ativo'
$$;

CREATE OR REPLACE FUNCTION public.is_broker_owner(_user_id uuid, _broker_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_user_approved(_user_id) AND EXISTS (
    SELECT 1 FROM public.brokers b
    WHERE b.id = _broker_id AND b.user_id = _user_id AND b.status = 'ativo'
  )
$$;

CREATE FUNCTION public.is_operational_user()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_admin_or_manager(auth.uid()) OR (
    public.has_role(auth.uid(), 'corretor') AND (
      EXISTS (SELECT 1 FROM public.brokers b WHERE b.user_id = auth.uid() AND b.status = 'ativo')
      OR EXISTS (SELECT 1 FROM public.get_member_broker_ids(auth.uid()))
    )
  )
$$;

CREATE FUNCTION public.can_access_broker(_broker_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_admin_or_manager(auth.uid()) OR (
    public.has_role(auth.uid(), 'corretor') AND (
      public.is_broker_owner(auth.uid(), _broker_id)
      OR _broker_id IN (SELECT public.get_member_broker_ids(auth.uid()))
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.can_access_lead_file(_user_id uuid, _lead_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(_user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.leads l WHERE l.id = _lead_id AND public.can_access_broker(l.broker_id)
  ), false)
$$;

REVOKE EXECUTE ON FUNCTION public.is_user_approved(uuid), public.has_role(uuid, public.app_role),
  public.is_admin_or_manager(uuid), public.get_member_broker_ids(uuid), public.is_broker_owner(uuid, uuid),
  public.is_operational_user(), public.can_access_broker(uuid), public.can_access_lead_file(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_user_approved(uuid), public.has_role(uuid, public.app_role),
  public.is_admin_or_manager(uuid), public.get_member_broker_ids(uuid), public.is_broker_owner(uuid, uuid),
  public.is_operational_user(), public.can_access_broker(uuid), public.can_access_lead_file(uuid, uuid)
  TO authenticated;

-- The Auth trigger owns profile creation. Keep the user's own profile readable at login.
DROP POLICY profiles_insert_own ON public.profiles;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (id, approval_status, approved_at, approved_by, created_at, updated_at)
  ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE (full_name, phone, city, avatar_url) ON public.profiles TO authenticated;
ALTER POLICY profiles_update_own ON public.profiles
  USING (id = auth.uid() AND public.is_user_approved(auth.uid()))
  WITH CHECK (id = auth.uid());

DROP POLICY roles_admin_manage ON public.user_roles;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.user_roles FROM PUBLIC, anon, authenticated;
ALTER POLICY roles_select_own_or_admin ON public.user_roles USING (
  (user_id = auth.uid() AND public.is_user_approved(auth.uid())) OR public.is_admin_or_manager(auth.uid())
);

-- Only the validated team operation may write memberships.
DROP POLICY broker_members_insert ON public.broker_members;
DROP POLICY broker_members_update ON public.broker_members;
DROP POLICY broker_members_delete ON public.broker_members;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.broker_members FROM PUBLIC, anon, authenticated;
ALTER POLICY broker_members_select ON public.broker_members USING (
  status = 'active' AND (
    public.is_admin_or_manager(auth.uid())
    OR public.is_broker_owner(auth.uid(), broker_id)
    OR (member_user_id = auth.uid() AND broker_id IN (SELECT public.get_member_broker_ids(auth.uid())))
  )
);

ALTER POLICY brokers_select ON public.brokers USING (
  public.is_admin_or_manager(auth.uid()) OR public.is_broker_owner(auth.uid(), id)
);

-- Existing broker management may edit business fields, while identity links require privileged provisioning.
REVOKE INSERT, UPDATE, TRUNCATE ON public.brokers FROM PUBLIC, anon, authenticated;
REVOKE INSERT (user_id), UPDATE (user_id) ON public.brokers FROM PUBLIC, anon, authenticated;
GRANT INSERT (full_name, email, phone, city, status, commission_percent),
  UPDATE (full_name, email, phone, city, status, commission_percent) ON public.brokers TO authenticated;

ALTER POLICY leads_select ON public.leads USING (public.can_access_broker(broker_id));
ALTER POLICY leads_insert ON public.leads WITH CHECK (
  public.can_access_broker(broker_id)
  AND (status = 'novo_lead' OR public.is_admin_or_manager(auth.uid()))
);
ALTER POLICY leads_update ON public.leads USING (public.can_access_broker(broker_id))
  WITH CHECK (public.can_access_broker(broker_id));

CREATE FUNCTION capital_private.guard_lead_assignment()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated' AND NOT public.is_admin_or_manager(auth.uid())
     AND NEW.broker_id IS DISTINCT FROM OLD.broker_id THEN
    RAISE EXCEPTION 'Apenas a equipe interna pode alterar o corretor da operação' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_lead_assignment BEFORE UPDATE OF broker_id ON public.leads
FOR EACH ROW EXECUTE FUNCTION capital_private.guard_lead_assignment();

ALTER POLICY documents_select ON public.documents USING (public.can_access_lead_file(auth.uid(), lead_id));
ALTER POLICY documents_modify ON public.documents USING (public.can_access_lead_file(auth.uid(), lead_id))
  WITH CHECK (public.can_access_lead_file(auth.uid(), lead_id));
ALTER POLICY history_select ON public.proposal_history USING (public.can_access_lead_file(auth.uid(), lead_id));
ALTER POLICY history_insert ON public.proposal_history WITH CHECK (public.can_access_lead_file(auth.uid(), lead_id));
ALTER POLICY contact_logs_select ON public.contact_logs USING (public.can_access_lead_file(auth.uid(), lead_id));
ALTER POLICY contact_logs_insert ON public.contact_logs WITH CHECK (public.can_access_lead_file(auth.uid(), lead_id));
ALTER POLICY commissions_select ON public.commissions USING (
  public.is_admin_or_manager(auth.uid()) OR public.is_broker_owner(auth.uid(), broker_id)
);

-- A personal assignment never extends lead access beyond the user's current team.
CREATE POLICY tasks_current_scope ON public.tasks AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_operational_user() AND (lead_id IS NULL OR public.can_access_lead_file(auth.uid(), lead_id)))
  WITH CHECK (public.is_operational_user() AND (lead_id IS NULL OR public.can_access_lead_file(auth.uid(), lead_id)));

CREATE POLICY notifications_current_scope ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_operational_user() AND (lead_id IS NULL OR public.can_access_lead_file(auth.uid(), lead_id)))
  WITH CHECK (public.is_operational_user() AND (lead_id IS NULL OR public.can_access_lead_file(auth.uid(), lead_id)));
REVOKE UPDATE ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'banks', 'products', 'message_templates', 'loss_reasons', 'stage_sla',
    'document_requirements', 'support_topics', 'support_materials', 'notification_preferences'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY operational_access ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
       USING ((SELECT public.is_operational_user())) WITH CHECK ((SELECT public.is_operational_user()))',
      table_name
    );
  END LOOP;
END;
$$;

-- Triggers and the database cron own notification creation.
REVOKE EXECUTE ON FUNCTION public.get_lead_recipients(uuid),
  public.create_notification(uuid, text, text, text, text, uuid, jsonb), public.check_sla_breaches(),
  public.notify_lead_stage_change(), public.notify_document_reviewed(), public.notify_task_assigned()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_lead_recipients(_lead_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id FROM public.leads l
  JOIN public.brokers b ON b.id = l.broker_id AND b.status = 'ativo'
  JOIN public.profiles p ON p.id = b.user_id AND p.approval_status = 'approved'
  WHERE l.id = _lead_id
  UNION
  SELECT p.id FROM public.leads l
  JOIN public.brokers b ON b.id = l.broker_id AND b.status = 'ativo'
  JOIN public.broker_members m ON m.broker_id = b.id AND m.status = 'active'
  JOIN public.profiles p ON p.id = m.member_user_id AND p.approval_status = 'approved'
  WHERE l.id = _lead_id
$$;

-- Reject malformed paths as a policy denial. Keep existing nested file names readable.
CREATE FUNCTION public.lead_id_from_storage_path(_path text)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE
    WHEN _path ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[^/].*$'
    THEN split_part(_path, '/', 1)::uuid
  END
$$;
REVOKE EXECUTE ON FUNCTION public.lead_id_from_storage_path(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_id_from_storage_path(text) TO authenticated;

ALTER POLICY lead_docs_select ON storage.objects USING (
  bucket_id = 'lead-documents'
  AND NOT storage.allow_any_operation(ARRAY['object.sign', 'object.sign_many'])
  AND public.can_access_lead_file(auth.uid(), public.lead_id_from_storage_path(name))
);
ALTER POLICY lead_docs_insert ON storage.objects WITH CHECK (
  bucket_id = 'lead-documents'
  AND NOT storage.allow_any_operation(ARRAY['object.sign_upload_url'])
  AND public.can_access_lead_file(auth.uid(), public.lead_id_from_storage_path(name))
);
ALTER POLICY lead_docs_update ON storage.objects USING (
  bucket_id = 'lead-documents' AND public.can_access_lead_file(auth.uid(), public.lead_id_from_storage_path(name))
) WITH CHECK (
  bucket_id = 'lead-documents' AND public.can_access_lead_file(auth.uid(), public.lead_id_from_storage_path(name))
);
ALTER POLICY lead_docs_delete ON storage.objects USING (
  bucket_id = 'lead-documents' AND public.can_access_lead_file(auth.uid(), public.lead_id_from_storage_path(name))
);
ALTER POLICY support_materials_storage_read ON storage.objects USING (
  bucket_id = 'support-materials' AND public.is_operational_user()
);

CREATE FUNCTION capital_private.check_document_version_path()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.can_access_lead_file(auth.uid(), NEW.lead_id)
     OR public.lead_id_from_storage_path(NEW.file_path) IS DISTINCT FROM NEW.lead_id
     OR NOT EXISTS (
       SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'lead-documents' AND o.name = NEW.file_path
     ) THEN
    RAISE EXCEPTION 'Arquivo inválido para a operação' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER check_document_version_path
BEFORE INSERT OR UPDATE OF lead_id, file_path ON public.document_versions
FOR EACH ROW EXECUTE FUNCTION capital_private.check_document_version_path();

-- Global enforcement is enabled only after enrollment and recovery are rehearsed.
CREATE TABLE capital_private.admin_mfa_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  require_aal2 boolean NOT NULL DEFAULT false
);
INSERT INTO capital_private.admin_mfa_policy DEFAULT VALUES;

CREATE FUNCTION public.admin_can_manage_users()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.has_role(auth.uid(), 'admin') AND EXISTS (
    SELECT 1 FROM capital_private.admin_mfa_policy p WHERE
      CASE WHEN EXISTS (
        SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified'
      ) THEN COALESCE(auth.jwt() ->> 'aal' = 'aal2', false)
      ELSE NOT p.require_aal2 END
  )
$$;
REVOKE EXECUTE ON FUNCTION public.admin_can_manage_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_can_manage_users() TO authenticated;

CREATE FUNCTION capital_private.require_user_administration()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- Serialize privilege changes and check authorization again after waiting.
  PERFORM pg_advisory_xact_lock(6474281);
  IF NOT public.admin_can_manage_users() THEN
    RAISE EXCEPTION 'Acesso administrativo ou verificação em duas etapas insuficiente' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION capital_private.require_user_administration() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ensure_broker_for_approved_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  verified_email text;
  candidate_id uuid;
BEGIN
  IF NEW.approval_status <> 'approved' OR (TG_OP = 'UPDATE' AND OLD.approval_status = 'approved')
     OR EXISTS (SELECT 1 FROM public.brokers WHERE user_id = NEW.id)
     OR EXISTS (SELECT 1 FROM public.broker_members WHERE member_user_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  SELECT email INTO verified_email FROM auth.users WHERE id = NEW.id AND email_confirmed_at IS NOT NULL;
  IF verified_email IS NULL THEN
    RAISE EXCEPTION 'Confirme o e-mail antes de aprovar a conta' USING ERRCODE = '22023';
  END IF;
  SELECT (array_agg(id))[1] INTO candidate_id
  FROM public.brokers WHERE user_id IS NULL AND lower(email) = lower(verified_email)
  HAVING count(*) = 1;
  IF candidate_id IS NOT NULL THEN
    UPDATE public.brokers SET user_id = NEW.id WHERE id = candidate_id AND user_id IS NULL;
    IF FOUND THEN RETURN NEW; END IF;
  END IF;
  INSERT INTO public.brokers (user_id, full_name, email)
  VALUES (NEW.id, COALESCE(NULLIF(NEW.full_name, ''), verified_email), verified_email);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_user(_target_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM capital_private.require_user_administration();
  PERFORM 1 FROM public.profiles WHERE id = _target_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = _target_user_id AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Confirme o e-mail antes de aprovar a conta' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles SET approval_status = 'approved', approved_at = now(), approved_by = auth.uid()
    WHERE id = _target_user_id AND approval_status <> 'approved';
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_user(_target_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM capital_private.require_user_administration();
  IF _target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Você não pode rejeitar a própria conta' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = _target_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.profiles SET approval_status = 'rejected', approved_at = NULL, approved_by = NULL
    WHERE id = _target_user_id AND approval_status <> 'rejected';
END;
$$;

CREATE FUNCTION public.admin_set_user_role(_target_user_id uuid, _role public.app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM capital_private.require_user_administration();
  IF _target_user_id = auth.uid() OR _role IS NULL THEN
    RAISE EXCEPTION 'Escolha outro usuário e um papel válido' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = _target_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM public.user_roles WHERE user_id = _target_user_id AND role <> _role;
  INSERT INTO public.user_roles (user_id, role) VALUES (_target_user_id, _role)
    ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;

CREATE FUNCTION public.admin_delete_user(_target_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM capital_private.require_user_administration();
  IF _target_user_id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _target_user_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Retire o papel de administrador antes de excluir uma conta' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = _target_user_id FOR UPDATE;
  UPDATE public.broker_members SET status = 'removed' WHERE member_user_id = _target_user_id AND status = 'active';
  DELETE FROM auth.users WHERE id = _target_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.access_logs (user_id, event_type, target_user_id)
  VALUES (auth.uid(), 'user_deleted', _target_user_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_approve_user(uuid), public.admin_reject_user(uuid),
  public.admin_set_user_role(uuid, public.app_role), public.admin_delete_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_user(uuid), public.admin_reject_user(uuid),
  public.admin_set_user_role(uuid, public.app_role), public.admin_delete_user(uuid) TO authenticated;

-- The Edge Function resolves the target via Auth. This service-only operation validates
-- the caller, team and target again, including after waiting on concurrent approval.
CREATE FUNCTION public.set_broker_team_member(
  _actor_id uuid, _broker_id uuid, _member_id uuid, _active boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE affected int;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = _member_id FOR UPDATE;
  IF NOT FOUND AND _active THEN
    RAISE EXCEPTION 'Usuário não encontrado' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.brokers b JOIN public.profiles p ON p.id = b.user_id
  WHERE b.id = _broker_id AND b.user_id = _actor_id AND b.status = 'ativo'
    AND p.approval_status = 'approved'
    AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id)
    FOR NO KEY UPDATE OF b;
  IF NOT FOUND THEN RAISE EXCEPTION 'Equipe indisponível' USING ERRCODE = '42501'; END IF;

  IF _active THEN
    IF _actor_id = _member_id OR EXISTS (
      SELECT 1 FROM public.user_roles WHERE user_id = _member_id AND role IN ('admin', 'gerente')
    ) OR EXISTS (
      SELECT 1 FROM public.brokers WHERE user_id = _member_id
    ) OR EXISTS (
      SELECT 1 FROM public.profiles WHERE id = _member_id AND approval_status = 'rejected'
    ) THEN
      RAISE EXCEPTION 'Usuário inelegível para esta equipe' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.broker_members (broker_id, member_user_id, invited_by, status)
    VALUES (_broker_id, _member_id, _actor_id, 'active')
    ON CONFLICT (broker_id, member_user_id) DO UPDATE SET status = 'active', invited_by = EXCLUDED.invited_by
    WHERE public.broker_members.status <> 'active';
  ELSE
    UPDATE public.broker_members SET status = 'removed'
    WHERE broker_id = _broker_id AND member_user_id = _member_id AND status <> 'removed';
  END IF;

  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected > 0 THEN
    INSERT INTO public.access_logs (user_id, event_type, target_user_id, metadata)
    VALUES (_actor_id, CASE WHEN _active THEN 'team_member_added' ELSE 'team_member_removed' END,
      _member_id, jsonb_build_object('broker_id', _broker_id));
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_broker_team_member(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_broker_team_member(uuid, uuid, uuid, boolean) TO service_role;

-- Prevent browser telemetry from impersonating authoritative audit events.
DROP POLICY access_logs_insert_own ON public.access_logs;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.access_logs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_access_event(
  _event_type text, _ip text DEFAULT NULL, _ua text DEFAULT NULL, _metadata jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR _event_type IS NULL OR _event_type NOT IN ('login', 'logout') THEN RETURN; END IF;
  INSERT INTO public.access_logs (user_id, event_type)
  VALUES (auth.uid(), _event_type);
END;
$$;

CREATE OR REPLACE FUNCTION public.log_profile_approval_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.approval_status IS DISTINCT FROM OLD.approval_status
     AND NEW.approval_status IN ('approved', 'rejected') THEN
    INSERT INTO public.access_logs (user_id, event_type, target_user_id, metadata)
    VALUES (auth.uid(), CASE NEW.approval_status WHEN 'approved' THEN 'user_approved' ELSE 'user_rejected' END,
      NEW.id, jsonb_build_object('from', OLD.approval_status, 'to', NEW.approval_status));
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_role_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.access_logs (user_id, event_type, target_user_id, metadata)
    VALUES (auth.uid(), 'role_changed', NEW.user_id, jsonb_build_object('action', 'role_added', 'role', NEW.role));
  ELSE
    INSERT INTO public.access_logs (user_id, event_type, target_user_id, metadata)
    VALUES (auth.uid(), 'role_changed', OLD.user_id, jsonb_build_object('action', 'role_removed', 'role', OLD.role));
  END IF;
  RETURN NULL;
END;
$$;

DROP POLICY ddr_update_admin ON public.data_deletion_requests;
DROP POLICY ddr_insert_own ON public.data_deletion_requests;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.data_deletion_requests FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_access_event(text, text, text, jsonb),
  public.request_account_deletion(text), public.admin_approve_deletion(uuid, text),
  public.admin_reject_deletion(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_access_event(text, text, text, jsonb),
  public.request_account_deletion(text), public.admin_approve_deletion(uuid, text),
  public.admin_reject_deletion(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.ensure_broker_for_approved_user(), public.log_role_change(),
  public.log_profile_approval_change(), public.prevent_lead_status_change_by_broker(),
  capital_private.guard_lead_assignment(), capital_private.check_document_version_path()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_approve_deletion(_request_id UUID, _notes TEXT DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_user uuid;
BEGIN
  PERFORM capital_private.require_user_administration();
  SELECT user_id INTO v_user FROM public.data_deletion_requests WHERE id = _request_id AND status = 'pending' FOR UPDATE;
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Solicitação não encontrada ou já processada' USING ERRCODE = '02000';
  END IF;

  IF v_user = auth.uid() OR EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = v_user AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Retire o papel administrativo antes de aprovar o pedido' USING ERRCODE = '22023';
  END IF;

  -- Anonimiza profile
  UPDATE public.profiles
     SET full_name = '[Removido pelo titular]',
         phone = NULL, city = NULL, avatar_url = NULL,
         approval_status = 'rejected', approved_at = NULL, approved_by = NULL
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

  INSERT INTO public.access_logs (user_id, event_type, target_user_id, metadata)
  VALUES (auth.uid(), 'data_deletion_approved', v_user,
    jsonb_build_object('request_id', _request_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_deletion(_request_id UUID, _notes TEXT DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_user UUID; v_actor_email TEXT;
BEGIN
  PERFORM capital_private.require_user_administration();
  SELECT user_id INTO v_user FROM public.data_deletion_requests WHERE id = _request_id AND status = 'pending' FOR UPDATE;
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Solicitação não encontrada ou já processada' USING ERRCODE = '02000';
  END IF;
  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();
  UPDATE public.data_deletion_requests
     SET status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid(), review_notes = _notes
   WHERE id = _request_id;
  INSERT INTO public.access_logs (user_id, event_type, target_user_id, metadata)
  VALUES (auth.uid(), 'data_deletion_rejected', v_user, jsonb_build_object('request_id', _request_id));
END;
$$;

CREATE FUNCTION capital_private.global_team_owner(_actor_id uuid, _broker_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.brokers b JOIN public.profiles p ON p.id = b.user_id
    WHERE b.id = _broker_id AND b.user_id = _actor_id AND b.status = 'ativo'
      AND p.approval_status = 'approved'
      AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id)
  )
$$;

CREATE FUNCTION public.get_broker_team_members(_actor_id uuid, _broker_id uuid)
RETURNS TABLE (id uuid, member_user_id uuid, created_at timestamptz, full_name text, email text, approval_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT capital_private.global_team_owner(_actor_id, _broker_id) THEN
    RAISE EXCEPTION 'Equipe indisponível' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT m.id, m.member_user_id, m.created_at, p.full_name, u.email::text, p.approval_status::text
    FROM public.broker_members m
    JOIN public.profiles p ON p.id = m.member_user_id
    JOIN auth.users u ON u.id = m.member_user_id
    WHERE m.broker_id = _broker_id AND m.status = 'active'
    ORDER BY m.created_at DESC;
END;
$$;

CREATE FUNCTION public.find_account_for_team(_actor_id uuid, _broker_id uuid, _email text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT capital_private.global_team_owner(_actor_id, _broker_id) THEN
    RAISE EXCEPTION 'Equipe indisponível' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(_email) AND u.is_sso_user IS NOT TRUE);
END;
$$;

REVOKE EXECUTE ON FUNCTION capital_private.global_team_owner(uuid, uuid),
  public.get_broker_team_members(uuid, uuid), public.find_account_for_team(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_broker_team_members(uuid, uuid), public.find_account_for_team(uuid, uuid, text)
  TO service_role;

CREATE FUNCTION public.log_commercial_defense_request(_lead_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.can_access_lead_file(auth.uid(), _lead_id) THEN
    RAISE EXCEPTION 'Operação indisponível' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.access_logs (user_id, event_type, metadata)
  VALUES (auth.uid(), 'commercial_defense_requested', jsonb_build_object('lead_id', _lead_id));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.log_commercial_defense_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_commercial_defense_request(uuid) TO authenticated;

ALTER POLICY access_logs_select_own_or_admin ON public.access_logs
  USING (user_id = auth.uid() OR public.admin_can_manage_users());
ALTER POLICY ddr_select ON public.data_deletion_requests
  USING (user_id = auth.uid() OR public.admin_can_manage_users());

-- The storage upload precedes this operation. Existing versions remain current if
-- metadata registration fails. An advisory lock serializes versions of the same document.
CREATE FUNCTION public.register_lead_document_version(
  _lead_id uuid, _doc_name text, _file_path text, _original_filename text,
  _size_bytes bigint, _mime_type text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  next_version integer;
  version_id uuid;
BEGIN
  IF NOT public.can_access_lead_file(auth.uid(), _lead_id) THEN
    RAISE EXCEPTION 'Operação indisponível' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_lead_id::text || ':' || _doc_name, 0));
  SELECT id INTO version_id FROM public.document_versions
    WHERE lead_id = _lead_id AND doc_name = _doc_name AND file_path = _file_path LIMIT 1;
  IF FOUND THEN RETURN version_id; END IF;
  SELECT COALESCE(max(version), 0) + 1 INTO next_version
    FROM public.document_versions WHERE lead_id = _lead_id AND doc_name = _doc_name;
  UPDATE public.document_versions SET is_current = false
    WHERE lead_id = _lead_id AND doc_name = _doc_name AND is_current;
  INSERT INTO public.document_versions (
    lead_id, doc_name, file_path, original_filename, version, size_bytes, mime_type, uploaded_by
  ) VALUES (
    _lead_id, _doc_name, _file_path, _original_filename, next_version, _size_bytes, _mime_type, auth.uid()
  ) RETURNING id INTO version_id;
  RETURN version_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.register_lead_document_version(uuid, text, text, text, bigint, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_lead_document_version(uuid, text, text, text, bigint, text)
  TO authenticated;
DROP POLICY doc_versions_insert ON public.document_versions;
DROP POLICY doc_versions_update ON public.document_versions;
REVOKE INSERT, UPDATE, TRUNCATE ON public.document_versions FROM PUBLIC, anon, authenticated;

-- Leave application-level TRUNCATE unavailable irrespective of default schema grants.
REVOKE TRUNCATE ON public.leads, public.documents, public.commissions, public.proposal_history,
  public.tasks, public.contact_logs, public.notifications, public.notification_preferences
  FROM PUBLIC, anon, authenticated;

-- Members can assign new leads to an authorized team without exposing its broker profile.
CREATE FUNCTION public.list_lead_assignment_brokers()
RETURNS TABLE (id uuid, full_name text, is_owned boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT b.id, b.full_name, COALESCE(b.user_id = auth.uid(), false)
  FROM public.brokers b
  WHERE b.status = 'ativo' AND public.can_access_broker(b.id)
  ORDER BY b.full_name, b.id
$$;
REVOKE EXECUTE ON FUNCTION public.list_lead_assignment_brokers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_lead_assignment_brokers() TO authenticated;

-- Compare enum labels as text for compatibility with stacks without the legacy lost label.
CREATE OR REPLACE FUNCTION public.check_sla_breaches()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_count INTEGER := 0;
  v_lead RECORD;
  v_manager UUID;
  v_days INTEGER;
BEGIN
  FOR v_lead IN
    SELECT l.id, l.client_name, l.status, l.last_stage_change_at,
           s.max_days,
           EXTRACT(EPOCH FROM (now() - COALESCE(l.last_stage_change_at, l.created_at)))/86400 AS days_in_stage
      FROM public.leads l
      JOIN public.stage_sla s ON s.stage = l.status::text
     WHERE l.status::text NOT IN ('pago','perdido')
       AND EXTRACT(EPOCH FROM (now() - COALESCE(l.last_stage_change_at, l.created_at)))/86400 > s.max_days
  LOOP
    v_days := FLOOR(v_lead.days_in_stage)::INTEGER;
    -- Evita duplicar no mesmo dia
    IF EXISTS (
      SELECT 1 FROM public.notifications
       WHERE type = 'sla_breached' AND lead_id = v_lead.id
         AND created_at > now() - interval '20 hours'
    ) THEN CONTINUE; END IF;

    FOR v_manager IN
      SELECT DISTINCT r.user_id FROM public.user_roles r
      JOIN public.profiles p ON p.id = r.user_id AND p.approval_status = 'approved'
      WHERE r.role IN ('admin','gerente')
    LOOP
      PERFORM public.create_notification(
        v_manager, 'sla_breached',
        'SLA estourado',
        v_lead.client_name || ' está há ' || v_days || ' dias em ' || v_lead.status::text || ' (máx ' || v_lead.max_days || ')',
        '/leads/' || v_lead.id::text,
        v_lead.id,
        jsonb_build_object('days_in_stage', v_days, 'max_days', v_lead.max_days, 'stage', v_lead.status)
      );
      v_count := v_count + 1;
    END LOOP;
  END LOOP;
  RETURN v_count;
END;
$$;
