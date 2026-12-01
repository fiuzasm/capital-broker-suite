-- Private transport and commercial records. Clients use narrow operator RPCs.
CREATE TABLE capital_private.commercial_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  interface_enabled boolean NOT NULL DEFAULT false,
  notifications_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO capital_private.commercial_settings DEFAULT VALUES;

CREATE TABLE capital_private.commercial_operators (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE capital_private.commercial_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  environment text NOT NULL CHECK (environment IN ('local','staging','production')),
  subscriber_kind text NOT NULL CHECK (subscriber_kind IN ('individual','agency')),
  contact_name text,
  organization_name text,
  email text,
  phone text,
  city text,
  state text,
  acquired_at timestamptz NOT NULL,
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN
    ('new','waiting_contact','in_service','qualified','negotiation','converted','no_interest','closed')),
  possible_match boolean NOT NULL DEFAULT false
);
CREATE INDEX commercial_acquired ON capital_private.commercial_leads (acquired_at DESC, id DESC);
CREATE INDEX commercial_email_match ON capital_private.commercial_leads (environment, lower(email)) WHERE email IS NOT NULL;
CREATE INDEX commercial_phone_match ON capital_private.commercial_leads (environment, phone) WHERE phone IS NOT NULL;

CREATE TABLE capital_private.commercial_lead_sources (
  environment text NOT NULL,
  issuer text NOT NULL CHECK (issuer = 'fcc_imob'),
  organization_id uuid NOT NULL,
  activation_id uuid NOT NULL,
  subscription_id uuid NOT NULL,
  responsible_id uuid NOT NULL,
  lead_id uuid UNIQUE REFERENCES capital_private.commercial_leads(id),
  contact_revision integer NOT NULL DEFAULT 0 CHECK (contact_revision >= 0),
  evidence_id uuid,
  notice_version text,
  channels text[] NOT NULL DEFAULT '{}',
  suppressed boolean NOT NULL DEFAULT true,
  PRIMARY KEY (environment, issuer, organization_id),
  UNIQUE (environment, issuer, activation_id)
);

CREATE TABLE capital_private.commercial_inbox (
  environment text NOT NULL,
  issuer text NOT NULL,
  event_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  body_sha256 text NOT NULL CHECK (body_sha256 ~ '^[0-9a-f]{64}$'),
  receipt jsonb NOT NULL,
  PRIMARY KEY (environment, issuer, event_id),
  FOREIGN KEY (environment, issuer, organization_id)
    REFERENCES capital_private.commercial_lead_sources(environment, issuer, organization_id)
);

CREATE TABLE capital_private.commercial_lead_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  environment text NOT NULL,
  issuer text NOT NULL,
  organization_id uuid NOT NULL,
  lead_id uuid REFERENCES capital_private.commercial_leads(id),
  event_id uuid,
  kind text NOT NULL,
  actor_id uuid,
  detail jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX commercial_events_lead ON capital_private.commercial_lead_events (lead_id, id DESC);

CREATE TABLE capital_private.commercial_ingress_rate (
  environment text NOT NULL,
  issuer text NOT NULL,
  window_at timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (environment, issuer)
);

REVOKE ALL ON SCHEMA capital_private FROM PUBLIC, anon, authenticated;
ALTER TABLE capital_private.commercial_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE capital_private.commercial_lead_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE capital_private.commercial_lead_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE capital_private.commercial_inbox ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_operate_commercial_leads()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
  SELECT public.is_admin_or_manager(auth.uid()) AND EXISTS (
    SELECT FROM capital_private.commercial_operators WHERE user_id = auth.uid()
  ) AND EXISTS (SELECT FROM capital_private.commercial_settings WHERE interface_enabled);
$$;

CREATE POLICY commercial_notification_operator ON public.notifications AS RESTRICTIVE
FOR SELECT TO authenticated
USING (type <> 'commercial_lead_received' OR (SELECT public.can_operate_commercial_leads()));

