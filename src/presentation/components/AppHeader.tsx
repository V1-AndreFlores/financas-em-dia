import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
}

export function AppHeader({ title, subtitle }: AppHeaderProps) {
  const { theme } = useAppTheme();

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        {title === 'Finanças em Dia' && <LinearGradient colors={theme.visual.headerIcon} style={styles.brandMark}>
          <Ionicons name="bar-chart" size={24} color={theme.colors.primary} />
        </LinearGradient>}
        <AppText accessibilityRole="header" variant="title" style={styles.title}>{title}</AppText>
      </View>
      {subtitle ? <AppText color="muted" variant="caption" style={styles.subtitle}>{subtitle}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
    paddingVertical: 4,
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { flexShrink: 1 },
  subtitle: {
    marginTop: 4,
  },
});
