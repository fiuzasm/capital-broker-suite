ALTER TABLE public.document_requirements
 ADD COLUMN IF NOT EXISTS document_type text,
 ADD COLUMN IF NOT EXISTS category text,
 ADD COLUMN IF NOT EXISTS condition text,
 ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0;

UPDATE public.document_requirements SET operation_type = 'cgi' WHERE operation_type IS NULL;

ALTER TABLE public.document_requirements ALTER COLUMN operation_type SET NOT NULL;

UPDATE public.document_requirements SET active = false WHERE operation_type = 'real_estate_financing' AND client_type = 'PF';

INSERT INTO public.document_requirements (doc_name,document_type,category,condition,description,display_order,operation_type,client_type,required,active) VALUES
('Documento de identificação','IDENTITY_DOCUMENT','Cliente','always','RG ou CNH.',0,'real_estate_financing','PF',true,true),
('Comprovante de residência','RESIDENCE_PROOF','Cliente','always','Emitido nos últimos 60 dias.',1,'real_estate_financing','PF',true,true),
('Comprovante de estado civil','MARITAL_STATUS','Cliente','always','Certidão de nascimento, casamento ou documento equivalente.',2,'real_estate_financing','PF',true,true),
('IRPF 2026 + Recibo','IRPF_BUNDLE','Cliente','always','Declaração e recibo do exercício 2026; arquivos separados são aceitos.',3,'real_estate_financing','PF',true,true),
('Comprovação de renda','INCOME_PROOF','Cliente','income','3 últimos holerites; aposentados: extrato do benefício ou comprovante de recebimento.',4,'real_estate_financing','PF',true,true),
('Extratos bancários dos últimos 90 dias','BANK_STATEMENTS','Cliente','bank_income','Autônomo, profissional liberal ou empresário.',5,'real_estate_financing','PF',true,true),
('Documento de identificação do cônjuge','IDENTITY_DOCUMENT','Cônjuge','married','RG ou CNH.',6,'real_estate_financing','PF',true,true),
('Comprovante de estado civil do cônjuge','MARITAL_STATUS','Cônjuge','married','Certidão ou documento equivalente.',7,'real_estate_financing','PF',true,true),
('Comprovação de renda do cônjuge','INCOME_PROOF','Cônjuge','spouse_income','Comprovantes de renda do participante.',8,'real_estate_financing','PF',true,true),
('IRPF 2026 + Recibo do cônjuge','IRPF_BUNDLE','Cônjuge','spouse_income','Declaração e recibo do exercício 2026.',9,'real_estate_financing','PF',true,true),
('Matrícula atualizada do imóvel','PROPERTY_REGISTRATION','Imóvel','always','Certidão/matrícula atualizada do imóvel objeto do financiamento.',10,'real_estate_financing','PF',true,true),
('IPTU / dados cadastrais do imóvel','PROPERTY_TAX','Imóvel','always','IPTU, espelho municipal ou documento equivalente.',11,'real_estate_financing','PF',true,true),
('Contrato ou proposta de compra e venda','PURCHASE_AGREEMENT','Imóvel','purchase','Quando o imóvel estiver definido ou a negociação formalizada.',12,'real_estate_financing','PF',true,true);

ALTER TABLE public.document_versions
 ADD COLUMN IF NOT EXISTS document_type text,
 ADD COLUMN IF NOT EXISTS reference_year integer,
 ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'submitted' CHECK (review_status IN ('submitted','approved','rejected')),
 ADD COLUMN IF NOT EXISTS review_reason text,
 ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id),
 ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.lead_document_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 lead_id uuid NOT NULL REFERENCES public.leads(id),
 doc_name text NOT NULL,
 description text NOT NULL DEFAULT '',
 reason text NOT NULL CHECK (length(trim(reason)) > 0),
 due_at date,
 created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 active boolean NOT NULL DEFAULT true
);

ALTER TABLE public.lead_document_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY requests_read ON public.lead_document_requests FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id));

CREATE POLICY requests_write ON public.lead_document_requests FOR ALL TO authenticated
 USING (public.is_admin_or_manager(auth.uid()) AND public.is_user_approved(auth.uid()))
 WITH CHECK (public.is_admin_or_manager(auth.uid()) AND public.is_user_approved(auth.uid()));

CREATE TABLE IF NOT EXISTS public.document_review_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), document_id uuid NOT NULL REFERENCES public.document_versions(id),
 review_status text NOT NULL, reason text, reviewed_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.document_review_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY reviews_read ON public.document_review_history FOR SELECT TO authenticated USING (
 EXISTS (SELECT 1 FROM public.document_versions d WHERE d.id = document_id));

