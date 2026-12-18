-- Run this in the Supabase SQL Editor
-- Planos e Metas: metas com valor-alvo e prazo, e os aportes feitos em cada uma.
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  target_amount numeric(14,2) not null,
  initial_amount numeric(14,2) not null default 0,
  deadline date not null,
  color text not null default '#00B894',
  created_at timestamptz not null default now()
);

alter table goals enable row level security;

create policy "users manage own goals" on goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists goal_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references goals(id) on delete cascade,
  amount numeric(14,2) not null,
  date date not null default current_date,
  created_at timestamptz not null default now()
);

alter table goal_contributions enable row level security;

create policy "users manage own goal_contributions" on goal_contributions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
