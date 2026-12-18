import { monthKey } from './finance';

export interface DbGoal {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  initial_amount: number;
  deadline: string; // YYYY-MM-DD
  color: string;
  created_at: string;
}

export interface DbContribution {
  id: string;
  goal_id: string;
  amount: number;
  date: string; // YYYY-MM-DD
}

export type NewGoal = Pick<DbGoal, 'name' | 'target_amount' | 'initial_amount' | 'deadline' | 'color'>;

// ---- Cálculos ----

export interface GoalProgress {
  goal: DbGoal;
  saved: number;
  remaining: number;
  pct: number;
  done: boolean;
  /** Meses até o prazo, contando o atual (mínimo 1). */
  monthsLeft: number;
  overdue: boolean;
  /** Quanto precisa guardar por mês daqui até o prazo. */
  neededPerMonth: number;
  /** Quanto cabia guardar neste mês (a partir do que faltava no início do mês). */
  requiredThisMonth: number;
  contributedThisMonth: number;
}

function monthIndex(key: string): number {
  const [y, m] = key.split('-').map(Number);
  return y * 12 + m - 1;
}

export function buildGoalProgress(goal: DbGoal, contributions: DbContribution[], now = new Date()): GoalProgress {
  const nowKey = monthKey(now);
  const mine = contributions.filter((c) => c.goal_id === goal.id);
  const contributed = mine.reduce((s, c) => s + c.amount, 0);
  const saved = goal.initial_amount + contributed;
  const remaining = Math.max(goal.target_amount - saved, 0);
  const diff = monthIndex(goal.deadline.slice(0, 7)) - monthIndex(nowKey);
  const monthsLeft = Math.max(diff + 1, 1);

  const contributedThisMonth = mine.filter((c) => c.date.slice(0, 7) === nowKey).reduce((s, c) => s + c.amount, 0);
  const remainingAtMonthStart = Math.max(goal.target_amount - (saved - contributedThisMonth), 0);

  return {
    goal,
    saved,
    remaining,
    pct: goal.target_amount > 0 ? Math.min((saved / goal.target_amount) * 100, 100) : 0,
    done: remaining <= 0,
    monthsLeft,
    overdue: diff < 0,
    neededPerMonth: remaining / monthsLeft,
    requiredThisMonth: remainingAtMonthStart / monthsLeft,
    contributedThisMonth,
  };
}

export interface Commitment {
  required: number;
  contributed: number;
  /** 0–100: do que precisava guardar este mês, quanto já foi guardado. */
  pct: number | null;
}

/** Grau de compromisso do mês: o que foi guardado vs o que era necessário (sem contar o excedente de uma meta em outra). */
export function buildCommitment(items: GoalProgress[]): Commitment {
  const active = items.filter((i) => i.requiredThisMonth > 0);
  const required = active.reduce((s, i) => s + i.requiredThisMonth, 0);
  const contributed = active.reduce((s, i) => s + Math.min(i.contributedThisMonth, i.requiredThisMonth), 0);
  return { required, contributed, pct: required > 0 ? (contributed / required) * 100 : null };
}

/** 'MM/AAAA' -> último dia do mês ('YYYY-MM-DD'); null se inválido. */
export function parseDeadline(text: string): string | null {
  const m = /^(\d{1,2})\s*\/\s*(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const month = Number(m[1]);
  const year = Number(m[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  const last = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

export function formatDeadline(iso: string): string {
  return `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}
