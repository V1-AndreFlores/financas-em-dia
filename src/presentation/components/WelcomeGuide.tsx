import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { AppButton } from './AppButton';

const GUIDE_KEY = '@financas-em-dia/welcome-guide-seen-v1';

/** Optional first-use help, stored only on this device, outside financial backups. */
export function WelcomeGuide({ onAccounts, onAdd }: { onAccounts: () => void; onAdd: () => void }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(GUIDE_KEY).then(value => { if (active && value !== '1') setVisible(true); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const dismiss = (next?: () => void) => {
    setVisible(false);
    void AsyncStorage.setItem(GUIDE_KEY, '1').catch(() => undefined);
    next?.();
  };
  if (!visible) return null;
  return <AppCard style={{gap:10}}>
    <AppText variant="subtitle" accessibilityRole="header">Bem-vindo ao Finanças em Dia</AppText>
    <AppText color="muted">Comece conferindo suas contas e o saldo de hoje. Depois, registre o que recebe e o que paga. Você pode explorar sem cadastrar nada.</AppText>
    <AppButton title="Configurar minhas contas" onPress={() => dismiss(onAccounts)} fullWidth />
    <AppButton title="Adicionar meu primeiro lançamento" variant="secondary" onPress={() => dismiss(onAdd)} fullWidth />
    <AppButton title="Explorar primeiro" variant="ghost" onPress={() => dismiss()} fullWidth />
  </AppCard>;
}
