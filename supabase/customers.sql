begin;

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text check (char_length(email) <= 254),
  phone text check (char_length(phone) <= 40),
  created_at timestamptz not null default now()
);

alter table public.customers
  add column if not exists contact_person text check (char_length(contact_person) <= 120),
  add column if not exists billing_address text check (char_length(billing_address) <= 500),
  add column if not exists notes text check (char_length(notes) <= 1000);

create index if not exists customers_user_name_idx
  on public.customers(user_id, name, id);

alter table public.customers enable row level security;
revoke all on public.customers from anon, authenticated;
grant select, insert, update on public.customers to authenticated;

drop policy if exists "Users read own customers" on public.customers;
create policy "Users read own customers" on public.customers
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add own customers" on public.customers;
create policy "Users add own customers" on public.customers
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own customers" on public.customers;
create policy "Users update own customers" on public.customers
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
