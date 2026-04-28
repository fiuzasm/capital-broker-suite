DROP POLICY IF EXISTS history_insert ON public.proposal_history;

CREATE POLICY history_insert ON public.proposal_history
FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL
  AND (
    public.is_admin_or_manager(auth.uid())
    OR lead_id IN (
      SELECT l.id FROM public.leads l
      JOIN public.brokers b ON b.id = l.broker_id
      WHERE b.user_id = auth.uid()
    )
  )
);