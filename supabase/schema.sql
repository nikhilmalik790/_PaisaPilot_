-- PaisaPilot database schema. Run this entire file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income','expense')),
  amount numeric(14,2) not null check (amount > 0),
  category text not null check (char_length(category) between 1 and 60),
  description text check (description is null or char_length(description) <= 240),
  transaction_date date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists transactions_user_date_idx on public.transactions(user_id, transaction_date desc);

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  amount numeric(14,2) not null check (amount > 0),
  due_date date not null,
  frequency text not null default 'monthly' check (frequency in ('once','monthly','yearly')),
  reminder_days_before integer not null default 3 check (reminder_days_before between 0 and 30),
  email_enabled boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists bills_user_due_idx on public.bills(user_id, due_date) where active = true;

create table if not exists public.reminder_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bill_id uuid not null references public.bills(id) on delete cascade,
  due_date date not null,
  sent_at timestamptz not null default now(),
  unique (bill_id, due_date)
);

alter table public.transactions enable row level security;
alter table public.bills enable row level security;
alter table public.reminder_logs enable row level security;

-- Explicit ownership checks on every operation. Never rely on client-supplied IDs alone.
drop policy if exists "Users manage own transactions" on public.transactions;
create policy "Users manage own transactions" on public.transactions
for all to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users manage own bills" on public.bills;
create policy "Users manage own bills" on public.bills
for all to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Reminder logs are server-managed only; authenticated clients cannot read or alter them.
revoke all on public.reminder_logs from anon, authenticated;
grant all on public.reminder_logs to service_role;

-- Restrict table access to signed-in users and the trusted service role.
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.bills to authenticated;
grant all on public.transactions, public.bills to service_role;
