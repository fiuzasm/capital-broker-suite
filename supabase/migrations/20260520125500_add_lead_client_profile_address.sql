ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS client_cep text,
  ADD COLUMN IF NOT EXISTS client_state text,
  ADD COLUMN IF NOT EXISTS client_city text,
  ADD COLUMN IF NOT EXISTS client_street text,
  ADD COLUMN IF NOT EXISTS client_number text,
  ADD COLUMN IF NOT EXISTS client_no_number boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS client_complement text,
  ADD COLUMN IF NOT EXISTS client_neighborhood text;

COMMENT ON COLUMN public.leads.birth_date IS 'Data de nascimento do cliente PF.';

COMMENT ON COLUMN public.leads.client_cep IS 'CEP do endereço do cliente, apenas números.';

COMMENT ON COLUMN public.leads.client_state IS 'UF do endereço do cliente.';

COMMENT ON COLUMN public.leads.client_city IS 'Cidade do endereço do cliente.';

COMMENT ON COLUMN public.leads.client_street IS 'Logradouro do endereço do cliente.';

COMMENT ON COLUMN public.leads.client_number IS 'Número do endereço do cliente.';

COMMENT ON COLUMN public.leads.client_no_number IS 'Indica que o endereço do cliente não possui número.';

COMMENT ON COLUMN public.leads.client_complement IS 'Complemento do endereço do cliente.';

COMMENT ON COLUMN public.leads.client_neighborhood IS 'Bairro do endereço do cliente.';
