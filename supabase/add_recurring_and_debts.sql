-- Rode no SQL Editor do Supabase.
-- Lançamentos recorrentes (aluguel, assinaturas...) e dívidas (financiamentos, empréstimos).

create table if not exists recurring_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  amount numeric(14,2) not null check (amount > 0),
  type text not null check (type in ('expense', 'income', 'investment')),
  category_id uuid references categories(id) on delete set null,
  card_id uuid references credit_cards(id) on delete set null,
  day_of_month int not null check (day_of_month between 1 and 31),
  start_month text not null,            -- 'YYYY-MM': primeiro mês em que vale
  end_month text,                       -- 'YYYY-MM' opcional: último mês
  active boolean not null default true,
  last_posted_month text,               -- último mês já lançado automaticamente
  created_at timestamptz not null default now()
);

alter table recurring_items enable row level security;

create policy "users manage own recurring_items" on recurring_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  balance numeric(14,2) not null check (balance >= 0),   -- saldo devedor hoje
  monthly_payment numeric(14,2) not null default 0,
  due_day int check (due_day between 1 and 31),
  created_at timestamptz not null default now()
);

alter table debts enable row level security;

create policy "users manage own debts" on debts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
