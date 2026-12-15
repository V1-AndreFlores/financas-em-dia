import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';

interface EmptyStateProps {
  title: string;
  description: string;
}

export function EmptyState({ title, description }: EmptyStateProps) {
  const { theme } = useAppTheme();

  return (
    <View style={styles.container}>
      <View style={[styles.icon, { backgroundColor: theme.colors.accentSurface }]}><Ionicons accessible={false} name="wallet-outline" size={28} color={theme.colors.primary} /></View>
      <AppText accessibilityRole="header" variant="subtitle" style={styles.title}>
        {title}
      </AppText>
      <AppText color="muted" style={styles.description}>
        {description}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
  },
  icon: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  description: {
    marginTop: 6,
    textAlign: 'center',
  },
  title: {
    marginTop: 12,
    textAlign: 'center',
  },
});
