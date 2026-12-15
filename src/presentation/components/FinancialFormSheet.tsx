import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from './AppModal';
import { AppText } from './AppText';
import { KeyboardAwareScrollView } from './KeyboardAwareScrollView';
import { useAppTheme } from '../theme/AppThemeProvider';
import { shouldScrollFormActions } from '../models/dailyExperience';
import { designTokens } from '../theme/designTokens';

/** Keep the title and optional controls outside the bounded scroll viewport. */
export function FinancialFormSheet({ visible, title, onClose, busy, bodyKey, onRequestClose, headerContent, footer, fillHeight = false, inlineActions = false, children }: PropsWithChildren<{
  visible: boolean; title: string; onClose: () => void; busy: boolean; bodyKey?: string;
  headerContent?: ReactNode; footer?: ReactNode; fillHeight?: boolean; inlineActions?: boolean;
  /** Optional native dismissal handler, e.g. revoke pending PDF authorization on Back. */
  onRequestClose?: () => void;
}>) {
  const { theme } = useAppTheme();
  const {height,fontScale} = useWindowDimensions();
  const inline = inlineActions || shouldScrollFormActions(height,fontScale);
  const header = <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
      <AppText accessibilityRole="header" variant="title" style={styles.title}>{title}</AppText>
      <Pressable accessibilityRole="button" accessibilityLabel={`Fechar ${title}`} accessibilityState={{ disabled: busy }}
        disabled={busy} onPress={() => { if (!busy) (onRequestClose ?? onClose)(); }} style={styles.close}>
        <Ionicons accessible={false} name="close-outline" size={26} color={theme.colors.primary}/>
      </Pressable>
    </View>;
  const controls = headerContent != null ? <View style={styles.fixedControls}>{headerContent}</View> : null;
  const actions = footer != null ? <View style={[styles.footer, {borderTopColor: theme.colors.border}]}>{footer}</View> : null;
  return <AppModal visible={visible} onRequestClose={onRequestClose ?? (() => { if (!busy) onClose(); })} presentation="bottom" dismissOnBackdropPress={false}
    contentStyle={fillHeight ? {...styles.sheet, height: '92%'} : styles.sheet}>
    {!inline && header}
    {!inline && controls}
    <KeyboardAwareScrollView key={inline ? undefined : bodyKey} style={[styles.scroll, fillHeight && styles.fillScroll]} contentContainerStyle={styles.body} showsVerticalScrollIndicator>
      {inline && header}
      {inline && controls}
      {children}
      {inline && actions}
    </KeyboardAwareScrollView>
    {!inline && actions}
  </AppModal>;
}

const styles = StyleSheet.create({
  sheet: { maxHeight: '92%', flexShrink: 1, minHeight: 0, overflow: 'hidden', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
  title: { flex: 1, minWidth: 0 },
  close: { width: designTokens.control.minHeight, minHeight: designTokens.control.minHeight, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexShrink: 1, flexGrow: 0, minHeight: 0 },
  fillScroll: { flexGrow: 1 },
  fixedControls: { flexShrink: 0, paddingTop: 12, gap: 4 },
  footer: { flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 8 },
  body: { paddingTop: 12, paddingBottom: 8, gap: 8 },
});
