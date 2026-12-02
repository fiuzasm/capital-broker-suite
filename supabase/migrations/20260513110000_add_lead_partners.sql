ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS partners jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.leads.partners IS 'Lista de sócios da empresa em leads PJ: nome, CPF, telefone, e-mail e estado civil.';
