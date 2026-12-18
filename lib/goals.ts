import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import type { DbContribution, DbGoal, NewGoal } from './goalMath';
import { supabase } from './supabase';

export * from './goalMath';

// ---- Dados (tabelas opcionais: supabase/add_goals.sql) ----

export function useGoals() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['goals', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('goals').select('*').order('deadline');
      if (error) return [] as DbGoal[];
      return (data ?? []).map((g) => ({
        ...g,
        target_amount: Number(g.target_amount),
        initial_amount: Number(g.initial_amount),
      })) as DbGoal[];
    },
  });
}

export function useGoalContributions() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['goal_contributions', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('goal_contributions')
        .select('id, goal_id, amount, date')
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) return [] as DbContribution[];
      return (data ?? []).map((c) => ({ ...c, amount: Number(c.amount) })) as DbContribution[];
    },
  });
}

export function useGoalMutations() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['goals', session?.user.id] });
    qc.invalidateQueries({ queryKey: ['goal_contributions', session?.user.id] });
  };

  const addGoal = useMutation({
    mutationFn: async (input: NewGoal) => {
      const { error } = await supabase.from('goals').insert({ ...input, user_id: session!.user.id });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const updateGoal = useMutation({
    mutationFn: async ({ id, ...input }: Partial<NewGoal> & { id: string }) => {
      const { error } = await supabase.from('goals').update(input).eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const deleteGoal = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('goals').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const addContribution = useMutation({
    mutationFn: async (input: { goal_id: string; amount: number; date: string }) => {
      const { error } = await supabase.from('goal_contributions').insert({ ...input, user_id: session!.user.id });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const deleteContribution = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('goal_contributions').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return { addGoal, updateGoal, deleteGoal, addContribution, deleteContribution };
}

