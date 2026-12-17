import type { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardAwareScrollView } from './KeyboardAwareScrollView';
import { useAppTheme } from '../theme/AppThemeProvider';
import { screenHorizontalPadding } from '../theme/designTokens';

interface AppScreenProps extends PropsWithChildren {
  scrollable?: boolean;
  footer?: ReactNode;
  contentContainerStyle?: ViewStyle;
  scrollViewProps?: Omit<ScrollViewProps, 'contentContainerStyle'>;
}

export function AppScreen({
  children,
  scrollable = true,
  contentContainerStyle,
  scrollViewProps,
  footer,
}: AppScreenProps) {
  const { theme } = useAppTheme();
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const paddingHorizontal = screenHorizontalPadding(width - left - right);

  const contentStyle = [
    styles.content,
    {
      paddingHorizontal,
      paddingBottom: theme.spacing.xl,
    },
    contentContainerStyle,
  ];

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
    >
      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : Platform.OS === 'android'
              ? 'height'
              : undefined
        }
        style={styles.keyboardAvoider}
      >
        {scrollable ? (
          <KeyboardAwareScrollView
            showsVerticalScrollIndicator={false}
            {...scrollViewProps}
            contentContainerStyle={contentStyle}
          >
            {children}
          </KeyboardAwareScrollView>
        ) : (
          <View style={contentStyle}>{children}</View>
        )}
        {footer != null && <View style={{paddingHorizontal, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border, backgroundColor: theme.colors.surface}}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardAvoider: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingTop: 8,
  },
});
