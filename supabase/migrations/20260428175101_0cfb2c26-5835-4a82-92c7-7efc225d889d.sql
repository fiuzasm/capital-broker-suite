-- Trigger: ao aprovar um profile, garantir que existe registro em brokers vinculado ao user_id
CREATE OR REPLACE FUNCTION public.ensure_broker_for_approved_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_existing_broker_id uuid;
BEGIN
  -- Só age quando muda para approved
  IF NEW.approval_status <> 'approved' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.approval_status = 'approved' THEN
    RETURN NEW;
  END IF;

  -- Pega o email do auth.users
  SELECT email INTO v_email FROM auth.users WHERE id = NEW.id;
  IF v_email IS NULL THEN
    RETURN NEW;
  END IF;

  -- Se já existe broker com esse user_id, nada a fazer
  IF EXISTS (SELECT 1 FROM public.brokers WHERE user_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  -- Tenta vincular a um broker existente (sem user_id) com mesmo email
  SELECT id INTO v_existing_broker_id
  FROM public.brokers
  WHERE lower(email) = lower(v_email) AND user_id IS NULL
  LIMIT 1;

  IF v_existing_broker_id IS NOT NULL THEN
    UPDATE public.brokers SET user_id = NEW.id WHERE id = v_existing_broker_id;
  ELSE
    INSERT INTO public.brokers (user_id, full_name, email, status)
    VALUES (NEW.id, COALESCE(NEW.full_name, v_email), v_email, 'ativo');
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_broker_on_approval ON public.profiles;
CREATE TRIGGER trg_ensure_broker_on_approval
AFTER INSERT OR UPDATE OF approval_status ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.ensure_broker_for_approved_user();

-- Backfill: criar broker para usuários já aprovados que ainda não têm
INSERT INTO public.brokers (user_id, full_name, email, status)
SELECT p.id, COALESCE(p.full_name, u.email), u.email, 'ativo'
FROM public.profiles p
JOIN auth.users u ON u.id = p.id
WHERE p.approval_status = 'approved'
  AND NOT EXISTS (SELECT 1 FROM public.brokers b WHERE b.user_id = p.id);