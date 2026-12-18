# Banco de dados (Supabase)

Arquivos `.sql` para rodar no **SQL Editor** do Supabase.

- `schema.sql` — tabelas base do app.
- `add_savings_pots.sql` — reservas manuais.
- `add_monthly_plans.sql` — renda prevista por mês (aba Planejamento).
- `add_bill_payments.sql` — faturas de cartão pagas (botão "Pagar fatura").
- `add_goals.sql` — Planos e Metas.
- `add_recurring_and_debts.sql` — lançamentos recorrentes (aluguel, assinaturas...) e dívidas (patrimônio líquido).

## Manter o Supabase gratuito ativo (opcional)

O plano gratuito pausa o projeto depois de cerca de 7 dias sem uso. Para evitar:
no GitHub, vá em **Settings → Secrets and variables → Actions → New repository secret** e crie
`SUPABASE_URL` (a "Project URL" do Supabase) e `SUPABASE_ANON_KEY` (a chave "anon public").
O workflow `keep-supabase-awake.yml` faz uma consulta leve a cada 3 dias.
