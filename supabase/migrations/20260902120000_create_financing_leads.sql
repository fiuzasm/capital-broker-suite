CREATE TABLE IF NOT EXISTS public.financing_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  full_name text NOT NULL,
  whatsapp text NOT NULL,
  email text,
  journey_type text NOT NULL CHECK (journey_type IN ('property_selected', 'buying_power')),
  property_selected boolean NOT NULL,
  purchase_timeline text NOT NULL,
  property_purpose text NOT NULL,
  property_type text NOT NULL,
  property_condition text NOT NULL,
  property_value numeric(14, 2) NOT NULL CHECK (property_value > 0),
  down_payment numeric(14, 2) NOT NULL CHECK (down_payment >= 0),
  financing_amount numeric(14, 2) NOT NULL CHECK (financing_amount > 0),
  property_city text NOT NULL,
  property_state text NOT NULL,
  has_fgts text NOT NULL,
  monthly_family_income numeric(14, 2) NOT NULL CHECK (monthly_family_income > 0),
  work_profile text NOT NULL,
  combine_income text NOT NULL,
  previous_simulation text NOT NULL,
  purchase_proposal_in_progress text NOT NULL,
  best_contact_time text NOT NULL,
  consent_accepted boolean NOT NULL DEFAULT false,
  consent_text_version text NOT NULL,
  lead_temperature text NOT NULL CHECK (lead_temperature IN ('hot', 'warm', 'nurture')),
  lead_status text NOT NULL DEFAULT 'new',
  source text NOT NULL DEFAULT 'site',
  landing_page text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  gclid text,
  fbclid text,
  referrer text,
  user_agent text,
  submission_id text NOT NULL UNIQUE,
  idempotency_key text,
  CONSTRAINT financing_leads_down_payment_lte_property CHECK (down_payment <= property_value),
  CONSTRAINT financing_leads_amount_lte_property CHECK (financing_amount <= property_value)
);

CREATE INDEX IF NOT EXISTS idx_financing_leads_created_at
  ON public.financing_leads(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_financing_leads_status_temperature
  ON public.financing_leads(lead_status, lead_temperature);

CREATE INDEX IF NOT EXISTS idx_financing_leads_utm_source
  ON public.financing_leads(utm_source)
  WHERE utm_source IS NOT NULL;

ALTER TABLE public.financing_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role can manage financing leads" ON public.financing_leads;

CREATE POLICY "Service role can manage financing leads"
  ON public.financing_leads
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
