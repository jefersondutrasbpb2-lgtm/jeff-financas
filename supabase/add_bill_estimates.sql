-- Rode no SQL Editor do Supabase.
-- Fatura prevista (valor que o banco mostra) para um vencimento: o app agenda a saída da conta nessa data.
create table if not exists bill_estimates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid not null references credit_cards(id) on delete cascade,
  due_date date not null,
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (user_id, card_id, due_date)
);

alter table bill_estimates enable row level security;
drop policy if exists "users manage own bill_estimates" on bill_estimates;
create policy "users manage own bill_estimates" on bill_estimates
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
