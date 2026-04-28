-- 1) Novos campos em leads (cônjuge, profissional, endereço completo do imóvel)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS spouse_name text,
  ADD COLUMN IF NOT EXISTS spouse_tax_id text,
  ADD COLUMN IF NOT EXISTS spouse_phone text,
  ADD COLUMN IF NOT EXISTS spouse_email text,
  ADD COLUMN IF NOT EXISTS professional_situation text,
  ADD COLUMN IF NOT EXISTS occupation text,
  ADD COLUMN IF NOT EXISTS property_cep text,
  ADD COLUMN IF NOT EXISTS property_street text,
  ADD COLUMN IF NOT EXISTS property_number text,
  ADD COLUMN IF NOT EXISTS property_complement text,
  ADD COLUMN IF NOT EXISTS property_neighborhood text,
  ADD COLUMN IF NOT EXISTS property_city text,
  ADD COLUMN IF NOT EXISTS property_state text;

-- 2) Requisitos de docs do cônjuge (aplicáveis quando marital_status = 'casado')
INSERT INTO public.document_requirements (doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
SELECT * FROM (VALUES
  ('RG/CNH do Cônjuge', 'Documento de identidade do(a) cônjuge', 'PF', 'casado', NULL::text, NULL::text, true, true),
  ('CPF do Cônjuge', 'CPF do(a) cônjuge', 'PF', 'casado', NULL::text, NULL::text, true, true),
  ('Comprovante de Renda do Cônjuge', 'Holerite, IR ou extrato', 'PF', 'casado', NULL::text, NULL::text, true, true),
  ('Certidão de Casamento', 'Atualizada', 'PF', 'casado', NULL::text, NULL::text, true, true)
) AS v(doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
WHERE NOT EXISTS (
  SELECT 1 FROM public.document_requirements dr WHERE dr.doc_name = v.doc_name
);