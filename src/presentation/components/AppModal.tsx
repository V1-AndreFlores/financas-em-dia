import {
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/AppThemeProvider';

export type AppModalPresentation = 'center' | 'bottom';

interface AppModalProps extends PropsWithChildren {
  visible: boolean;
  onRequestClose: () => void;
  presentation?: AppModalPresentation;
  dismissOnBackdropPress?: boolean;
  contentStyle?: ViewStyle;
  maxWidth?: number;
}

const OPEN_DURATION = 220;
const CLOSE_DURATION = 170;

export function AppModal({
  children,
  visible,
  onRequestClose,
  presentation = 'center',
  dismissOnBackdropPress = true,
  contentStyle,
  maxWidth = 440,
}: AppModalProps) {
  const { theme } = useAppTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(0)).current;
  const [isRendered, setIsRendered] = useState(visible);
  const [reduceMotion,setReduceMotion] = useState(false);
  useEffect(()=>{
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setReduceMotion(value);}).catch(()=>undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged',setReduceMotion);
    return ()=>{active=false;subscription?.remove();};
  },[]);

  useEffect(() => {
    progress.stopAnimation();
    if (reduceMotion) { progress.setValue(visible ? 1 : 0); setIsRendered(visible); return; }

    if (visible) {
      setIsRendered(true);
      progress.setValue(0);

      const frame = requestAnimationFrame(() => {
        Animated.timing(progress, {
          toValue: 1,
          duration: OPEN_DURATION,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      });

      return () => { cancelAnimationFrame(frame); progress.stopAnimation(); };
    }

    if (!isRendered) {
      return;
    }

    Animated.timing(progress, {
      toValue: 0,
      duration: CLOSE_DURATION,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setIsRendered(false);
      }
    });
    return ()=>progress.stopAnimation();
  }, [isRendered, progress, visible, reduceMotion]);

  if (!isRendered) {
    return null;
  }

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: presentation === 'bottom' ? [48, 0] : [14, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: presentation === 'bottom' ? [1, 1] : [0.96, 1],
  });
  const availableWidth = Math.max(1, Math.min(width - 24 - insets.left - insets.right, maxWidth));

  return (
    <Modal
      animationType="none"
      hardwareAccelerated
      onRequestClose={onRequestClose}
      statusBarTranslucent
      transparent
      visible={isRendered}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.backdrop,
          {
            opacity: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 0.72],
            }),
          },
        ]}
      />

      <Pressable
        accessible={false}
        importantForAccessibility="no"
        disabled={!dismissOnBackdropPress}
        onPress={dismissOnBackdropPress ? onRequestClose : undefined}
        style={StyleSheet.absoluteFill}
      />

      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : Platform.OS === 'android'
              ? 'height'
              : undefined
        }
        pointerEvents="box-none"
        style={styles.keyboardAvoider}
      >
        <Animated.View
          accessibilityViewIsModal
          pointerEvents="box-none"
          style={[
            styles.modalHost,
            presentation === 'bottom' ? styles.bottomHost : styles.centerHost,
            {
              paddingTop: Math.max(12, insets.top),
              paddingBottom: Math.max(12, insets.bottom),
              paddingLeft: 12 + insets.left,
              paddingRight: 12 + insets.right,
              opacity: progress,
              transform: [{ translateY }, { scale }],
            },
          ]}
        >
          <View
            accessible={false}
            accessibilityViewIsModal={true}
            style={[
              styles.content,
              presentation === 'bottom'
                ? styles.bottomContent
                : styles.centerContent,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                shadowColor: theme.colors.shadow,
                width: availableWidth,
              },
              contentStyle,
            ]}
          >
            {children}
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: '#000000',
  },
  keyboardAvoider: {
    flex: 1,
  },
  modalHost: {
    flex: 1,
    paddingHorizontal: 12,
  },
  centerHost: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomHost: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 12,
  },
  content: {
    borderWidth: 1,
    elevation: 18,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
  },
  centerContent: {
    borderRadius: 24,
  },
  bottomContent: {
    borderRadius: 24,
  },
});
