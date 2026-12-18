import { StyleSheet } from 'react-native';
import { colors, shadows } from '../../constants/theme';

// Estilos compartilhados pelas telas de cadastro (recorrentes, dívidas, conferência de saldo).
export const sheetStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12 },
  iconBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1,
    borderColor: colors.border, alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 16, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  content: { paddingHorizontal: 18, paddingBottom: 40, gap: 14 },
  card: { backgroundColor: colors.bgCard, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10, ...shadows.card },
  cardTitle: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  rowTitle: { fontSize: 14, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  rowSub: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary, marginTop: 2 },
  rowAmount: { fontSize: 14, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 36, paddingHorizontal: 12 },
  emptyTitle: { fontSize: 17, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  foot: { fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim, lineHeight: 16, paddingHorizontal: 4 },
  primaryBtn: { backgroundColor: colors.teal, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 22, alignItems: 'center', alignSelf: 'stretch' },
  primaryBtnText: { color: '#fff', fontSize: 14, fontFamily: 'PlusJakartaSans_700Bold' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    maxHeight: '90%', backgroundColor: colors.bgCard, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    paddingHorizontal: 18, paddingTop: 18, paddingBottom: 24, width: '100%', maxWidth: 720, alignSelf: 'center',
  },
  sheetTitle: { fontSize: 16, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, marginBottom: 4 },
  hint: { fontSize: 12, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, lineHeight: 17 },
  label: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary, marginTop: 10, marginBottom: 5 },
  input: {
    backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 14.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.tealDim, borderColor: colors.teal },
  chipText: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary },
  chipTextOn: { color: colors.teal },
  deleteBtn: { alignItems: 'center', paddingVertical: 14 },
  deleteBtnText: { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.red },
});
