-- Rode no SQL Editor do Supabase.
-- Juros ao mês de cada dívida (opcional), para o app calcular qual quitar primeiro.
alter table debts add column if not exists monthly_rate numeric(6,3) not null default 0;
