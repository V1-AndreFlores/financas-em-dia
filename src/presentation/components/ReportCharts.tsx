import type { Category } from '../../domain/entities/Category';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr } from '../../shared/utils/date';
import { categoryChart, groupChartScale, progressPercent, ringSamples, type CategoryAmount, type ChartGroup } from '../models/reportPresentation';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';
import { AppText } from './AppText';

type Series = { label: string; color: string };
const money = (value: number | null) => value === null ? 'Não disponível' : formatCurrency(value);
/** Compact, wrapping value card; callers provide already calculated and formatted values. */
export function ReportMetric({ label, value, color = 'default', preserveValue = false }: { label: string; value: string; color?: 'default' | 'primary' | 'income' | 'expense'; preserveValue?: boolean }) {
  const { theme } = useAppTheme();
  return <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: preserveValue && value.length > 12 ? '100%' : 128, minWidth: 0, gap: 4, padding: 10, borderWidth: 1, borderRadius: designTokens.radius.md, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
    <AppText variant="caption" color="muted">{label}</AppText>
    {preserveValue ? <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator style={{ flexGrow: 0 }} contentContainerStyle={{ alignItems: 'center' }}>
      <AppText variant="subtitle" color={color} numberOfLines={1} style={{ fontVariant: ['tabular-nums'], flexShrink: 0 }}>{value}</AppText>
    </ScrollView> : <AppText variant="subtitle" color={color} style={{ fontVariant: ['tabular-nums'] }}>{value}</AppText>}
  </View>;
}

export function ReportTrend({ groups, series }: { groups: readonly ChartGroup[]; series: readonly Series[] }) {
  const { theme } = useAppTheme();
  const [selected, setSelected] = useState<string>();
  const active = groups.find(group => group.id === selected) ?? groups.at(-1);
  const scale = groupChartScale(groups, 116);
  if (!active) return <AppText color="muted">Sem registros no período.</AppText>;
  return <View style={{ gap: 10 }}>
    <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1, gap: 4, paddingBottom: 4 }}>
      {groups.map((group, i) => <Pressable key={group.id} accessibilityRole="button" accessibilityState={{ selected: active.id === group.id }}
        accessibilityLabel={`${group.label}; ${series.map((s, j) => `${s.label}: ${money(group.values[j] ?? null)}`).join('; ')}`}
        onPress={() => setSelected(group.id)} style={({ pressed }) => ({ minWidth: 52, minHeight: designTokens.control.minHeight, flexGrow: 1, alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4, borderWidth: 1, borderRadius: designTokens.radius.sm, borderColor: active.id === group.id ? theme.colors.primary : theme.colors.border, backgroundColor: active.id === group.id ? theme.colors.accentSurface : theme.colors.surface, opacity: pressed ? 0.75 : 1 })}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', width: '100%', height: scale.above, borderBottomWidth: 1, borderBottomColor: theme.colors.inputBorder, gap: 3 }}>
          {series.map((s, j) => <View key={s.label} style={{ width: 11, height: scale.groups[i]?.[j]?.above ?? 0, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: s.color }} />)}
        </View>
        {scale.below > 0 && <View style={{ flexDirection: 'row', justifyContent: 'center', width: '100%', height: scale.below, gap: 3 }}>
          {series.map((s, j) => <View key={s.label} style={{ width: 11, height: scale.groups[i]?.[j]?.below ?? 0, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: s.color }} />)}
        </View>}
        <AppText variant="caption" color={active.id === group.id ? 'primary' : 'muted'} style={{ fontWeight: active.id === group.id ? '700' : '400', marginTop: 4 }}>{group.label}</AppText>
      </Pressable>)}
    </ScrollView>
    <AppText variant="caption" color="muted">Toque em um ciclo para consultar os valores. Deslize para ver os demais.</AppText>
    <View style={{ gap: 4, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary }}>
      <AppText variant="caption" color="muted">Ciclo selecionado · {isoDateToBr(active.id)} a {isoDateToBr(active.end)}</AppText>
      {series.map((s, j) => <View key={s.label} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>
        <View style={{ height: 10, width: 10, borderRadius: 3, backgroundColor: s.color }} />
        <AppText style={{ flexGrow: 1, flexShrink: 1 }} variant="caption">{s.label}</AppText>
        <AppText variant="caption" style={{ fontWeight: '700', fontVariant: ['tabular-nums'], flexShrink: 1 }}>{money(active.values[j] ?? null)}</AppText>
      </View>)}
    </View>
  </View>;
}

