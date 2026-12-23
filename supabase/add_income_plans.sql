-- Rode no SQL Editor do Supabase.
-- Salários e entradas previstas de cada mês (ex.: Salário, Freela A). Cada uma tem status Pendente/Recebido.
create table if not exists income_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null, -- 'YYYY-MM'
  title text not null,
  amount numeric(14,2) not null check (amount > 0),
  day_of_month int not null default 1 check (day_of_month between 1 and 31),
  received_tx_id uuid references transactions(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists income_plans_user_month on income_plans (user_id, month_key);

alter table income_plans enable row level security;
drop policy if exists "users manage own income_plans" on income_plans;
create policy "users manage own income_plans" on income_plans
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
