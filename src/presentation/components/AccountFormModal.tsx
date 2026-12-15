import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { supportsOverdraft } from '../../domain/services/accountManagement';
import type { Account } from '../../domain/entities/Account';
import {
  brDateToIso,
  getBrDateValidationError,
  isoDateToBr,
  todayIsoDate,
} from '../../shared/utils/date';
import { createId } from '../../shared/utils/createId';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { accountDetailsDraft, accountFormType } from '../models/accountCardPresentation';

interface AccountFormModalProps {
  visible: boolean;
  account: Account | null;
  onRequestClose: () => void;
  onSave: (account: Account) => void;
  saving?: boolean;
  onValidationError: (title: string, message: string) => void;
}

export function AccountFormModal({
  visible,
  account,
  onRequestClose,
  onSave,
  onValidationError,
  saving = false,
}: AccountFormModalProps) {
  const [name, setName] = useState('');
  const type = accountFormType(account);
  const [initialBalanceInCents, setInitialBalanceInCents] = useState(0);
  const [negativeBalance, setNegativeBalance] = useState(false);
  const [overdraftLimit, setOverdraftLimit] = useState(0);
  const [initialBalanceDate, setInitialBalanceDate] = useState(
    isoDateToBr(todayIsoDate()),
  );

  useEffect(() => {
    if (!visible) {
      return;
    }

    setName(account?.name ?? '');
    setInitialBalanceInCents(Math.abs(account?.initialBalanceInCents ?? 0));
    setNegativeBalance((account?.initialBalanceInCents ?? 0) < 0);
    setOverdraftLimit(account?.overdraftLimitInCents ?? 0);
    setInitialBalanceDate(
      isoDateToBr(account?.initialBalanceDate ?? todayIsoDate()),
    );
  }, [account, visible]);

  const dirty = name !== (account?.name ?? '') || initialBalanceInCents !== Math.abs(account?.initialBalanceInCents ?? 0) || negativeBalance !== ((account?.initialBalanceInCents ?? 0)<0) || overdraftLimit !== (account?.overdraftLimitInCents ?? 0) || initialBalanceDate !== isoDateToBr(account?.initialBalanceDate ?? todayIsoDate());
  const close = () => requestDiscard(dirty,onRequestClose,saving);
  const save = () => {
    const normalizedName = name.trim();
    const dateValidationError = getBrDateValidationError(initialBalanceDate);
    const isoDate = account?.initialBalanceDate ?? brDateToIso(initialBalanceDate);

    if (!normalizedName) {
      onValidationError('Nome obrigatório', 'Informe o nome da conta ou carteira.');
      return;
    }

    if (!isoDate || (!account && dateValidationError)) {
      onValidationError(
        'Data inválida',
        dateValidationError ?? 'Informe uma data válida para o saldo inicial.',
      );
      return;
    }

    if (!Number.isSafeInteger(initialBalanceInCents) || !Number.isSafeInteger(overdraftLimit)) {
      onValidationError('Valor inválido', 'Informe um saldo e limite válidos.');
      return;
    }
    const now = new Date().toISOString();

    if (account) {
      onSave(accountDetailsDraft(account, normalizedName, overdraftLimit, now));
      return;
    }

    onSave({
      id: createId('account'),
      name: normalizedName,
      type,
      initialBalanceInCents: negativeBalance ? -initialBalanceInCents : initialBalanceInCents,
      ...(supportsOverdraft(type) && overdraftLimit > 0 ? { overdraftLimitInCents: overdraftLimit } : {}),
      initialBalanceDate: isoDate,
      isDefault: false,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  };

  return (
    <FinancialFormSheet visible={visible} title={type === 'benefit' ? 'Editar carteira de benefícios' : (account ? 'Editar conta' : 'Nova conta')}
      onClose={close} busy={saving} bodyKey={`${visible}-${account?.id ?? type}`} footer={<><AppButton title={type === 'benefit' ? 'Salvar carteira' : 'Salvar conta'} onPress={save} isLoading={saving} fullWidth /><AppButton title="Cancelar" variant="ghost" onPress={close} disabled={saving} fullWidth /></>}>
        <FormTextInput
          label="Nome"
          compact
          maxLength={60}
          onChangeText={setName}
          placeholder={type === 'benefit' ? "Ex.: Vale-alimentação" : "Ex.: Itaú"}
          value={name}
        />

        {!account && <>
        <AppText variant="caption" color="muted">Saldo é</AppText>
        <View style={styles.chips}>
          <FilterChip label="Positivo" selected={!negativeBalance} onPress={() => setNegativeBalance(false)} />
          <FilterChip label="Negativo" selected={negativeBalance} onPress={() => setNegativeBalance(true)} />
        </View>
        <MoneyInput
          label="Saldo inicial"
          compact
          valueInCents={initialBalanceInCents}
          onChangeValue={setInitialBalanceInCents}
        />
        <DateInput
          label="Data do saldo inicial"
          compact
          onChangeText={setInitialBalanceDate}
          value={initialBalanceDate}
        />
        </>}

        {supportsOverdraft(type) && <MoneyInput label="Limite da conta (opcional)" compact valueInCents={overdraftLimit} onChangeValue={setOverdraftLimit} />}
        {account && <AppText variant="caption" color="muted">Para atualizar o saldo da conta, utilize a opção Ajustar saldo.</AppText>}

    </FinancialFormSheet>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
