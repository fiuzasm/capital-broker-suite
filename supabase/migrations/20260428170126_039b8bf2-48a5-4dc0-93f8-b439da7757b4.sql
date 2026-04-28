-- Bucket privado para documentos de leads
INSERT INTO storage.buckets (id, name, public)
VALUES ('lead-documents', 'lead-documents', false)
ON CONFLICT (id) DO NOTHING;

-- Helper: verifica se usuário pode acessar arquivos de um lead
-- Estrutura de path: {lead_id}/{filename}
CREATE OR REPLACE FUNCTION public.can_access_lead_file(_user_id uuid, _lead_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_admin_or_manager(_user_id)
      OR EXISTS (
        SELECT 1 FROM public.leads l
        JOIN public.brokers b ON b.id = l.broker_id
        WHERE l.id = _lead_id AND b.user_id = _user_id
      );
$$;

-- SELECT: ver/baixar arquivos do bucket
CREATE POLICY "lead_docs_select"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'lead-documents'
  AND public.can_access_lead_file(auth.uid(), ((storage.foldername(name))[1])::uuid)
);

-- INSERT: upload
CREATE POLICY "lead_docs_insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'lead-documents'
  AND public.can_access_lead_file(auth.uid(), ((storage.foldername(name))[1])::uuid)
);

-- UPDATE
CREATE POLICY "lead_docs_update"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'lead-documents'
  AND public.can_access_lead_file(auth.uid(), ((storage.foldername(name))[1])::uuid)
);

-- DELETE
CREATE POLICY "lead_docs_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'lead-documents'
  AND public.can_access_lead_file(auth.uid(), ((storage.foldername(name))[1])::uuid)
);