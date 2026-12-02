ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS property_has_debts boolean,
ADD COLUMN IF NOT EXISTS property_debt_amount numeric;
