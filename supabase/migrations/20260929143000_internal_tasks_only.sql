DROP POLICY IF EXISTS tasks_select ON public.tasks;

DROP POLICY IF EXISTS tasks_insert ON public.tasks;

DROP POLICY IF EXISTS tasks_update ON public.tasks;

DROP POLICY IF EXISTS tasks_delete ON public.tasks;

CREATE POLICY tasks_internal_select ON public.tasks
FOR SELECT TO authenticated
USING (public.is_admin_or_manager(auth.uid()) AND public.is_user_approved(auth.uid()));

CREATE POLICY tasks_internal_insert ON public.tasks
FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin_or_manager(auth.uid())
  AND public.is_user_approved(auth.uid())
  AND created_by = auth.uid()
);

CREATE POLICY tasks_internal_update ON public.tasks
FOR UPDATE TO authenticated
USING (public.is_admin_or_manager(auth.uid()) AND public.is_user_approved(auth.uid()))
WITH CHECK (public.is_admin_or_manager(auth.uid()) AND public.is_user_approved(auth.uid()));

CREATE POLICY tasks_internal_delete ON public.tasks
FOR DELETE TO authenticated
USING (public.is_admin_or_manager(auth.uid()) AND public.is_user_approved(auth.uid()));

CREATE INDEX IF NOT EXISTS idx_tasks_status_due_at ON public.tasks(status, due_at);

CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to_status ON public.tasks(assigned_to, status);
