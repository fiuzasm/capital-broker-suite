ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS tax_id text;
COMMENT ON COLUMN public.leads.tax_id IS 'CPF (11 dígitos) ou CNPJ (14 dígitos), apenas números.';
CREATE INDEX IF NOT EXISTS leads_tax_id_idx ON public.leads (tax_id);