CREATE TABLE public.document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL,
  doc_name text NOT NULL,
  file_path text NOT NULL,
  original_filename text NOT NULL,
  version int NOT NULL DEFAULT 1,
  size_bytes bigint,
  mime_type text,
  is_current boolean NOT NULL DEFAULT true,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_doc_versions_lead ON public.document_versions(lead_id);
CREATE INDEX idx_doc_versions_lead_doc ON public.document_versions(lead_id, doc_name);
CREATE UNIQUE INDEX idx_doc_versions_current_unique
  ON public.document_versions(lead_id, doc_name)
  WHERE is_current = true;

ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "doc_versions_select"
ON public.document_versions FOR SELECT
TO authenticated
USING (public.can_access_lead_file(auth.uid(), lead_id));

CREATE POLICY "doc_versions_insert"
ON public.document_versions FOR INSERT
TO authenticated
WITH CHECK (public.can_access_lead_file(auth.uid(), lead_id));

CREATE POLICY "doc_versions_update"
ON public.document_versions FOR UPDATE
TO authenticated
USING (public.can_access_lead_file(auth.uid(), lead_id))
WITH CHECK (public.can_access_lead_file(auth.uid(), lead_id));

CREATE POLICY "doc_versions_delete"
ON public.document_versions FOR DELETE
TO authenticated
USING (public.can_access_lead_file(auth.uid(), lead_id));