begin;

create unique index if not exists customers_user_id_id_idx
  on public.customers(user_id, id);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_id uuid not null,
  invoice_number text not null check (
    invoice_number = btrim(invoice_number) and char_length(invoice_number) between 1 and 40
  ),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  due_date date not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (user_id, customer_id) references public.customers(user_id, id)
    on delete no action deferrable initially deferred,
  unique (user_id, invoice_number)
);

alter table public.invoices
  add column if not exists issue_date date check (issue_date is null or issue_date <= due_date),
  add column if not exists invoice_notes text check (char_length(invoice_notes) <= 1000),
  add column if not exists payment_instructions text check (char_length(payment_instructions) <= 1000),
  add column if not exists is_draft boolean not null default false check (not is_draft or paid_at is null),
  add column if not exists is_cancelled boolean not null default false check (not is_cancelled or (paid_at is null and not is_draft)),
  add column if not exists line_items jsonb,
  add column if not exists discount_cents bigint not null default 0
    check (discount_cents between 0 and 99999999999998);

-- NULL preserves legacy invoices. Itemized invoice amounts are derived on every write.
create or replace function public.set_invoice_line_total()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  item jsonb;
  item_description text;
  quantity_text text;
  price_text text;
  total_cents numeric := 0;
begin
  if new.line_items is null then
    if new.discount_cents <> 0 then
      raise exception using errcode = '23514', message = 'Discounts require invoice line items.';
    end if;
    if tg_op = 'UPDATE' then
      if old.line_items is not null then
        raise exception using errcode = '23514', message = 'Itemized invoices require line items.';
      end if;
    end if;
    return new;
  end if;

  if jsonb_typeof(new.line_items) is distinct from 'array' then
    raise exception using errcode = '23514', message = 'Invoice line items must be an array.';
  end if;
  if jsonb_array_length(new.line_items) not between 1 and 30 then
    raise exception using errcode = '23514', message = 'An invoice requires 1 to 30 line items.';
  end if;

  for item in select value from jsonb_array_elements(new.line_items) loop
    item_description := item ->> 'description';
    quantity_text := item ->> 'quantity';
    price_text := item ->> 'unit_cents';
    if jsonb_typeof(item -> 'description') is distinct from 'string'
      or coalesce(char_length(btrim(item_description)), 0) not between 1 and 200
      or char_length(item_description) > 200
      or jsonb_typeof(item -> 'quantity') is distinct from 'number'
      or quantity_text !~ '^[1-9][0-9]{0,3}$'
      or jsonb_typeof(item -> 'unit_cents') is distinct from 'number'
      or price_text !~ '^[1-9][0-9]{0,13}$' then
      raise exception using errcode = '23514', message = 'Invalid invoice line item.';
    end if;
    total_cents := total_cents + quantity_text::numeric * price_text::numeric;
  end loop;

  if total_cents > 99999999999999 then
    raise exception using errcode = '23514', message = 'Invoice exceeds the supported amount.';
  end if;
  if new.discount_cents < 0 or new.discount_cents >= total_cents then
    raise exception using errcode = '23514', message = 'Discount must be less than the invoice subtotal.';
  end if;
  new.amount := (total_cents - new.discount_cents) / 100;
  return new;
end;
$$;

drop trigger if exists set_invoice_line_total on public.invoices;
create trigger set_invoice_line_total
before insert or update of line_items, discount_cents, amount on public.invoices
for each row execute function public.set_invoice_line_total();

create index if not exists invoices_user_due_idx on public.invoices(user_id, due_date, id);

alter table public.invoices enable row level security;
revoke all on public.invoices from anon, authenticated;
grant select on public.invoices to authenticated;
grant insert (user_id, customer_id, invoice_number, amount, currency, due_date, issue_date, invoice_notes, payment_instructions, line_items, discount_cents, is_draft)
  on public.invoices to authenticated;
grant update (paid_at, customer_id, invoice_number, amount, due_date, issue_date, invoice_notes, payment_instructions, line_items, discount_cents, is_draft, is_cancelled)
  on public.invoices to authenticated;

drop policy if exists "Users read own invoices" on public.invoices;
create policy "Users read own invoices" on public.invoices
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add own invoices" on public.invoices;
create policy "Users add own invoices" on public.invoices
  for insert to authenticated with check ((select auth.uid()) = user_id and paid_at is null);

drop policy if exists "Users mark own invoices paid" on public.invoices;
create policy "Users mark own invoices paid" on public.invoices
  for update to authenticated using ((select auth.uid()) = user_id and paid_at is null and not is_cancelled)
  with check ((select auth.uid()) = user_id and paid_at is not null);

drop policy if exists "Users edit own unpaid invoices" on public.invoices;
create policy "Users edit own unpaid invoices" on public.invoices
  for update to authenticated
  using ((select auth.uid()) = user_id and paid_at is null and not is_cancelled)
  with check ((select auth.uid()) = user_id and paid_at is null);

commit;
