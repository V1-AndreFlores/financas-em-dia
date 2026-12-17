import { useCallback, useState, type ComponentProps, type PropsWithChildren, type RefObject } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';

type IconName = ComponentProps<typeof Ionicons>['name'];
export interface ModuleItem<T extends string> {
  id: T;
  title: string;
  icon: IconName;
  description?: string;
  tone?: 'brand';
}

export function useModulePage<T extends string>(beforeClose?: RefObject<(() => boolean) | null>) {
  const [page, setPage] = useState<T | null>(null);
  const close = useCallback(() => { if (beforeClose?.current?.()) return; setPage(null); }, [beforeClose]);
  const discard = useCallback(() => setPage(null), []);
  useFocusEffect(useCallback(() => {
    if (page === null) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => subscription.remove();
  }, [page, close]));
  return { page, open: setPage, close, discard };
}

export function ModuleMenu<T extends string>({ title, items, onSelect }: { title: string; items: readonly ModuleItem<T>[]; onSelect: (id: T) => void }) {
  const { theme } = useAppTheme();
  return <View style={styles.group}>
    <AppText accessibilityRole="header" variant="subtitle">{title}</AppText>
    <AppCard style={{ paddingVertical: 0, paddingHorizontal: 10 }}>
      {items.map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.title} onPress={() => onSelect(item.id)}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.65 : 1, borderTopWidth: index ? 1 : 0, borderTopColor: theme.colors.border }]}>
        <View style={[styles.icon, { backgroundColor: item.tone === 'brand' ? theme.visual.secondarySurface : theme.colors.accentSurface }]}><Ionicons name={item.icon} size={22} color={item.tone === 'brand' ? theme.colors.secondary : theme.colors.primary} /></View>
        {item.description ? <View style={styles.itemCopy}><AppText style={{fontWeight:'600'}}>{item.title}</AppText><AppText variant="caption" color="muted">{item.description}</AppText></View> : <AppText style={styles.label}>{item.title}</AppText>}
        <Ionicons accessible={false} name="chevron-forward" size={20} color={theme.colors.muted} />
      </Pressable>)}
    </AppCard>
  </View>;
}

export function ModuleBack({ onPress, label }: { onPress: () => void; label: string }) {
  const { theme } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.back}>
    <Ionicons accessible={false} name="chevron-back" size={22} color={theme.colors.primary} />
    <AppText color="primary">{label}</AppText>
  </Pressable>;
}

export function DetailDisclosure({ title, children, initiallyExpanded = false }: PropsWithChildren<{ title: string; initiallyExpanded?: boolean }>) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const { theme } = useAppTheme();
  return <View style={styles.group}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
      style={[styles.disclosure, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
      <AppText style={styles.label}>{title}</AppText>
      <Ionicons accessible={false} name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.colors.primary} />
    </Pressable>
    {expanded && <View style={{ marginTop: 8 }}>{children}</View>}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: 8, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 60, paddingVertical: 8 },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemCopy: { flex: 1, minWidth: 0, gap: 2 },
  label: { flex: 1, minWidth: 0, fontWeight: '600' },
  back: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6 },
  disclosure: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: designTokens.radius.md, borderWidth: 1 },
});
