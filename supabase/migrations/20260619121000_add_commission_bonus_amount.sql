ALTER TABLE public.commissions
ADD COLUMN IF NOT EXISTS bonus_amount numeric(14,2) NOT NULL DEFAULT 0;
