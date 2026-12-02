ALTER TABLE public.commissions
ADD COLUMN IF NOT EXISTS contract_number text,
ADD COLUMN IF NOT EXISTS gross_amount numeric(14,2),
ADD COLUMN IF NOT EXISTS variable_deductions numeric(14,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS tax_rate numeric(5,2) NOT NULL DEFAULT 16.33,
ADD COLUMN IF NOT EXISTS tax_amount numeric(14,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS net_base_amount numeric(14,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS notes text;
