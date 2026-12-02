ALTER TABLE public.financing_leads
  ADD COLUMN IF NOT EXISTS simulation_id text,
  ADD COLUMN IF NOT EXISTS term_months integer,
  ADD COLUMN IF NOT EXISTS term_years numeric(5, 2),
  ADD COLUMN IF NOT EXISTS amortization_system text,
  ADD COLUMN IF NOT EXISTS annual_reference_rate numeric(8, 4),
  ADD COLUMN IF NOT EXISTS monthly_reference_rate numeric(10, 8),
  ADD COLUMN IF NOT EXISTS estimated_payment numeric(14, 2),
  ADD COLUMN IF NOT EXISTS estimated_first_payment numeric(14, 2),
  ADD COLUMN IF NOT EXISTS estimated_last_payment numeric(14, 2),
  ADD COLUMN IF NOT EXISTS suggested_monthly_income numeric(14, 2),
  ADD COLUMN IF NOT EXISTS customer_monthly_income numeric(14, 2),
  ADD COLUMN IF NOT EXISTS estimated_income_commitment numeric(8, 4),
  ADD COLUMN IF NOT EXISTS simulation_settings_updated_at text,
  ADD COLUMN IF NOT EXISTS simulation_disclaimer_version text,
  ADD COLUMN IF NOT EXISTS simulated_at timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_simulation boolean,
  ADD COLUMN IF NOT EXISTS form_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS lead_submitted_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_financing_leads_simulation_id
  ON public.financing_leads(simulation_id)
  WHERE simulation_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'financing_leads_amortization_system_check'
  ) THEN
    ALTER TABLE public.financing_leads
      ADD CONSTRAINT financing_leads_amortization_system_check
      CHECK (amortization_system IS NULL OR amortization_system IN ('sac', 'price'));
  END IF;
END $$;
