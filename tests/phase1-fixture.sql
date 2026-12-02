\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, email_change, email_change_token_new, recovery_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
SELECT '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
  label || '@example.test', extensions.crypt('Local-only-Phase-1-passphrase!', extensions.gen_salt('bf')),
  now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', 'Fixture: ' || label), now(), now()
FROM (VALUES
  ('11111111-0000-4000-8000-000000000001'::uuid, 'admin'),
  ('11111111-0000-4000-8000-000000000002', 'manager'),
  ('11111111-0000-4000-8000-000000000003', 'owner-a'),
  ('11111111-0000-4000-8000-000000000004', 'owner-b'),
  ('11111111-0000-4000-8000-000000000005', 'member-a'),
  ('11111111-0000-4000-8000-000000000006', 'pending'),
  ('11111111-0000-4000-8000-000000000007', 'rejected'),
  ('11111111-0000-4000-8000-000000000008', 'inactive'),
  ('11111111-0000-4000-8000-000000000009', 'member-b')
) accounts(id, label);

UPDATE public.user_roles SET role = 'admin' WHERE user_id = '11111111-0000-4000-8000-000000000001';
UPDATE public.user_roles SET role = 'gerente' WHERE user_id = '11111111-0000-4000-8000-000000000002';
INSERT INTO public.brokers (id, user_id, full_name, email, status) VALUES
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000003', 'Equipe sintética A', 'owner-a@example.test', 'ativo'),
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000004', 'Equipe sintética B', 'owner-b@example.test', 'ativo'),
  ('22222222-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000008', 'Inativo sintético', 'inactive@example.test', 'inativo');
INSERT INTO public.broker_members (broker_id, member_user_id, invited_by, status) VALUES
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000003', 'active'),
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000004', 'removed'),
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000009', '11111111-0000-4000-8000-000000000004', 'active'),
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000003', 'active');

UPDATE public.profiles
SET approval_status = 'approved', approved_at = now()
WHERE id::text LIKE '11111111-0000-4000-8000-%'
  AND id NOT IN ('11111111-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000007');
UPDATE public.profiles SET approval_status = 'rejected' WHERE id = '11111111-0000-4000-8000-000000000007';

INSERT INTO public.leads (id, broker_id, client_name, operation_type, property_value, desired_credit, origin) VALUES
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003', 'Operação sintética A', 'cgi', 100000, 40000, 'local'),
  ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004', 'Operação sintética B', 'cgi', 150000, 60000, 'local'),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000008', 'Operação sintética inativa', 'cgi', 150000, 60000, 'local');

INSERT INTO public.commissions (broker_id, lead_id, operation_value, percent, amount)
VALUES ('22222222-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000001', 40000, 1.5, 600);

COMMIT;
