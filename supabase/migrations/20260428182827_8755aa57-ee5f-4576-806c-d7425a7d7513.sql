DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='leads_bank_id_fkey') THEN
    ALTER TABLE public.leads ADD CONSTRAINT leads_bank_id_fkey FOREIGN KEY (bank_id) REFERENCES public.banks(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='leads_product_id_fkey') THEN
    ALTER TABLE public.leads ADD CONSTRAINT leads_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='leads_loss_reason_id_fkey') THEN
    ALTER TABLE public.leads ADD CONSTRAINT leads_loss_reason_id_fkey FOREIGN KEY (loss_reason_id) REFERENCES public.loss_reasons(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='documents_lead_id_fkey') THEN
    ALTER TABLE public.documents ADD CONSTRAINT documents_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='doc_versions_lead_id_fkey') THEN
    ALTER TABLE public.document_versions ADD CONSTRAINT doc_versions_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='contact_logs_lead_id_fkey') THEN
    ALTER TABLE public.contact_logs ADD CONSTRAINT contact_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='tasks_lead_id_fkey') THEN
    ALTER TABLE public.tasks ADD CONSTRAINT tasks_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='proposal_history_lead_id_fkey') THEN
    ALTER TABLE public.proposal_history ADD CONSTRAINT proposal_history_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='commissions_lead_id_fkey') THEN
    ALTER TABLE public.commissions ADD CONSTRAINT commissions_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='commissions_broker_id_fkey') THEN
    ALTER TABLE public.commissions ADD CONSTRAINT commissions_broker_id_fkey FOREIGN KEY (broker_id) REFERENCES public.brokers(id) ON DELETE CASCADE;
  END IF;
END $$;