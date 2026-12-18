import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import { billKey, sumPartials, useBillPartials, useBillPayments } from './billPayments';
import { useCreditCards } from './creditCards';
import { todayStr } from './planning';
import { supabase } from './supabase';

// Tabela opcional (supabase/add_bill_estimates.sql). Chave: 'cardId|YYYY-MM-DD' (vencimento).
export function useBillEstimates() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['bill_estimates', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('bill_estimates').select('card_id, due_date, amount');
      if (error) return {} as Record<string, number>;
      return Object.fromEntries(
        (data ?? []).map((r) => [billKey(r.card_id, r.due_date), Number(r.amount)])
      ) as Record<string, number>;
    },
  });
}

export function useSetBillEstimate() {
  const { session } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ cardId, dueDate, amount }: { cardId: string; dueDate: string; amount: number }) => {
      if (amount > 0) {
        const { error } = await supabase
          .from('bill_estimates')
          .upsert({ user_id: session!.user.id, card_id: cardId, due_date: dueDate, amount }, { onConflict: 'user_id,card_id,due_date' });
        if (error) throw error;
      } else {
        const { error } = await supabase.from('bill_estimates').delete().eq('card_id', cardId).eq('due_date', dueDate);
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bill_estimates', session?.user.id] }),
  });
}

/**
 * Faturas com valor previsto saem da conta sozinhas na data de vencimento
 * (o banco debita nesse dia): lança a despesa datada no vencimento e dá baixa na fatura.
 */
export function useBillAutoPay() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const { data: estimates } = useBillEstimates();
  const { data: payments } = useBillPayments();
  const { data: cards } = useCreditCards();
  const { data: partialRows } = useBillPartials();
  const attempted = useRef(new Set<string>());
  const running = useRef(false);

  useEffect(() => {
    if (!session || !estimates || !payments || !cards || !partialRows || running.current) return;
    const partials = sumPartials(partialRows);
    const today = todayStr();
    const paid = new Set(payments.map((p) => billKey(p.card_id, p.due_date)));
    const due = Object.entries(estimates)
      .map(([key, amount]) => [key, Math.round((amount - (partials[key] ?? 0)) * 100) / 100] as [string, number])
      .filter(([key, amount]) => {
      const dueDate = key.split('|')[1];
      return amount > 0 && dueDate <= today && !paid.has(key) && !attempted.current.has(key);
    });
    if (due.length === 0) return;
    running.current = true;
    (async () => {
      let posted = false;
      try {
        for (const [key, amount] of due) {
          attempted.current.add(key);
          const [cardId, dueDate] = key.split('|');
          const card = cards.find((c) => c.id === cardId);
          if (!card) continue;
          const [, m, d] = dueDate.split('-');
          const { data: tx, error } = await supabase
            .from('transactions')
            .insert({
              user_id: session.user.id, type: 'expense', title: `Fatura ${card.name} (${d}/${m})`,
              amount, date: dueDate, category_id: null, card_id: null,
            })
            .select('id')
            .single();
          if (error || !tx) continue;
          const { error: payErr } = await supabase
            .from('bill_payments')
            .insert({ user_id: session.user.id, card_id: cardId, due_date: dueDate, transaction_id: tx.id });
          if (payErr) await supabase.from('transactions').delete().eq('id', tx.id); // outra aba já deu baixa
          else posted = true;
        }
      } finally {
        running.current = false;
      }
      if (posted) {
        qc.invalidateQueries({ queryKey: ['transactions', session.user.id] });
        qc.invalidateQueries({ queryKey: ['bill_payments', session.user.id] });
      }
    })();
  }, [session, estimates, payments, cards, partialRows, qc]);
}
