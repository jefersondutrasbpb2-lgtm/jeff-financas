import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { sheetStyles as styles } from '../components/ui/sheetStyles';
import { colors } from '../constants/theme';
import { getClosingBalance, getOpeningBalance, monthKey, monthLabel } from '../lib/finance';
import { formatBRL, parseAmountInput } from '../lib/formatters';
import { useOpeningBalances, useSetOpeningBalance, useTransactions } from '../lib/queries';

export default function ReconcileScreen() {
  const router = useRouter();
  const { data: transactions = [] } = useTransactions();
  const { data: openingBalances = {} } = useOpeningBalances();
  const setOpening = useSetOpeningBalance();
  const currentKey = monthKey(new Date());
  const [bankInput, setBankInput] = useState('');

  const appBalance = useMemo(
    () => getClosingBalance(transactions, openingBalances, currentKey),
    [transactions, openingBalances, currentKey]
  );
  const opening = useMemo(
    () => getOpeningBalance(transactions, openingBalances, currentKey),
    [transactions, openingBalances, currentKey]
  );

  const bank = parseAmountInput(bankInput);
  const hasBank = bankInput.trim() !== '' && Number.isFinite(bank);
  const diff = hasBank ? Math.round((bank - appBalance) * 100) / 100 : 0;
  const matches = hasBank && Math.abs(diff) < 0.01;

  const apply = () => {
    if (!hasBank || matches) return;
    setOpening.mutate(
      { monthKey: currentKey, amount: Math.round((opening + diff) * 100) / 100 },
      {
        onSuccess: () => { Alert.alert('Saldo corrigido', 'O saldo do app agora bate com o do banco.'); router.back(); },
        onError: () => Alert.alert('Não foi possível salvar', 'Tente de novo em instantes.'),
      }
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}><Icon name="close" size={17} color={colors.textSecondary} /></Pressable>
        <Text style={styles.title}>Conferir saldo</Text>
        <View style={{ width: 36 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Saldo no app ({monthLabel(currentKey)})</Text>
          <Text style={[styles.rowAmount, { fontSize: 26 }]}>{formatBRL(appBalance)}</Text>
          <Text style={styles.hint}>Saldo inicial do mês + receitas − despesas − investimentos. Compras no cartão só entram quando você paga a fatura.</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Quanto aparece no seu banco agora?</Text>
          <TextInput
            style={styles.input}
            value={bankInput}
            onChangeText={setBankInput}
            placeholder="Saldo da conta no app do banco (R$)"
            keyboardType="decimal-pad"
            placeholderTextColor={colors.textDim}
          />
          {hasBank && (
            matches ? (
              <Text style={[styles.hint, { color: colors.teal, fontFamily: 'PlusJakartaSans_700Bold' }]}>Tudo certo: o app bate com o banco.</Text>
            ) : (
              <>
                <Text style={[styles.rowAmount, { color: diff > 0 ? colors.teal : colors.red }]}>
                  Diferença: {diff > 0 ? '+' : '−'} {formatBRL(Math.abs(diff))}
                </Text>
                <Text style={styles.hint}>
                  {diff > 0
                    ? 'O banco tem mais do que o app mostra: provavelmente falta lançar alguma receita.'
                    : 'O app mostra mais do que o banco tem: provavelmente falta lançar alguma despesa.'}
                  {' '}O ideal é achar e lançar o que faltou (dica: importe o extrato em Transações). Se não achar, corrija o saldo abaixo.
                </Text>
                <Pressable onPress={apply} disabled={setOpening.isPending} style={[styles.primaryBtn, setOpening.isPending && { opacity: 0.5 }]}>
                  <Text style={styles.primaryBtnText}>Corrigir saldo do app</Text>
                </Pressable>
              </>
            )
          )}
        </View>
        <Text style={styles.foot}>
          A correção ajusta o saldo inicial do mês, sem criar receita ou despesa falsa. Confira de vez em quando (por exemplo, todo domingo)
          para o "Ainda posso gastar" continuar confiável.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
