-- 云朵账本：与线上 Supabase 运行版本一致的表结构与安全策略
-- 在 Supabase SQL Editor 中执行，可重复执行（幂等）

create extension if not exists pgcrypto;

create table if not exists public.natural_ledger_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_type text not null check (entry_type in ('expense', 'income')),
  amount numeric(12, 2) not null check (amount > 0),
  occurred_on date not null,
  occurred_time time,
  category text not null default '其他',
  account text not null default '其他',
  purpose text not null,
  note text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists natural_ledger_records_user_date_idx
  on public.natural_ledger_records (user_id, occurred_on desc, occurred_time desc, created_at desc);

create or replace function public.set_natural_ledger_records_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_set_natural_ledger_records_updated_at on public.natural_ledger_records;

create trigger trg_set_natural_ledger_records_updated_at
before update on public.natural_ledger_records
for each row
execute function public.set_natural_ledger_records_updated_at();

alter table public.natural_ledger_records enable row level security;
alter table public.natural_ledger_records force row level security;

drop policy if exists "ledger_select_own" on public.natural_ledger_records;
create policy "ledger_select_own"
on public.natural_ledger_records
for select
using (auth.uid() = user_id);

drop policy if exists "ledger_insert_own" on public.natural_ledger_records;
create policy "ledger_insert_own"
on public.natural_ledger_records
for insert
with check (auth.uid() = user_id);

drop policy if exists "ledger_update_own" on public.natural_ledger_records;
create policy "ledger_update_own"
on public.natural_ledger_records
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "ledger_delete_own" on public.natural_ledger_records;
create policy "ledger_delete_own"
on public.natural_ledger_records
for delete
using (auth.uid() = user_id);

-- 加入 Supabase Realtime 发布，供前端实时同步使用（幂等）
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'natural_ledger_records'
     ) then
    alter publication supabase_realtime add table public.natural_ledger_records;
  end if;
end $$;
