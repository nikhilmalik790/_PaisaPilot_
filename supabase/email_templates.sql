begin;

create table if not exists public.email_templates (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  kind text not null,
  subject text not null check (
    char_length(btrim(subject)) between 1 and 150 and subject !~ E'[\r\n]'
  ),
  body text not null check (
    char_length(body) <= 4000 and body ~ '[^[:space:]]'
  ),
  primary key (user_id, kind)
);

alter table public.email_templates
  drop constraint if exists email_templates_kind_check,
  add constraint email_templates_kind_check
    check (kind in ('invoice', 'payment_reminder', 'payment_received', 'general'));

alter table public.email_templates enable row level security;
revoke all on public.email_templates from anon, authenticated;
grant select, insert, update on public.email_templates to authenticated;

drop policy if exists "Users read own email templates" on public.email_templates;
create policy "Users read own email templates" on public.email_templates
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add own email templates" on public.email_templates;
create policy "Users add own email templates" on public.email_templates
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own email templates" on public.email_templates;
create policy "Users update own email templates" on public.email_templates
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
