import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import { supabase } from './supabase';
import { todayStr } from './planning';
import { dueDateInMonth, monthsToPost, type RecurringItem } from './recurring';

export * from './recurring';

export type NewRecurring = Omit<RecurringItem, 'id' | 'user_id' | 'last_posted_month'>;

// Tabela opcional (supabase/add_recurring_and_debts.sql): sem ela, a lista fica vazia.
export function useRecurringItems() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['recurring_items', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('recurring_items').select('*').order('day_of_month');
      if (error) return [] as RecurringItem[];
      return (data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })) as RecurringItem[];
    },
  });
}

export function useRecurringMutations() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['recurring_items', session?.user.id] });

  const add = useMutation({
    mutationFn: async (input: NewRecurring) => {
      const { error } = await supabase.from('recurring_items').insert({ ...input, user_id: session!.user.id });
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...input }: Partial<NewRecurring> & { id: string }) => {
      const { error } = await supabase.from('recurring_items').update(input).eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('recurring_items').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  return { add, update, remove };
}

/**
 * Lança sozinho os recorrentes que já venceram (inclusive meses em que o app ficou sem abrir).
 * Antes de inserir, "reserva" o mês na regra (update condicional) — assim duas abas abertas
 * ao mesmo tempo não duplicam o lançamento.
 */
export function useRecurringAutoPost() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const { data: items } = useRecurringItems();
  const running = useRef(false);
  const attempted = useRef(new Set<string>());

  useEffect(() => {
    if (!session || !items || items.length === 0 || running.current) return;
    const today = todayStr();
    const jobs = items
      .map((item) => ({ item, months: monthsToPost(item, today) }))
      .filter((j) => j.months.length && !attempted.current.has(`${j.item.id}|${j.item.last_posted_month}|${today}`));
    if (jobs.length === 0) return;
    jobs.forEach((j) => attempted.current.add(`${j.item.id}|${j.item.last_posted_month}|${today}`));
    running.current = true;
    (async () => {
      let posted = false;
      try {
        for (const { item, months } of jobs) {
          let previous = item.last_posted_month;
          for (const key of months) {
            let claim = supabase.from('recurring_items').update({ last_posted_month: key }).eq('id', item.id);
            claim = previous ? claim.eq('last_posted_month', previous) : claim.is('last_posted_month', null);
            const { data: claimed, error } = await claim.select('id');
            if (error || !claimed || claimed.length === 0) break; // outra aba já lançou
            const date = dueDateInMonth(item, key);
            const { error: insErr } = await supabase.from('transactions').insert({
              user_id: session.user.id,
              category_id: item.category_id,
              type: item.type,
              title: item.title,
              amount: item.amount,
              date,
              card_id: item.type === 'expense' ? item.card_id : null,
            });
            if (insErr) {
              // desfaz a reserva para tentar de novo na próxima abertura
              const undo = supabase.from('recurring_items').update({ last_posted_month: previous }).eq('id', item.id);
              await undo;
              break;
            }
            previous = key;
            posted = true;
          }
        }
      } finally {
        running.current = false;
      }
      if (posted) {
        qc.invalidateQueries({ queryKey: ['transactions', session.user.id] });
      }
      qc.invalidateQueries({ queryKey: ['recurring_items', session.user.id] });
    })();
  }, [session, items, qc]);
}
