import { Alert, Platform } from 'react-native';

/** Keep native Back, the header and Cancel consistent. No persistence is performed. */
export function requestDiscard(dirty: boolean, close: () => void, busy = false): void {
  if (busy) return;
  if (!dirty) { close(); return; }
  const message = 'Você tem alterações não salvas. Deseja sair sem salvar?';
  if (Platform.OS === 'web') {
    if (typeof globalThis.confirm === 'function' && globalThis.confirm(message)) close();
    return;
  }
  Alert.alert('Alterações não salvas', message, [
    { text: 'Continuar editando', style: 'cancel' },
    { text: 'Descartar alterações', style: 'destructive', onPress: close },
  ], { cancelable: true });
}
