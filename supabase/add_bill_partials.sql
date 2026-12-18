-- Rode no SQL Editor do Supabase.
-- Pagamentos parciais de fatura: cada um é uma despesa (sai do saldo na data paga)
-- e abate o que falta pagar da fatura. Apagar a transação desfaz o abatimento.
create table if not exists bill_partials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid not null references credit_cards(id) on delete cascade,
  due_date date not null,
  transaction_id uuid not null references transactions(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now()
);

alter table bill_partials enable row level security;
drop policy if exists "users manage own bill_partials" on bill_partials;
create policy "users manage own bill_partials" on bill_partials
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
