BEGIN;

CREATE OR REPLACE FUNCTION public.protect_profile_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  privileged boolean :=
    auth.role() = 'service_role'
    OR (auth.uid() IS NULL AND current_user NOT IN ('anon', 'authenticated'))
    OR (public.has_role(auth.uid(), 'admin') AND public.is_user_approved(auth.uid()));
BEGIN
  IF COALESCE(privileged, false) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.approval_status <> 'pending' OR NEW.approved_at IS NOT NULL OR NEW.approved_by IS NOT NULL THEN
      RAISE EXCEPTION 'Apenas administradores podem aprovar usuários' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by THEN
    RAISE EXCEPTION 'Apenas administradores podem alterar a aprovação' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_profile_approval
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_approval();

REVOKE ALL ON FUNCTION public.protect_profile_approval() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'brokers', 'broker_members', 'broker_prospects', 'leads', 'documents',
    'document_versions', 'commissions', 'tasks', 'contact_logs', 'proposal_history',
    'banks', 'products', 'message_templates', 'support_topics', 'support_materials',
    'notifications', 'contract_templates', 'contract_template_versions',
    'generated_contracts', 'contract_counters', 'contract_audit_logs'
  ] LOOP
    IF to_regclass('public.' || target) IS NOT NULL THEN
      EXECUTE format(
        'CREATE POLICY approved_account_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_user_approved(auth.uid())) WITH CHECK (public.is_user_approved(auth.uid()))',
        target
      );
    END IF;
  END LOOP;
END;
$$;

CREATE POLICY approved_account_role_writes ON public.user_roles
AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (public.is_user_approved(auth.uid()));

CREATE POLICY approved_account_role_updates ON public.user_roles
AS RESTRICTIVE FOR UPDATE TO authenticated
USING (public.is_user_approved(auth.uid())) WITH CHECK (public.is_user_approved(auth.uid()));

CREATE POLICY approved_account_role_deletes ON public.user_roles
AS RESTRICTIVE FOR DELETE TO authenticated
USING (public.is_user_approved(auth.uid()));

COMMIT;
