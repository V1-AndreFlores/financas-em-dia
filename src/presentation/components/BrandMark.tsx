import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '../theme/AppThemeProvider';

/** Compact two-tone mark inspired by the existing splash, not a new asset. */
export function BrandMark() {
  const { theme } = useAppTheme();
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.mark}>
    {[10, 19, 25].map((height, index) => <View key={height} style={[styles.bar, {
      height, backgroundColor: index === 2 ? theme.colors.secondary : theme.colors.primary,
    }]} />)}
  </View>;
}

const styles = StyleSheet.create({
  mark: { width: 25, height: 28, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3, flexShrink: 0 },
  bar: { width: 5, borderRadius: 1.5 },
});
