import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';
import { entryOptionColumns } from '../models/entryPresentation';

export type AddShortcut = 'expense' | 'income' | 'transfer' | 'cards' | 'debts';
interface Action { id: AddShortcut; title: string; description: string; icon: ComponentProps<typeof Ionicons>['name']; tone: 'expense' | 'income' | 'primary' }
const actions: readonly Action[] = [
  { id: 'expense', title: 'Nova despesa', description: 'Registre um gasto.', icon: 'arrow-down-outline', tone: 'expense' },
  { id: 'income', title: 'Nova receita', description: 'Salários e outras entradas.', icon: 'arrow-up-outline', tone: 'income' },
  { id: 'transfer', title: 'Transferência', description: 'Movimente entre suas contas.', icon: 'swap-horizontal-outline', tone: 'primary' },
  { id: 'cards', title: 'Cartão de crédito', description: 'Registre faturas, compras ou pagamentos.', icon: 'card-outline', tone: 'primary' },
  { id: 'debts', title: 'Dívidas e empréstimos', description: 'Cadastre uma dívida ou empréstimo.', icon: 'cash-outline', tone: 'primary' },
];

export function AddEntryMenu({ onSelect }: { onSelect: (id: AddShortcut) => void }) {
  const { theme } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);
  const twoColumns = entryOptionColumns(measured ?? width - 32, fontScale, 2, 152) === 2;
  const render = (item: Action, featured = false) => {
    const color = theme.colors[item.tone];
    return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.description}`} onPress={() => onSelect(item.id)}
      style={({ pressed }) => [styles.card, featured && styles.featured, featured && twoColumns && { flex: 1 }, { opacity: pressed ? 0.75 : 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
      {featured && <LinearGradient pointerEvents="none" accessible={false} colors={theme.visual.heroGradient} style={[StyleSheet.absoluteFill, { borderRadius: 15 }]} />}
      <View style={[styles.icon, { backgroundColor: `${color}18` }]}><Ionicons name={item.icon} color={color} size={28} /></View>
      <View style={styles.copy}>
        <AppText style={styles.title}>{item.title}</AppText>
        <AppText variant="caption" color="muted">{item.description}</AppText>
      </View>
      {!featured && <Ionicons name="chevron-forward" size={19} color={theme.colors.primary} />}
    </Pressable>;
  };
  return <View style={styles.menu} onLayout={event => setMeasured(event.nativeEvent.layout.width)}>
    <View style={styles.brand}><Ionicons name="stats-chart" size={25} color={theme.colors.primary} /><AppText style={styles.brandText}>Finanças em Dia</AppText></View>
    <View style={styles.heading}><AppText variant="title" accessibilityRole="header">Adicionar</AppText><AppText color="muted">O que você deseja registrar?</AppText></View>
    <View style={[styles.featuredRow, !twoColumns && { flexDirection: 'column' }]}>{actions.slice(0, 2).map(item => render(item, true))}</View>
    {actions.slice(2).map(item => render(item))}
  </View>;
}
const styles = StyleSheet.create({
  menu: { gap: 10 }, brand: { flexDirection: 'row', alignItems: 'center', gap: 6 }, brandText: { fontSize: 18, fontWeight: '700' },
  heading: { gap: 2, marginBottom: 4 }, featuredRow: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  card: { minHeight: 80, borderWidth: 1, borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  featured: { minWidth: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  icon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  copy: { flexShrink: 1, minWidth: 0, flexGrow: 1, gap: 3 }, title: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
});
