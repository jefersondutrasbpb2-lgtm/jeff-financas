import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import { supabase } from './supabase';
import { todayStr } from './planning';

export interface DbBillPayment {
  card_id: string;
  due_date: string;
  transaction_id: string;
}

export const billKey = (cardId: string, dueDate: string) => `${cardId}|${dueDate}`;

// Tabela opcional (supabase/add_bill_payments.sql): sem ela, nenhuma fatura consta como paga.
export function useBillPayments() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['bill_payments', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('bill_payments').select('card_id, due_date, transaction_id');
      if (error) return [] as DbBillPayment[];
      return (data ?? []) as DbBillPayment[];
    },
  });
}

export function usePayBill() {
  const { session } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { cardId: string; cardName: string; dueDate: string; amount: number }) => {
      const userId = session!.user.id;
      const [, m, d] = input.dueDate.split('-');
      const { data: tx, error: txError } = await supabase
        .from('transactions')
        .insert({
          user_id: userId,
          type: 'expense',
          title: `Fatura ${input.cardName} (${d}/${m})`,
          amount: input.amount,
          date: todayStr(),
          category_id: null,
          card_id: null,
        })
        .select('id')
        .single();
      if (txError) throw txError;

      const { error: payError } = await supabase.from('bill_payments').insert({
        user_id: userId,
        card_id: input.cardId,
        due_date: input.dueDate,
        transaction_id: tx.id,
      });
      if (payError) {
        // Não deixa a despesa órfã: sem o registro, a fatura seria contada em dobro.
        await supabase.from('transactions').delete().eq('id', tx.id);
        throw payError;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transactions', session?.user.id] });
      qc.invalidateQueries({ queryKey: ['bill_payments', session?.user.id] });
    },
  });
}

// ---- Pagamentos parciais da fatura (supabase/add_bill_partials.sql) ----

export interface DbBillPartial {
  card_id: string;
  due_date: string;
  transaction_id: string;
  amount: number;
}

export function useBillPartials() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['bill_partials', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('bill_partials').select('card_id, due_date, transaction_id, amount');
      if (error) return [] as DbBillPartial[];
      return (data ?? []).map((p) => ({ ...p, amount: Number(p.amount) })) as DbBillPartial[];
    },
  });
}

/** Soma dos pagamentos parciais por fatura: 'cardId|YYYY-MM-DD' -> valor. */
export function sumPartials(partials: DbBillPartial[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of partials) {
    const k = billKey(p.card_id, p.due_date);
    out[k] = Math.round(((out[k] ?? 0) + p.amount) * 100) / 100;
  }
  return out;
}

/** IDs das transações que são pagamento de fatura (total ou parcial): não contam como gasto novo. */
export function usePaymentTxIds(): Set<string> {
  const { data: payments = [] } = useBillPayments();
  const { data: partials = [] } = useBillPartials();
  return useMemo(
    () => new Set([...payments.map((p) => p.transaction_id), ...partials.map((p) => p.transaction_id)]),
    [payments, partials]
  );
}

export function usePayPartialBill() {
  const { session } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { cardId: string; cardName: string; dueDate: string; amount: number; date: string }) => {
      const userId = session!.user.id;
      const [, m, d] = input.dueDate.split('-');
      const { data: tx, error: txError } = await supabase
        .from('transactions')
        .insert({
          user_id: userId, type: 'expense', title: `Pagamento parcial fatura ${input.cardName} (${d}/${m})`,
          amount: input.amount, date: input.date, category_id: null, card_id: null,
        })
        .select('id')
        .single();
      if (txError) throw txError;
      const { error } = await supabase.from('bill_partials').insert({
        user_id: userId, card_id: input.cardId, due_date: input.dueDate, transaction_id: tx.id, amount: input.amount,
      });
      if (error) {
        await supabase.from('transactions').delete().eq('id', tx.id); // sem o registro, contaria em dobro
        throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transactions', session?.user.id] });
      qc.invalidateQueries({ queryKey: ['bill_partials', session?.user.id] });
    },
  });
}
