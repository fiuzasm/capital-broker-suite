UPDATE public.document_requirements
SET active = false
WHERE doc_name IN (
  'Contrato Social',
  'Cartão CNPJ',
  'Balanço / DRE',
  'Faturamento últimos 12 meses',
  'Comprovante de faturamento'
);

INSERT INTO public.document_requirements (
  doc_name,
  description,
  client_type,
  marital_status,
  property_status,
  operation_type,
  required,
  active
)
SELECT * FROM (VALUES
  ('Última alteração do Contrato Social Consolidado', 'Contrato social consolidado ou última alteração.', 'PJ', NULL::text, NULL::text, NULL::text, true, true),
  ('Documento de Identidade dos sócios e cônjuges', 'CNH ou RG dos sócios e dos cônjuges, caso sejam casados.', 'PJ', NULL::text, NULL::text, NULL::text, true, true),
  ('Comprovante de Residência dos sócios', 'Comprovante emitido nos últimos 60 dias.', 'PJ', NULL::text, NULL::text, NULL::text, true, true),
  ('IRPF e Recibo 2025 dos sócios', 'Declaração de IRPF com recibo de entrega dos sócios.', 'PJ', NULL::text, NULL::text, NULL::text, true, true),
  ('Comprovante de estado civil dos sócios', 'Comprovante de estado civil dos sócios.', 'PJ', NULL::text, NULL::text, NULL::text, true, true),
  ('E-mail e telefone de contato PJ', 'Se for casado, incluir dados de contato do cônjuge também.', 'PJ', NULL::text, NULL::text, NULL::text, true, true),
  ('Extrato bancário PJ', 'Extrato para complementar a análise financeira da empresa/sócios.', 'PJ', NULL::text, NULL::text, NULL::text, true, true)
) AS v(doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_requirements dr
  WHERE lower(dr.doc_name) = lower(v.doc_name)
);
