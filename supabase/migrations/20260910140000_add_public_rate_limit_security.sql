CREATE TABLE IF NOT EXISTS public.public_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route text NOT NULL,
  key_hash text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (route, key_hash)
);

CREATE INDEX IF NOT EXISTS idx_public_rate_limits_window
  ON public.public_rate_limits (route, window_started_at);

ALTER TABLE public.public_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_rate_limits_admin_read ON public.public_rate_limits;

CREATE POLICY public_rate_limits_admin_read
  ON public.public_rate_limits FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.public_form_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route text NOT NULL,
  accepted boolean NOT NULL,
  reason text NOT NULL,
  key_hash text,
  contact_hash text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_form_attempts_route_created
  ON public.public_form_attempts (route, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_public_form_attempts_contact
  ON public.public_form_attempts (contact_hash, created_at DESC);

ALTER TABLE public.public_form_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_form_attempts_admin_read ON public.public_form_attempts;

CREATE POLICY public_form_attempts_admin_read
  ON public.public_form_attempts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.consume_public_rate_limit(
  _route text,
  _key_hash text,
  _limit integer DEFAULT 5,
  _window_seconds integer DEFAULT 3600
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_window_started timestamptz;
  v_count integer;
  v_retry_after integer := 0;
BEGIN
  IF _route IS NULL OR btrim(_route) = '' OR _key_hash IS NULL OR btrim(_key_hash) = '' THEN
    RETURN jsonb_build_object('allowed', false, 'remaining', 0, 'retryAfterSeconds', _window_seconds);
  END IF;

  INSERT INTO public.public_rate_limits (route, key_hash, count, window_started_at, updated_at)
  VALUES (_route, _key_hash, 1, v_now, v_now)
  ON CONFLICT (route, key_hash) DO UPDATE
    SET count = CASE
          WHEN public.public_rate_limits.window_started_at + make_interval(secs => _window_seconds) <= v_now
          THEN 1
          ELSE public.public_rate_limits.count + 1
        END,
        window_started_at = CASE
          WHEN public.public_rate_limits.window_started_at + make_interval(secs => _window_seconds) <= v_now
          THEN v_now
          ELSE public.public_rate_limits.window_started_at
        END,
        updated_at = v_now
  RETURNING count, window_started_at INTO v_count, v_window_started;

  IF v_count > _limit THEN
    v_retry_after := GREATEST(
      CEIL(EXTRACT(EPOCH FROM (v_window_started + make_interval(secs => _window_seconds) - v_now)))::integer,
      1
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_count <= _limit,
    'remaining', GREATEST(_limit - v_count, 0),
    'retryAfterSeconds', v_retry_after
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_public_form_attempt(
  _route text,
  _accepted boolean,
  _reason text,
  _key_hash text DEFAULT NULL,
  _contact_hash text DEFAULT NULL,
  _metadata jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.public_form_attempts (
    route,
    accepted,
    reason,
    key_hash,
    contact_hash,
    metadata
  ) VALUES (
    COALESCE(NULLIF(btrim(_route), ''), 'unknown'),
    COALESCE(_accepted, false),
    COALESCE(NULLIF(btrim(_reason), ''), 'unknown'),
    NULLIF(btrim(_key_hash), ''),
    NULLIF(btrim(_contact_hash), ''),
    COALESCE(_metadata, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON public.public_rate_limits FROM anon, authenticated;

REVOKE ALL ON public.public_form_attempts FROM anon, authenticated;

GRANT EXECUTE ON FUNCTION public.consume_public_rate_limit(text, text, integer, integer) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_public_form_attempt(text, boolean, text, text, text, jsonb) TO anon, authenticated;
