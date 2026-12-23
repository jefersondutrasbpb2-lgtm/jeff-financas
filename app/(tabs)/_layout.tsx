import { Tabs } from 'expo-router';
import { useDueReminders } from '../../lib/reminders';
import { useBillAutoPay } from '../../lib/billEstimates';
import { useRecurringAutoPost } from '../../lib/recurringData';
import { ResponsiveTabBar } from '../../components/layout/ResponsiveTabBar';

export default function TabsLayout() {
  useRecurringAutoPost();
  useBillAutoPay();
  useDueReminders();
  return (
    <Tabs
      tabBar={(props) => <ResponsiveTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="transactions" />
      <Tabs.Screen name="budget" />
      <Tabs.Screen name="planning" />
      <Tabs.Screen name="investments" />
      <Tabs.Screen name="credit-cards" />
    </Tabs>
  );
}
