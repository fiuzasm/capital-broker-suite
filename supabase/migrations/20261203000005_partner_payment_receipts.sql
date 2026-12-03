-- A receipt is a private attachment to an independently verified, existing payment.
create table capital_private.partner_payment_receipts (
  entry_id bigint primary key references capital_private.partner_commission_entries(id),
  content bytea not null check(octet_length(content) between 8 and 524288),
  sha256 text not null unique check(sha256=encode(sha256(content),'hex')),
  attached_by uuid not null references auth.users(id),
  attached_at timestamptz not null default clock_timestamp()
);
alter table capital_private.partner_payment_receipts enable row level security;
revoke all on capital_private.partner_payment_receipts from public,anon,authenticated,service_role;

create function public.partner_payment_receipt_attach(p_commission uuid,p_file text) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid := capital_private.partner_actor(true,true);
  v_entry bigint;
  v_content bytea;
begin
  if not capital_private.partner_enabled('commissions') then raise insufficient_privilege; end if;
  if length(p_file) not between 16 and 1048576 or p_file !~ '^[a-f0-9]+$'
     or mod(length(p_file),2)<>0 then raise invalid_parameter_value; end if;
  v_content := decode(p_file,'hex');
  if substring(v_content for 5)<>decode('255044462d','hex') then raise invalid_parameter_value; end if;
  select id into strict v_entry from capital_private.partner_commission_entries
    where commission_id=p_commission and action='payment' for update;
  insert into capital_private.partner_payment_receipts(entry_id,content,sha256,attached_by)
    values(v_entry,v_content,encode(sha256(v_content),'hex'),v_actor)
    on conflict(entry_id) do nothing;
  if found then return true; end if;
  if exists(select 1 from capital_private.partner_payment_receipts where entry_id=v_entry and content=v_content)
    then return false; end if;
  raise exception 'receipt_conflict' using errcode='PT409';
end $$;
revoke all on function public.partner_payment_receipt_attach(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.partner_payment_receipt_attach(uuid,text) to authenticated;

create table capital_private.partner_payment_receipt_reads (
  id bigint generated always as identity primary key,
  commission_id uuid not null references capital_private.partner_commissions(id),
  subject uuid not null,
  accessed_at timestamptz not null default clock_timestamp()
);
alter table capital_private.partner_payment_receipt_reads enable row level security;
revoke all on capital_private.partner_payment_receipt_reads from public,anon,authenticated,service_role;

create function public.partner_payment_receipt_read(p_environment text,p_org uuid,p_subject uuid,p_commission uuid default null)
returns jsonb language sql security definer set search_path='' as $$
  with accessible as (
    select c.id,r.content
    from capital_private.partner_commissions c
    join capital_private.partner_beneficiaries b on b.id=c.beneficiary_id
    join capital_private.partner_beneficiary_access a on a.beneficiary_id=b.id
    join capital_private.partner_commission_entries e on e.commission_id=c.id and e.action='payment'
    join capital_private.partner_payment_receipts r on r.entry_id=e.id
    where b.partner_id=capital_private.partner_external(p_environment,p_org,p_subject,'statement')
      and a.subject=p_subject and a.active and (p_commission is null or c.id=p_commission)
    order by c.created_at desc,c.id limit 100
  ), audit as (
    insert into capital_private.partner_payment_receipt_reads(commission_id,subject)
      select id,p_subject from accessible where p_commission is not null
  )
  select case when p_commission is not null then (select jsonb_build_object('file',encode(content,'base64')) from accessible)
    else (select coalesce(jsonb_agg(id),'[]'::jsonb) from accessible) end
$$;
revoke all on function public.partner_payment_receipt_read(text,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.partner_payment_receipt_read(text,uuid,uuid,uuid) to service_role;
