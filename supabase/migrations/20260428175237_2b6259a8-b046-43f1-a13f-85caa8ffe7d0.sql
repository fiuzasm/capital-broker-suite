UPDATE auth.users
SET email_confirmed_at = now()
WHERE email_confirmed_at IS NULL
  AND id IN (SELECT id FROM public.profiles WHERE approval_status = 'approved');