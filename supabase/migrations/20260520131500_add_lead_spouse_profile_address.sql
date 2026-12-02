ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS spouse_birth_date date,
  ADD COLUMN IF NOT EXISTS spouse_professional_situation text,
  ADD COLUMN IF NOT EXISTS spouse_monthly_income numeric,
  ADD COLUMN IF NOT EXISTS spouse_income_composes boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS spouse_same_address boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS spouse_cep text,
  ADD COLUMN IF NOT EXISTS spouse_state text,
  ADD COLUMN IF NOT EXISTS spouse_city text,
  ADD COLUMN IF NOT EXISTS spouse_street text,
  ADD COLUMN IF NOT EXISTS spouse_number text,
  ADD COLUMN IF NOT EXISTS spouse_no_number boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS spouse_complement text,
  ADD COLUMN IF NOT EXISTS spouse_neighborhood text;

COMMENT ON COLUMN public.leads.spouse_birth_date IS 'Data de nascimento do conjuge do cliente PF.';

COMMENT ON COLUMN public.leads.spouse_income_composes IS 'Indica se a renda do conjuge compoe a proposta.';

COMMENT ON COLUMN public.leads.spouse_same_address IS 'Indica se o conjuge usa o mesmo endereco do proponente principal.';
