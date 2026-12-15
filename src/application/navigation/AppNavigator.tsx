import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddTransactionScreen } from '../../presentation/screens/AddTransactionScreen';
import { HomeScreen } from '../../presentation/screens/HomeScreen';
import { ReportsScreen } from '../../presentation/screens/ReportsScreen';
import { SettingsScreen } from '../../presentation/screens/SettingsScreen';
import { TransactionsScreen } from '../../presentation/screens/TransactionsScreen';
import { addTabVisual } from '../../presentation/models/entryPresentation';
import { useAppTheme } from '../../presentation/theme/AppThemeProvider';

export type RootTabParamList = {
  Inicio: undefined;
  Lancamentos: { transactionId?: string } | undefined;
  Adicionar: { shortcut?: 'expense' | 'income' | 'transfer' | 'cards'; duplicateId?: string; cardId?: string; dueDate?: string } | undefined;
  Relatorios: { module?: 'accounts' | 'cards' | 'debts'; cardId?: string; dueDate?: string; debtId?: string; installment?: number } | undefined;
  Ajustes: { module?: 'income' } | undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const iconMap: Record<keyof RootTabParamList, React.ComponentProps<typeof Ionicons>['name']> = {
  Inicio: 'home-outline',
  Lancamentos: 'list-outline',
  Adicionar: 'add-circle-outline',
  Relatorios: 'wallet-outline',
  Ajustes: 'settings-outline',
};

const labelMap: Record<keyof RootTabParamList, string> = {
  Inicio: 'Início',
  Lancamentos: 'Registros',
  Adicionar: 'Adicionar',
  Relatorios: 'Finanças',
  Ajustes: 'Ajustes',
};

export function AppNavigator() {
  const { theme, resolvedMode } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const compactLabels = width / Math.max(1, fontScale) < 410;

  const navigationTheme = {
    ...(resolvedMode === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(resolvedMode === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
      background: theme.colors.background,
      card: theme.colors.surface,
      border: theme.colors.border,
      primary: theme.colors.primary,
      text: theme.colors.text,
    },
  };

  return (
    <NavigationContainer theme={navigationTheme}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: theme.colors.primary,
          tabBarInactiveTintColor: theme.colors.muted,
          tabBarLabel: route.name === 'Adicionar' ? () => null : compactLabels && route.name === 'Lancamentos' ? 'Registros' : labelMap[route.name],
          tabBarAccessibilityLabel: route.name === 'Adicionar' ? 'Adicionar lançamento' : labelMap[route.name],
          tabBarIconStyle: route.name === 'Adicionar' ? { width: addTabVisual.touchSize, height: addTabVisual.touchSize } : undefined,
          tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
          tabBarLabelPosition: 'below-icon',
          tabBarHideOnKeyboard: true,
          tabBarStyle: {
            backgroundColor: theme.colors.surface,
            borderTopColor: theme.colors.border,
            height: 60 + Math.ceil(16 * Math.max(1, fontScale)) + bottom,
            paddingTop: 5,
            borderTopWidth: 1,
            elevation: 0,
          },
          tabBarIcon: ({ color, size, focused }) => (
            <View style={{ width: route.name === 'Adicionar' ? addTabVisual.diameter : 36, height: route.name === 'Adicionar' ? addTabVisual.diameter : 32, borderRadius: route.name === 'Adicionar' ? addTabVisual.diameter / 2 : 10, alignItems: 'center', justifyContent: 'center', backgroundColor: route.name === 'Adicionar' ? (focused ? theme.colors.primaryStrong : theme.colors.primary) : 'transparent' }}>
              {route.name === 'Adicionar' ? (
                <View accessible={false} style={{ width: addTabVisual.iconSize, height: addTabVisual.iconSize, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ position: 'absolute', width: addTabVisual.iconSize * 0.75, height: addTabVisual.strokeWidth, borderRadius: addTabVisual.strokeWidth / 2, backgroundColor: theme.colors.onPrimary }} />
                  <View style={{ position: 'absolute', width: addTabVisual.strokeWidth, height: addTabVisual.iconSize * 0.75, borderRadius: addTabVisual.strokeWidth / 2, backgroundColor: theme.colors.onPrimary }} />
                </View>
              ) : <Ionicons name={focused ? ({ Inicio: 'home', Lancamentos: 'list', Relatorios: 'wallet', Ajustes: 'settings' } as const)[route.name] : iconMap[route.name]} color={color} size={Math.max(size, 26)} />}
            </View>
          ),
        })}
      >
        <Tab.Screen name="Inicio" component={HomeScreen} />
        <Tab.Screen name="Lancamentos" component={TransactionsScreen} />
        <Tab.Screen name="Adicionar" component={AddTransactionScreen} />
        <Tab.Screen name="Relatorios" component={ReportsScreen} />
        <Tab.Screen name="Ajustes" component={SettingsScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
