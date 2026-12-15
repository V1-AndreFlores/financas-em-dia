import { StyleSheet, View, type ViewProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useAppTheme } from '../theme/AppThemeProvider';

interface AppCardProps extends ViewProps {
  emphasis?: boolean;
}

export function AppCard({ style, children, emphasis = false, ...props }: AppCardProps) {
  const { theme } = useAppTheme();

  return (
    <View
      {...props}
      style={[
        styles.card,
        {
          backgroundColor: emphasis ? theme.colors.accentSurface : theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
          padding: theme.spacing.md,
        },
        style,
      ]}
    >
      {emphasis && <LinearGradient
        pointerEvents="none"
        accessible={false}
        colors={theme.visual.heroGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.lg - 1 }]}
      />}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,

  },
});
