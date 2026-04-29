-- Equipe do corretor: funcionários vinculados a um broker "pai"
CREATE TABLE public.broker_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_id uuid NOT NULL REFERENCES public.brokers(id) ON DELETE CASCADE,
  member_user_id uuid NOT NULL,
  invited_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'active', -- active | removed
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (broker_id, member_user_id)
);

CREATE INDEX idx_broker_members_member ON public.broker_members(member_user_id) WHERE status = 'active';
CREATE INDEX idx_broker_members_broker ON public.broker_members(broker_id) WHERE status = 'active';

ALTER TABLE public.broker_members ENABLE ROW LEVEL SECURITY;

-- Função: retorna os broker_ids "pai" de um usuário (corretores aos quais ele é funcionário)
CREATE OR REPLACE FUNCTION public.get_member_broker_ids(_user_id uuid)
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT broker_id FROM public.broker_members
  WHERE member_user_id = _user_id AND status = 'active';
$$;

-- Função: usuário é dono (broker pai) de um determinado broker_id?
CREATE OR REPLACE FUNCTION public.is_broker_owner(_user_id uuid, _broker_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.brokers WHERE id = _broker_id AND user_id = _user_id
  );
$$;

-- RLS broker_members: corretor "pai" gerencia, membro vê o próprio vínculo, admin/gerente tudo
CREATE POLICY broker_members_select ON public.broker_members
FOR SELECT TO authenticated
USING (
  is_admin_or_manager(auth.uid())
  OR member_user_id = auth.uid()
  OR is_broker_owner(auth.uid(), broker_id)
);

CREATE POLICY broker_members_insert ON public.broker_members
FOR INSERT TO authenticated
WITH CHECK (
  is_admin_or_manager(auth.uid()) OR is_broker_owner(auth.uid(), broker_id)
);

CREATE POLICY broker_members_update ON public.broker_members
FOR UPDATE TO authenticated
USING (
  is_admin_or_manager(auth.uid()) OR is_broker_owner(auth.uid(), broker_id)
)
WITH CHECK (
  is_admin_or_manager(auth.uid()) OR is_broker_owner(auth.uid(), broker_id)
);

CREATE POLICY broker_members_delete ON public.broker_members
FOR DELETE TO authenticated
USING (
  is_admin_or_manager(auth.uid()) OR is_broker_owner(auth.uid(), broker_id)
);

-- Atualizar RLS de leads para que funcionários enxerguem os leads do broker pai
DROP POLICY IF EXISTS leads_select ON public.leads;
DROP POLICY IF EXISTS leads_insert ON public.leads;
DROP POLICY IF EXISTS leads_update ON public.leads;

CREATE POLICY leads_select ON public.leads
FOR SELECT TO authenticated
USING (
  is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
  OR broker_id IN (SELECT public.get_member_broker_ids(auth.uid()))
);

CREATE POLICY leads_insert ON public.leads
FOR INSERT TO authenticated
WITH CHECK (
  is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
  OR broker_id IN (SELECT public.get_member_broker_ids(auth.uid()))
);

CREATE POLICY leads_update ON public.leads
FOR UPDATE TO authenticated
USING (
  is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
  OR broker_id IN (SELECT public.get_member_broker_ids(auth.uid()))
);

-- Atualizar can_access_lead_file para incluir membros da equipe
CREATE OR REPLACE FUNCTION public.can_access_lead_file(_user_id uuid, _lead_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_admin_or_manager(_user_id)
      OR EXISTS (
        SELECT 1 FROM public.leads l
        JOIN public.brokers b ON b.id = l.broker_id
        WHERE l.id = _lead_id AND (
          b.user_id = _user_id
          OR b.id IN (SELECT public.get_member_broker_ids(_user_id))
        )
      );
$$;