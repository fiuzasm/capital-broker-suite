ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS real_estate_financing_ltv_check;

ALTER TABLE public.leads ADD CONSTRAINT real_estate_financing_ltv_check CHECK (
  operation_type <> 'real_estate_financing'
  OR property_value IS NULL
  OR desired_credit IS NULL
  OR desired_credit <= property_value * 0.80
) NOT VALID;

INSERT INTO public.document_requirements
  (doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
SELECT * FROM (VALUES
  ('Documento de identificação do cônjuge', 'RG ou CNH do cônjuge', 'PF', 'casado', NULL, 'real_estate_financing', true, true),
  ('Comprovante de estado civil / pacto antenupcial', 'Certidão e pacto antenupcial, quando aplicável', 'PF', 'casado', NULL, 'real_estate_financing', true, true),
  ('Documento de identificação do companheiro(a)', 'RG ou CNH do companheiro ou companheira', 'PF', 'uniao_estavel', NULL, 'real_estate_financing', true, true),
  ('Comprovante de união estável', 'Declaração ou escritura de união estável', 'PF', 'uniao_estavel', NULL, 'real_estate_financing', true, true)
) AS v(doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
WHERE NOT EXISTS (
  SELECT 1 FROM public.document_requirements d
  WHERE d.doc_name = v.doc_name
    AND d.operation_type = v.operation_type
    AND d.marital_status = v.marital_status
);
