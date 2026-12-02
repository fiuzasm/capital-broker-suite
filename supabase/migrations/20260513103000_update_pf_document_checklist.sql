UPDATE public.document_requirements
SET active = false
WHERE doc_name IN (
  'RG/CNH',
  'CPF',
  'Comprovante de Residência',
  'Comprovante de Renda',
  'Certidão de Casamento',
  'Matrícula do Imóvel',
  'IPTU',
  'Certidão Negativa do Imóvel',
  'Contrato de Financiamento Atual',
  'Saldo Devedor Atualizado'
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
  ('Documento de Identidade (CNH ou RG)', 'Se for casado, enviar CNH ou RG do cônjuge também.', 'PF', NULL::text, NULL::text, NULL::text, true, true),
  ('Comprovante de Residência (últimos 60 dias)', 'Conta ou comprovante emitido nos últimos 60 dias.', 'PF', NULL::text, NULL::text, NULL::text, true, true),
  ('IRPF e Recibo 2025', 'Declaração de IRPF com recibo de entrega 2025.', 'PF', NULL::text, NULL::text, NULL::text, true, true),
  ('Comprovante de estado civil', 'Obrigatório quando o cliente for casado.', 'PF', 'casado', NULL::text, NULL::text, true, true),
  ('E-mail e telefone de contato', 'Se for casado, incluir dados de contato do cônjuge também.', 'PF', NULL::text, NULL::text, NULL::text, true, true),
  ('Extrato bancário', 'Extrato para complementar a análise de renda/capacidade.', 'PF', NULL::text, NULL::text, NULL::text, true, true),
  ('Capa do IPTU contendo as metragens', 'Página do IPTU com as metragens do imóvel.', NULL::text, NULL::text, NULL::text, NULL::text, true, true),
  ('Matrícula do Imóvel ou Escritura', 'Se não tiver matrícula, enviar escritura com número de matrícula.', NULL::text, NULL::text, NULL::text, NULL::text, true, true),
  ('Contrato de locação', 'Enviar se o imóvel estiver alugado.', NULL::text, NULL::text, NULL::text, NULL::text, true, true),
  ('Extrato com saldo devedor atualizado', 'Obrigatório se o imóvel estiver alienado/financiado.', NULL::text, NULL::text, 'alienado', NULL::text, true, true),
  ('Fotos do imóvel (fachada e área interna)', 'Fotos da fachada e da área interna do imóvel.', NULL::text, NULL::text, NULL::text, NULL::text, true, true)
) AS v(doc_name, description, client_type, marital_status, property_status, operation_type, required, active)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_requirements dr
  WHERE lower(dr.doc_name) = lower(v.doc_name)
);