CREATE FUNCTION public.subscriber_allow_request(_environment text, _issuer text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE count_in_window integer;
BEGIN
  INSERT INTO capital_private.commercial_ingress_rate AS r VALUES (_environment, _issuer, date_trunc('minute', now()), 1)
  ON CONFLICT (environment, issuer) DO UPDATE
  SET window_at = excluded.window_at,
      hits = CASE WHEN r.window_at = excluded.window_at THEN least(r.hits + 1, 121) ELSE 1 END
  RETURNING hits INTO count_in_window;
  RETURN count_in_window <= 120;
END;
$$;

CREATE FUNCTION public.subscriber_receive_event(_environment text, _event jsonb, _hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  org uuid := (_event#>>'{source,organization_id}')::uuid;
  activation uuid := (_event->>'activation_id')::uuid;
  subscription uuid := (_event#>>'{source,subscription_id}')::uuid;
  responsible uuid := (_event#>>'{source,responsible_id}')::uuid;
  event_key uuid := (_event->>'event_id')::uuid;
  revision integer := (_event#>>'{sharing,revision}')::integer;
  evidence uuid := (_event#>>'{sharing,evidence_id}')::uuid;
  notice text := _event#>>'{sharing,notice_version}';
  event_type text := _event->>'type';
  is_activation boolean := event_type = 'subscriber.activated.v1';
  permitted text[];
  existing capital_private.commercial_inbox;
  src capital_private.commercial_lead_sources;
  created_lead uuid;
  contact_email text;
  contact_phone text;
  receipt jsonb;
  recipient uuid;
BEGIN
  IF _environment NOT IN ('local','staging','production') OR _event->>'schema_version' <> '1.0'
     OR _event#>>'{source,system}' <> 'fcc_imob'
     OR _event#>>'{sharing,purpose}' <> 'subscriber_commercial_outreach'
     OR event_type NOT IN ('subscriber.activated.v1','subscriber.contact_policy.changed.v1') THEN
    RAISE EXCEPTION 'unsupported_event' USING ERRCODE = '22023';
  END IF;

  SELECT array(SELECT jsonb_array_elements_text(CASE WHEN is_activation
    THEN _event#>'{contact,allowed_channels}' ELSE _event->'allowed_channels' END) AS c ORDER BY c)
    INTO permitted;

  -- Same event across organizations and different events in one organization are serialized.
  PERFORM pg_advisory_xact_lock(hashtextextended(_environment || ':event:' || event_key::text, 0));
  SELECT * INTO existing FROM capital_private.commercial_inbox
    WHERE environment = _environment AND issuer = 'fcc_imob' AND event_id = event_key;
  IF FOUND THEN
    IF existing.body_sha256 <> _hash OR existing.organization_id <> org THEN
      RAISE EXCEPTION 'event_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('created', false, 'receipt', existing.receipt);
  END IF;

  INSERT INTO capital_private.commercial_lead_sources (environment, issuer, organization_id, activation_id, subscription_id, responsible_id)
  VALUES (_environment, 'fcc_imob', org, activation, subscription, responsible)
  ON CONFLICT (environment, issuer, organization_id) DO NOTHING;
  SELECT * INTO src FROM capital_private.commercial_lead_sources
  WHERE environment = _environment AND issuer = 'fcc_imob' AND organization_id = org FOR UPDATE;

  IF src.activation_id <> activation OR src.subscription_id <> subscription OR src.responsible_id <> responsible
     OR (is_activation AND src.lead_id IS NOT NULL)
     OR (revision = src.contact_revision AND (src.evidence_id, src.notice_version, src.channels)
         IS DISTINCT FROM (evidence, notice, permitted)) THEN
    RAISE EXCEPTION 'source_conflict' USING ERRCODE = '23505';
  END IF;

  IF revision > src.contact_revision THEN
    UPDATE capital_private.commercial_lead_sources
    SET contact_revision = revision, evidence_id = evidence, notice_version = notice,
        channels = permitted, suppressed = cardinality(permitted) = 0
    WHERE environment = _environment AND issuer = 'fcc_imob' AND organization_id = org
    RETURNING * INTO src;
  END IF;

  IF is_activation THEN
    contact_email := CASE WHEN 'email' = ANY(src.channels) THEN _event#>>'{contact,email}' END;
    contact_phone := CASE WHEN src.channels && ARRAY['phone','whatsapp'] THEN _event#>>'{contact,phone}' END;
    INSERT INTO capital_private.commercial_leads (
      environment, subscriber_kind, contact_name, organization_name, email, phone, city, state, acquired_at, possible_match
    ) VALUES (
      _environment, _event->>'subscriber_kind',
      CASE WHEN NOT src.suppressed THEN _event#>>'{contact,display_name}' END,
      CASE WHEN NOT src.suppressed THEN _event#>>'{organization,display_name}' END,
      contact_email, contact_phone, _event#>>'{organization,city}', _event#>>'{organization,state}',
      (_event->>'activated_at')::timestamptz,
      EXISTS (SELECT FROM capital_private.commercial_leads l WHERE l.environment = _environment
        AND (lower(l.email) = lower(contact_email) OR l.phone = contact_phone))
    ) RETURNING id INTO created_lead;

    UPDATE capital_private.commercial_lead_sources SET lead_id = created_lead
    WHERE environment = _environment AND issuer = 'fcc_imob' AND organization_id = org
    RETURNING * INTO src;

    IF NOT src.suppressed AND EXISTS (SELECT FROM capital_private.commercial_settings WHERE notifications_enabled AND interface_enabled) THEN
      FOR recipient IN SELECT o.user_id FROM capital_private.commercial_operators o
        JOIN public.profiles p ON p.id = o.user_id AND p.approval_status = 'approved'
        WHERE EXISTS (SELECT FROM public.user_roles r WHERE r.user_id = o.user_id AND r.role IN ('admin','gerente'))
      LOOP
        PERFORM public.create_notification(recipient, 'commercial_lead_received',
          'Novo lead comercial originado pela FCC Imob', NULL, '/commercial-leads', NULL, '{}'::jsonb);
      END LOOP;
    END IF;
  END IF;

  receipt := jsonb_build_object(
    'schema_version', '1.0', 'event_id', event_key, 'activation_id', activation,
    'commercial_lead_id', src.lead_id,
    'received_at', to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'contact_policy_revision', src.contact_revision,
    'state', CASE WHEN src.suppressed THEN 'suppressed'
                  WHEN src.lead_id IS NULL THEN 'awaiting_activation' ELSE 'accepted' END
  );
  INSERT INTO capital_private.commercial_inbox VALUES (_environment, 'fcc_imob', event_key, org, _hash, receipt);
  INSERT INTO capital_private.commercial_lead_events (environment, issuer, organization_id, lead_id, event_id, kind, detail)
  VALUES (_environment, 'fcc_imob', org, src.lead_id, event_key, event_type,
    jsonb_build_object('event_revision', revision, 'effective_revision', src.contact_revision));
  RETURN jsonb_build_object('created', true, 'receipt', receipt);
END;
$$;

CREATE FUNCTION public.subscriber_find_receipt(_environment text, _organization_id uuid, _event_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
  SELECT jsonb_build_object('receipt', i.receipt, 'current_revision', s.contact_revision, 'suppressed', s.suppressed)
  FROM capital_private.commercial_inbox i
  JOIN capital_private.commercial_lead_sources s USING (environment, issuer, organization_id)
  WHERE i.environment = _environment AND i.issuer = 'fcc_imob'
    AND i.organization_id = _organization_id AND i.event_id = _event_id;
$$;

REVOKE EXECUTE ON FUNCTION public.subscriber_allow_request(text,text), public.subscriber_receive_event(text,jsonb,text),
  public.subscriber_find_receipt(text,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscriber_allow_request(text,text), public.subscriber_receive_event(text,jsonb,text),
  public.subscriber_find_receipt(text,uuid,uuid) TO service_role;

CREATE FUNCTION public.list_commercial_leads(_query text DEFAULT '', _origin text DEFAULT '',
  _kind text DEFAULT '', _status text DEFAULT '', _before timestamptz DEFAULT NULL, _before_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
  IF NOT public.can_operate_commercial_leads() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(entries) ORDER BY acquired_at DESC, id DESC) FROM (
      SELECT l.id, l.subscriber_kind, l.contact_name, l.organization_name, l.acquired_at, l.status,
        l.possible_match, s.issuer AS origin, p.full_name AS assignee,
        l.assigned_to = auth.uid() AS assigned_to_me,
        s.suppressed OR cardinality(c.channels) = 0 AS suppressed, c.channels
      FROM capital_private.commercial_leads l
      JOIN capital_private.commercial_lead_sources s ON s.lead_id = l.id
      LEFT JOIN public.profiles p ON p.id = l.assigned_to
      CROSS JOIN LATERAL (SELECT array(SELECT ch FROM unnest(s.channels) ch
        WHERE (ch = 'email' AND l.email IS NOT NULL) OR (ch IN ('phone','whatsapp') AND l.phone IS NOT NULL)
      ) AS channels) c
      WHERE (l.assigned_to IS NULL OR l.assigned_to = auth.uid() OR public.has_role(auth.uid(),'admin'))
        AND (_query = '' OR strpos(lower(concat_ws(' ', l.contact_name, l.organization_name)), lower(left(_query,160))) > 0)
        AND (_origin = '' OR s.issuer = _origin)
        AND (_kind = '' OR l.subscriber_kind = _kind) AND (_status = '' OR l.status = _status)
        AND (_before IS NULL OR (l.acquired_at,l.id) < (_before,_before_id))
      ORDER BY l.acquired_at DESC, l.id DESC LIMIT 50
    ) entries
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.commercial_lead_detail(_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
  IF NOT public.can_operate_commercial_leads() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN (
    SELECT jsonb_build_object(
      'city', l.city, 'state', l.state,
      'email', CASE WHEN NOT s.suppressed AND 'email' = ANY(s.channels) THEN l.email END,
      'phone', CASE WHEN NOT s.suppressed AND s.channels && ARRAY['phone','whatsapp'] THEN l.phone END,
      'contact_revision', s.contact_revision,
      'history', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.occurred_at DESC) FROM (
        SELECT kind, occurred_at FROM capital_private.commercial_lead_events
        WHERE environment = s.environment AND issuer = s.issuer AND organization_id = s.organization_id
        ORDER BY id DESC LIMIT 50
      ) e), '[]'::jsonb))
    FROM capital_private.commercial_leads l JOIN capital_private.commercial_lead_sources s ON s.lead_id = l.id
    WHERE l.id = _id AND (l.assigned_to IS NULL OR l.assigned_to = auth.uid() OR public.has_role(auth.uid(),'admin'))
  );
END;
$$;

CREATE FUNCTION public.update_commercial_lead(_id uuid, _status text, _claim boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE src capital_private.commercial_lead_sources; lead_row capital_private.commercial_leads;
BEGIN
  IF NOT public.can_operate_commercial_leads() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO src FROM capital_private.commercial_lead_sources WHERE lead_id = _id FOR UPDATE;
  SELECT * INTO lead_row FROM capital_private.commercial_leads WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR (lead_row.assigned_to IS NOT NULL AND lead_row.assigned_to <> auth.uid()
      AND NOT public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF (src.suppressed OR NOT (
       ('email' = ANY(src.channels) AND lead_row.email IS NOT NULL)
       OR (src.channels && ARRAY['phone','whatsapp'] AND lead_row.phone IS NOT NULL)
     )) AND _status NOT IN ('new','no_interest','closed') THEN
    RAISE EXCEPTION 'contact_suppressed' USING ERRCODE = '22023';
  END IF;
  UPDATE capital_private.commercial_leads SET status = _status,
    assigned_to = CASE WHEN _claim THEN auth.uid() ELSE assigned_to END WHERE id = _id;
  INSERT INTO capital_private.commercial_lead_events (environment, issuer, organization_id, lead_id, kind, actor_id, detail)
  VALUES (src.environment, src.issuer, src.organization_id, _id, 'commercial_status_updated', auth.uid(),
    jsonb_build_object('from',lead_row.status,'to',_status,'claimed',_claim));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.can_operate_commercial_leads(),
  public.list_commercial_leads(text,text,text,text,timestamptz,uuid), public.commercial_lead_detail(uuid),
  public.update_commercial_lead(uuid,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_operate_commercial_leads(),
  public.list_commercial_leads(text,text,text,text,timestamptz,uuid), public.commercial_lead_detail(uuid),
  public.update_commercial_lead(uuid,text,boolean) TO authenticated;
