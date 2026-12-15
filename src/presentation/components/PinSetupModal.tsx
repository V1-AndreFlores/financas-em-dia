import { useEffect, useState } from 'react';

import { AppButton } from './AppButton';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { FormTextInput } from './FormTextInput';

interface PinSetupModalProps {
  visible: boolean;
  onRequestClose: () => void;
  onSave: (pin: string) => Promise<void>;
  onValidationError: (title: string, message: string) => void;
}

export function PinSetupModal({
  visible,
  onRequestClose,
  onSave,
  onValidationError,
}: PinSetupModalProps) {
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setPin('');
      setConfirmation('');
    }
  }, [visible]);

  const save = async () => {
    if (isSaving) return;
    if (!/^\d{4,6}$/.test(pin)) {
      onValidationError(
        'PIN inválido',
        'O PIN deve possuir entre 4 e 6 números.',
      );
      return;
    }

    if (pin !== confirmation) {
      onValidationError(
        'Confirmação diferente',
        'Os dois campos de PIN devem ser iguais.',
      );
      return;
    }

    setIsSaving(true);

    try {
      await onSave(pin);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FinancialFormSheet visible={visible} title="Configurar PIN" busy={isSaving} onClose={onRequestClose}>
      <AppText color="muted">Use de 4 a 6 números. O PIN será solicitado ao abrir ou retornar ao aplicativo.</AppText>
      <FormTextInput
        label="Novo PIN"
        keyboardType="number-pad"
        maxLength={6}
        editable={!isSaving}
        onChangeText={(value) => setPin(value.replace(/\D/g, ''))}
        placeholder="••••"
        secureTextEntry
        value={pin}
      />
      <FormTextInput
        label="Confirmar PIN"
        keyboardType="number-pad"
        maxLength={6}
        editable={!isSaving}
        onChangeText={(value) => setConfirmation(value.replace(/\D/g, ''))}
        onSubmitEditing={() => void save()}
        placeholder="••••"
        secureTextEntry
        value={confirmation}
      />

      <AppButton
        title="Ativar PIN"
        isLoading={isSaving}
        onPress={() => void save()}
        fullWidth
      />
      <AppButton
        title="Cancelar"
        variant="ghost"
        onPress={onRequestClose}
        disabled={isSaving}
        fullWidth
      />
    </FinancialFormSheet>
  );
}
