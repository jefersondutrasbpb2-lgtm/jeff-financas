import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/theme';

export function CoachLinks() {
  const router = useRouter();
  const items = [
    { label: 'Guia financeiro', sub: 'Seu próximo passo e a regra 50/30/20', route: '/guia' },
    { label: 'Revisão do mês', sub: 'O que aconteceu e o que ajustar', route: '/revisao' },
  ];
  return (
    <View style={styles.row}>
      {items.map((i) => (
        <Pressable key={i.route} onPress={() => router.push(i.route as any)} style={styles.card}>
          <Text style={styles.title}>{i.label}</Text>
          <Text style={styles.sub}>{i.sub}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, marginBottom: 14 },
  card: { flex: 1, backgroundColor: colors.bgCard, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 4 },
  title: { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  sub: { fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, lineHeight: 15 },
});
