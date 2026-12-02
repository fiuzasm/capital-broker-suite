DROP POLICY IF EXISTS commissions_select ON public.commissions;

DROP POLICY IF EXISTS "commissions_select" ON public.commissions;

CREATE POLICY commissions_select ON public.commissions
FOR SELECT TO authenticated
USING (
  public.is_admin_or_manager(auth.uid())
  OR broker_id IN (SELECT id FROM public.brokers WHERE user_id = auth.uid())
  OR broker_id IN (SELECT public.get_member_broker_ids(auth.uid()))
);
