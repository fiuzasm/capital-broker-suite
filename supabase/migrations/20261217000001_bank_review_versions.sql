BEGIN;
CREATE TABLE public.bank_review_versions (
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  product text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  actor uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  edits jsonb NOT NULL,
  documents jsonb NOT NULL,
  PRIMARY KEY (lead_id, product, revision)
);
ALTER TABLE public.bank_review_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bank_review_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.bank_review_versions TO service_role;
COMMIT;
