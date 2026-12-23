import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import { supabase } from './supabase';

export interface DbDebt {
  id: string;
  user_id: string;
  name: string;
  balance: number;
  monthly_payment: number;
  due_day: number | null;
  /** Juros ao mês, em % (precisa de supabase/add_debt_rate.sql). */
  monthly_rate?: number | null;
}

export type NewDebt = Omit<DbDebt, 'id' | 'user_id'>;

// Tabela opcional (supabase/add_recurring_and_debts.sql).
export function useDebts() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['debts', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('debts').select('*').order('created_at');
      if (error) return [] as DbDebt[];
      return (data ?? []).map((d) => ({ ...d, balance: Number(d.balance), monthly_payment: Number(d.monthly_payment), monthly_rate: d.monthly_rate === undefined ? undefined : Number(d.monthly_rate) })) as DbDebt[];
    },
  });
}

export function useDebtMutations() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['debts', session?.user.id] });
  const add = useMutation({
    mutationFn: async (input: NewDebt) => {
      const { error } = await supabase.from('debts').insert({ ...input, user_id: session!.user.id });
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...input }: Partial<NewDebt> & { id: string }) => {
      const { error } = await supabase.from('debts').update(input).eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('debts').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  return { add, update, remove };
}
