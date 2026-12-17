import { StyleSheet, View } from 'react-native';

import { AppText } from './AppText';
import { BrandMark } from './BrandMark';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
}

export function AppHeader({ title, subtitle }: AppHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        {title === 'Finanças em Dia' && <BrandMark />}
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
  title: { flexShrink: 1, minWidth: 0 },
  subtitle: {
    marginTop: 4,
  },
});