export function CategoryRing({ rows, categories=[] }: { rows: readonly CategoryAmount[]; categories?: readonly Category[] }) {
  const { theme, resolvedMode } = useAppTheme();
  const data = categoryChart(rows);
  if (!data.total) return <AppText variant="caption" color="muted">Sem despesas neste período.</AppText>;
  const palette = resolvedMode === 'dark' ? ['#53C2F1', '#61D9A4', '#F0C575', '#BDACFF', '#FF8585', '#AEC0D0'] : ['#17628F', '#196443', '#A36A13', '#7354B5', '#B13440', '#526577'];
  const colors = data.rows.map(row=>categories.find(c=>c.id===row.id)?.color??palette[row.key]);
  const samples = ringSamples(data.rows.map(row => row.amount));
  return <View style={{ gap: 10 }}>
    <View accessible accessibilityLabel={`Distribuição aproximada das despesas. Total ${formatCurrency(data.total)}`} style={{ alignItems: 'center' }}>
      <View style={{ width: 144, height: 144, borderRadius: 72, overflow: 'hidden', position: 'relative', justifyContent: 'center', alignItems: 'center' }}>
        {data.rows.length === 1 ? <View style={{ position: 'absolute', width: 144, height: 144, borderRadius: 72, borderWidth: 26, borderColor: colors[0] }} /> : <>
          {samples.map((colorIndex, index) => {
            const angle = index / samples.length * Math.PI * 2 - Math.PI / 2;
            // Overlap neighboring tiles to avoid hairline gaps; mask both circular edges.
            return <View key={index} style={{ position: 'absolute', left: 72 + Math.cos(angle) * 58 - 2.8, top: 72 + Math.sin(angle) * 58 - 17, width: 5.6, height: 34, transform: [{ rotate: `${angle * 180 / Math.PI + 90}deg` }], backgroundColor: colors[colorIndex] }} />;
          })}
          <View style={{ position: 'absolute', width: 92, height: 92, borderRadius: 46, backgroundColor: theme.colors.surface }} />
        </>}
        <AppText variant="caption" color="muted">Total</AppText>
      </View>
      <AppText variant="title" style={{ textAlign: 'center' }}>{formatCurrency(data.total)}</AppText>
    </View>
    {data.rows.map(row => <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colors[row.key] }} />
      <AppText variant="caption" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 100 }}>{row.name}</AppText>
      <AppText variant="caption" style={{ fontWeight: '600', flexShrink: 1, fontVariant: ['tabular-nums'] }}>{formatCurrency(row.amount)} · {(row.ratio * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</AppText>
    </View>)}
    <AppText variant="caption" color="muted">Gráfico aproximado; valores da legenda exatos. Fatias muito pequenas podem não aparecer.</AppText>
  </View>;
}

export function ReportProgress({ label, ratio, color }: { label: string; ratio: number; color?: string }) {
  const { theme } = useAppTheme();
  const percent = progressPercent(ratio);
  const text = `${(ratio * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  return <View style={{ gap: 4 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
      <AppText variant="caption" style={{ flexShrink: 1 }}>{label}</AppText>
      <AppText variant="caption" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>{text}</AppText>
    </View>
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.floor(percent), text }}
      style={{ height: 10, borderRadius: 5, borderColor: theme.colors.inputBorder, borderWidth: 1, backgroundColor: theme.colors.surfaceSecondary, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${percent}%`, backgroundColor: color ?? theme.colors.primary }} />
    </View>
  </View>;
}
