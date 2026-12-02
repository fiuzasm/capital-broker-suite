UPDATE public.document_requirements
SET active = false
WHERE doc_name IN (
  'E-mail e telefone de contato',
  'E-mail e telefone de contato PJ'
);
