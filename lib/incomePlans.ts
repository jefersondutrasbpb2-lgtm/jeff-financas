import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import { supabase } from './supabase';
import { todayStr } from './planning';
import { summarizeIncomeItems, type IncomeItem } from './incomeItems';

export * from './incomeItems';

export type NewIncomeItem = Pick<IncomeItem, 'month_key' | 'title' | 'amount' | 'day_of_month'>;

// Tabela opcional (supabase/add_income_plans.sql): sem ela, a lista fica vazia.
export function useIncomePlans() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['income_plans', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('income_plans').select('*').order('day_of_month');
      if (error) return [] as IncomeItem[];
      return (data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })) as IncomeItem[];
    },
  });
}

export function useIncomeSummaries() {
  const { data: items = [] } = useIncomePlans();
  return useMemo(() => summarizeIncomeItems(items), [items]);
}

export function useIncomePlanMutations() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['income_plans', session?.user.id] });
    qc.invalidateQueries({ queryKey: ['transactions', session?.user.id] });
  };

  const add = useMutation({
    mutationFn: async (input: NewIncomeItem) => {
      const { error } = await supabase.from('income_plans').insert({ ...input, user_id: session!.user.id });
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...input }: Partial<NewIncomeItem> & { id: string }) => {
      const { error } = await supabase.from('income_plans').update(input).eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('income_plans').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  /** "Recebi": cria a receita no saldo (hoje) e marca a entrada como recebida. */
  const markReceived = useMutation({
    mutationFn: async (item: IncomeItem) => {
      const { data: tx, error } = await supabase
        .from('transactions')
        .insert({ user_id: session!.user.id, type: 'income', title: item.title, amount: item.amount, date: todayStr(), category_id: null, card_id: null })
        .select('id')
        .single();
      if (error) throw error;
      const { data: claimed, error: upErr } = await supabase
        .from('income_plans')
        .update({ received_tx_id: tx.id })
        .eq('id', item.id)
        .is('received_tx_id', null)
        .select('id');
      if (upErr || !claimed || claimed.length === 0) {
        // Não deixa a receita órfã (seria contada em dobro).
        await supabase.from('transactions').delete().eq('id', tx.id);
        throw upErr ?? new Error('já recebido');
      }
    },
    onSuccess: refresh,
  });

  /** Desfaz o "Recebi": remove a receita lançada e volta para pendente. */
  const undoReceived = useMutation({
    mutationFn: async (item: IncomeItem) => {
      const txId = item.received_tx_id;
      const { error } = await supabase.from('income_plans').update({ received_tx_id: null }).eq('id', item.id);
      if (error) throw error;
      if (txId) await supabase.from('transactions').delete().eq('id', txId);
    },
    onSuccess: refresh,
  });

  return { add, update, remove, markReceived, undoReceived };
}
