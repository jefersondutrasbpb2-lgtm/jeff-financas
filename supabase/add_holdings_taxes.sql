-- Rode no SQL Editor do Supabase.
-- Guarda "impostos e taxas" (IR, taxa da B3...) de cada posição, para mostrar o total líquido.
alter table holdings add column if not exists taxes_fees numeric(14,2) not null default 0;