CREATE OR REPLACE FUNCTION public.review_lead_document(doc_id uuid, new_status text, reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT public.is_admin_or_manager(auth.uid()) OR NOT public.is_user_approved(auth.uid()) THEN RAISE EXCEPTION 'Acesso negado'; END IF;
 IF new_status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Status inválido'; END IF;
 IF new_status = 'rejected' AND coalesce(length(trim(reason)),0) = 0 THEN RAISE EXCEPTION 'Informe o motivo'; END IF;
 UPDATE public.document_versions SET review_status = new_status, review_reason = reason, reviewed_by = auth.uid(), reviewed_at = now() WHERE id = doc_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;
 INSERT INTO public.document_review_history(document_id,review_status,reason) VALUES(doc_id,new_status,reason);
END $$;

REVOKE ALL ON FUNCTION public.review_lead_document(uuid,text,text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.review_lead_document(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.protect_document_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_user IN ('authenticated','anon') AND (
  (TG_OP = 'INSERT' AND NEW.review_status <> 'submitted') OR
  (TG_OP = 'UPDATE' AND (NEW.review_status IS DISTINCT FROM OLD.review_status OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR NEW.review_reason IS DISTINCT FROM OLD.review_reason OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at))
 ) THEN RAISE EXCEPTION 'Use a revisão auditada'; END IF;
 RETURN NEW;
END $$;

CREATE TRIGGER protect_document_review BEFORE INSERT OR UPDATE ON public.document_versions FOR EACH ROW EXECUTE FUNCTION public.protect_document_review();

CREATE OR REPLACE FUNCTION public.classify_document_name(label text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE n text := lower(translate(label, 'áàâãéêíóôõúç', 'aaaaeeiooouc'));
BEGIN
 IF n ~ 'irpf|imposto de renda' THEN
  IF n ~ 'recibo' THEN
   IF n ~ 'completo|declaracao|\+| e recibo' THEN RETURN 'IRPF_BUNDLE'; END IF;
   RETURN 'IRPF_RECEIPT';
  END IF;
  RETURN 'IRPF';
 ELSIF n ~ 'identidade|identificacao|\mrg\M|\mcnh\M|motorista' THEN RETURN 'IDENTITY_DOCUMENT';
 ELSIF n ~ 'residencia|residencial' THEN RETURN 'RESIDENCE_PROOF';
 ELSIF n ~ 'estado civil|casamento|nascimento|uniao estavel|pacto antenupcial' THEN RETURN 'MARITAL_STATUS';
 ELSIF n ~ 'matricula' THEN RETURN 'PROPERTY_REGISTRATION';
 ELSIF n ~ 'iptu|cadastrais.*imovel' THEN RETURN 'PROPERTY_TAX';
 ELSIF n ~ 'compra e venda' THEN RETURN 'PURCHASE_AGREEMENT';
 ELSIF n ~ 'extrato.*banc|extratos.*90' THEN RETURN 'BANK_STATEMENTS';
 ELSIF n ~ 'holerite|renda|beneficio|recebimento' THEN RETURN 'INCOME_PROOF';
 ELSIF n ~ 'crlv' THEN RETURN 'VEHICLE_REGISTRATION';
 END IF;
 RETURN 'OTHER:' || n;
END $$;

UPDATE public.document_requirements SET document_type = public.classify_document_name(doc_name) WHERE document_type IS NULL;

UPDATE public.document_requirements SET category = CASE
 WHEN lower(doc_name) ~ 'cônjuge|conjuge|companheir' THEN 'Cônjuge'
 WHEN document_type IN ('PROPERTY_REGISTRATION','PROPERTY_TAX','PURCHASE_AGREEMENT') OR lower(doc_name) ~ 'imóvel|imovel|locação|locacao' THEN 'Imóvel'
 WHEN document_type = 'VEHICLE_REGISTRATION' OR lower(doc_name) ~ 'veículo|veiculo' THEN 'Veículo'
 WHEN lower(doc_name) ~ 'sócio|socio|empresa|social|faturamento|cnpj' THEN 'Empresa'
 ELSE 'Cliente' END WHERE category IS NULL;

CREATE OR REPLACE FUNCTION public.classify_uploaded_document() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 NEW.document_type := public.classify_document_name(NEW.doc_name);
 NEW.reference_year := substring(NEW.doc_name FROM '20[0-9]{2}')::integer;
 RETURN NEW;
END $$;

CREATE TRIGGER classify_uploaded_document BEFORE INSERT OR UPDATE OF doc_name ON public.document_versions FOR EACH ROW EXECUTE FUNCTION public.classify_uploaded_document();

ALTER TABLE public.document_versions ADD COLUMN IF NOT EXISTS archived_at timestamptz;
