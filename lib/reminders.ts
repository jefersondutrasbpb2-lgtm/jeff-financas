import { useEffect, useMemo } from 'react';
import { billKey, sumPartials, useBillPartials, useBillPayments, usePaymentTxIds } from './billPayments';
import { useBillEstimates } from './billEstimates';
import { useCreditCards } from './creditCards';
import { buildAlerts } from './insights';
import { todayStr } from './planning';
import { useCategories, useTransactions } from './queries';
import { useRecurringItems } from './recurringData';

// Lembretes de vencimento pelo navegador (versão web/PWA). Só funcionam com o app aberto
// ou em segundo plano: não há servidor enviando avisos com o app fechado.
const FLAG = 'jefin:reminders';

const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
export const remindersSupported = () => typeof Notification !== 'undefined' && !!store();
export const remindersEnabled = () =>
  remindersSupported() && Notification.permission === 'granted' && store()!.getItem(FLAG) === '1';

export async function enableReminders(): Promise<'ok' | 'denied' | 'unsupported'> {
  if (!remindersSupported()) return 'unsupported';
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  store()!.setItem(FLAG, '1');
  return 'ok';
}

export function disableReminders() {
  store()?.removeItem(FLAG);
}

export function useDueReminders() {
  const { data: transactions = [] } = useTransactions();
  const { data: categories = [] } = useCategories();
  const { data: cards = [] } = useCreditCards();
  const { data: recurring = [] } = useRecurringItems();
  const { data: billPayments = [] } = useBillPayments();
  const { data: billEstimates = {} } = useBillEstimates();
  const { data: partialRows = [] } = useBillPartials();
  const billTxIds = usePaymentTxIds();

  const alerts = useMemo(
    () =>
      buildAlerts({
        transactions, categories, cards, recurring, billPaymentTxIds: billTxIds,
        paidBills: new Set(billPayments.map((p) => billKey(p.card_id, p.due_date))),
        billEstimates, billPartials: sumPartials(partialRows), todayIso: todayStr(),
      }).filter((a) => a.id.startsWith('bill-') || a.id.startsWith('rec-')),
    [transactions, categories, cards, recurring, billTxIds, billPayments, billEstimates, partialRows]
  );

  useEffect(() => {
    if (!remindersEnabled()) return;
    const today = todayStr();
    for (const a of alerts) {
      const k = `jefin:notified:${a.id}:${today}`;
      if (store()!.getItem(k)) continue;
      store()!.setItem(k, '1');
      try { new Notification(a.title, { body: a.text, icon: '/icons/icon-192.png', tag: a.id }); } catch { /* alguns navegadores móveis exigem service worker */ }
    }
  }, [alerts]);
}
