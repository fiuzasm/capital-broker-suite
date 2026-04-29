-- Tabela de notificações in-app
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  type TEXT NOT NULL, -- 'lead_stage_changed' | 'document_reviewed' | 'task_assigned' | 'sla_breached'
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  lead_id UUID,
  metadata JSONB DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_created ON public.notifications(user_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id) WHERE read_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY notifications_delete_own ON public.notifications
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Inserts vêm de triggers SECURITY DEFINER; nenhuma policy de INSERT pública

-- Preferências por usuário
CREATE TABLE public.notification_preferences (
  user_id UUID PRIMARY KEY,
  lead_stage_changed BOOLEAN NOT NULL DEFAULT true,
  document_reviewed BOOLEAN NOT NULL DEFAULT true,
  task_assigned BOOLEAN NOT NULL DEFAULT true,
  sla_breached BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY notif_prefs_select_own ON public.notification_preferences
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY notif_prefs_upsert_own ON public.notification_preferences
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY notif_prefs_update_own ON public.notification_preferences
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Helper: pegar usuários que devem receber notificação de um lead (corretor + membros)
CREATE OR REPLACE FUNCTION public.get_lead_recipients(_lead_id UUID)
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT b.user_id
    FROM public.leads l
    JOIN public.brokers b ON b.id = l.broker_id
   WHERE l.id = _lead_id AND b.user_id IS NOT NULL
  UNION
  SELECT bm.member_user_id
    FROM public.leads l
    JOIN public.broker_members bm ON bm.broker_id = l.broker_id
   WHERE l.id = _lead_id AND bm.status = 'active';
$$;

-- Helper: criar notificação respeitando preferências
CREATE OR REPLACE FUNCTION public.create_notification(
  _user_id UUID, _type TEXT, _title TEXT, _body TEXT, _link TEXT, _lead_id UUID, _metadata JSONB
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_pref BOOLEAN;
BEGIN
  -- Verifica preferência (default true se não houver linha)
  SELECT CASE _type
    WHEN 'lead_stage_changed' THEN COALESCE(lead_stage_changed, true)
    WHEN 'document_reviewed' THEN COALESCE(document_reviewed, true)
    WHEN 'task_assigned' THEN COALESCE(task_assigned, true)
    WHEN 'sla_breached' THEN COALESCE(sla_breached, true)
    ELSE true
  END INTO v_pref
  FROM public.notification_preferences WHERE user_id = _user_id;

  IF v_pref IS NULL THEN v_pref := true; END IF;
  IF NOT v_pref THEN RETURN; END IF;

  INSERT INTO public.notifications (user_id, type, title, body, link, lead_id, metadata)
  VALUES (_user_id, _type, _title, _body, _link, _lead_id, COALESCE(_metadata, '{}'::jsonb));
END;
$$;

-- Trigger: mudança de status do lead
CREATE OR REPLACE FUNCTION public.notify_lead_stage_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE r UUID;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    FOR r IN SELECT public.get_lead_recipients(NEW.id) LOOP
      IF r = auth.uid() THEN CONTINUE; END IF; -- não notifica quem fez a ação
      PERFORM public.create_notification(
        r, 'lead_stage_changed',
        'Etapa do lead alterada',
        NEW.client_name || ': ' || OLD.status::text || ' → ' || NEW.status::text,
        '/leads/' || NEW.id::text,
        NEW.id,
        jsonb_build_object('from', OLD.status, 'to', NEW.status)
      );
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_lead_stage_change
  AFTER UPDATE OF status ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.notify_lead_stage_change();

-- Trigger: documento aprovado/reprovado
CREATE OR REPLACE FUNCTION public.notify_document_reviewed()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE r UUID; v_client TEXT;
BEGIN
  IF NEW.doc_status IS DISTINCT FROM OLD.doc_status
     AND NEW.doc_status IN ('aprovado','reprovado') THEN
    SELECT client_name INTO v_client FROM public.leads WHERE id = NEW.lead_id;
    FOR r IN SELECT public.get_lead_recipients(NEW.lead_id) LOOP
      IF r = auth.uid() THEN CONTINUE; END IF;
      PERFORM public.create_notification(
        r, 'document_reviewed',
        'Documento ' || NEW.doc_status::text,
        COALESCE(v_client, 'Lead') || ' — ' || NEW.doc_name,
        '/leads/' || NEW.lead_id::text,
        NEW.lead_id,
        jsonb_build_object('doc_name', NEW.doc_name, 'status', NEW.doc_status)
      );
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_document_reviewed
  AFTER UPDATE OF doc_status ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.notify_document_reviewed();

-- Trigger: tarefa atribuída
CREATE OR REPLACE FUNCTION public.notify_task_assigned()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_target UUID; v_link TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_target := NEW.assigned_to;
  ELSIF TG_OP = 'UPDATE' AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    v_target := NEW.assigned_to;
  ELSE
    RETURN NEW;
  END IF;

  IF v_target IS NULL OR v_target = auth.uid() THEN RETURN NEW; END IF;

  v_link := CASE WHEN NEW.lead_id IS NOT NULL
                 THEN '/leads/' || NEW.lead_id::text
                 ELSE '/tasks' END;

  PERFORM public.create_notification(
    v_target, 'task_assigned',
    'Nova tarefa atribuída',
    NEW.title,
    v_link,
    NEW.lead_id,
    jsonb_build_object('task_id', NEW.id, 'priority', NEW.priority, 'due_at', NEW.due_at)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_task_assigned_ins
  AFTER INSERT ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_assigned();

CREATE TRIGGER trg_notify_task_assigned_upd
  AFTER UPDATE OF assigned_to ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_assigned();

-- Função: checagem diária de SLA estourado → avisa todos os admins/gerentes
CREATE OR REPLACE FUNCTION public.check_sla_breaches()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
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
     WHERE l.status NOT IN ('pago','perdido')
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
      SELECT user_id FROM public.user_roles WHERE role IN ('admin','gerente')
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

-- Cron diário (08:00 UTC ≈ 05:00 BRT)
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule(
  'daily-sla-check',
  '0 8 * * *',
  $$ SELECT public.check_sla_breaches(); $$
);

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
