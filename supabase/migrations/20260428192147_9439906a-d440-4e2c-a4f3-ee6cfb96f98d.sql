-- Tópicos de materiais de apoio
CREATE TABLE IF NOT EXISTS public.support_topics (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  icon text,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);

ALTER TABLE public.support_topics ENABLE ROW LEVEL SECURITY;

CREATE POLICY support_topics_read ON public.support_topics
  FOR SELECT TO authenticated USING (true);

CREATE POLICY support_topics_write ON public.support_topics
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER support_topics_touch
  BEFORE UPDATE ON public.support_topics
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX IF NOT EXISTS support_topics_active_idx ON public.support_topics (active, sort_order);

-- Materiais de apoio (vinculados a um tópico)
CREATE TABLE IF NOT EXISTS public.support_materials (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  topic_id uuid NOT NULL REFERENCES public.support_topics(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  kind text NOT NULL DEFAULT 'file' CHECK (kind IN ('file', 'link', 'text')),
  external_url text,
  file_path text,
  file_name text,
  mime_type text,
  size_bytes bigint,
  body text,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);

ALTER TABLE public.support_materials ENABLE ROW LEVEL SECURITY;

CREATE POLICY support_materials_read ON public.support_materials
  FOR SELECT TO authenticated USING (true);

CREATE POLICY support_materials_write ON public.support_materials
  FOR ALL TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE TRIGGER support_materials_touch
  BEFORE UPDATE ON public.support_materials
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX IF NOT EXISTS support_materials_topic_idx ON public.support_materials (topic_id, sort_order);
CREATE INDEX IF NOT EXISTS support_materials_active_idx ON public.support_materials (active);

-- Bucket privado para arquivos de materiais
INSERT INTO storage.buckets (id, name, public)
  VALUES ('support-materials', 'support-materials', false)
  ON CONFLICT (id) DO NOTHING;

-- Storage policies (somente autenticados leem; apenas admin/gerente escreve)
CREATE POLICY "support_materials_storage_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'support-materials');

CREATE POLICY "support_materials_storage_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'support-materials' AND public.is_admin_or_manager(auth.uid()));

CREATE POLICY "support_materials_storage_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'support-materials' AND public.is_admin_or_manager(auth.uid()))
  WITH CHECK (bucket_id = 'support-materials' AND public.is_admin_or_manager(auth.uid()));

CREATE POLICY "support_materials_storage_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'support-materials' AND public.is_admin_or_manager(auth.uid()));

-- Tópicos iniciais
INSERT INTO public.support_topics (name, slug, description, sort_order) VALUES
  ('Apresentações comerciais', 'apresentacoes', 'Slides e materiais para reuniões com clientes', 1),
  ('Tabela de bancos', 'bancos', 'Condições, taxas e documentos por banco parceiro', 2),
  ('Documentos modelo', 'documentos-modelo', 'Modelos de contratos, autorizações e procurações', 3),
  ('Treinamento', 'treinamento', 'Vídeos, manuais e guias de boas práticas', 4),
  ('Templates de mensagem', 'mensagens', 'Modelos prontos para WhatsApp e e-mail', 5)
  ON CONFLICT (slug) DO NOTHING;