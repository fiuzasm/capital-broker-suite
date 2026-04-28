-- Garante que apenas admin/gerente possam alterar o campo status do lead
CREATE OR REPLACE FUNCTION public.prevent_lead_status_change_by_broker()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF auth.uid() IS NULL OR NOT public.is_admin_or_manager(auth.uid()) THEN
      RAISE EXCEPTION 'Apenas administradores ou gerentes podem alterar o status do lead'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_lead_status_change_by_broker ON public.leads;
CREATE TRIGGER trg_prevent_lead_status_change_by_broker
BEFORE UPDATE OF status ON public.leads
FOR EACH ROW
EXECUTE FUNCTION public.prevent_lead_status_change_by_broker();