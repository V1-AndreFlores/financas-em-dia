import { hierarchicalChoices } from '../../domain/services/categoryHierarchy';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';

import type { Account } from '../../domain/entities/Account';
import type { Category } from '../../domain/entities/Category';
import type {
  FinancialTransaction,
  TransactionStatus,
  TransactionType,
} from '../../domain/entities/Transaction';
import {
  brDateToIso,
  getBrDateValidationError,
  isoDateToBr,
  todayIsoDate,
} from '../../shared/utils/date';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { FinancialFormSheet } from './FinancialFormSheet';
import { draftChanged } from '../models/dailyExperience';
import { suggestedEntryStatus } from '../models/transactionList';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { EntryOptions } from './EntryOptions';
import { entryPaidLabel } from '../models/entryPresentation';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { ChoiceField } from './ChoiceField';
import { DetailDisclosure } from './ModuleMenu';

interface TransactionFormModalProps {
  visible: boolean;
  transaction: FinancialTransaction | null;
  accounts: Account[];
  categories: Category[];
  onRequestClose: () => void;
  onSave: (transaction: FinancialTransaction) => void;
  onValidationError: (title: string, message: string) => void;
}

export function TransactionFormModal({
  visible,
  transaction,
  accounts,
  categories,
  onRequestClose,
  onSave,
  onValidationError,
}: TransactionFormModalProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [description, setDescription] = useState('');
  const [amountInCents, setAmountInCents] = useState(0);
  const [date, setDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [status, setStatus] = useState<TransactionStatus>('paid');
  const [estimatedAmount, setEstimatedAmount] = useState(false);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!transaction || !visible) {
      return;
    }

    setType(transaction.type);
    setDescription(transaction.description);
    setAmountInCents(transaction.amountInCents);
    setDate(isoDateToBr(transaction.date));
    setCategoryId(transaction.categoryId);
    setAccountId(transaction.accountId);
    setStatus(transaction.status);
    setEstimatedAmount(!!transaction.estimatedAmount);
    setNotes(transaction.notes ?? '');
  }, [transaction, visible]);

  const availableCategories = useMemo(
    () =>
      categories.filter(
        (category) =>
          (category.isActive || category.id === transaction?.categoryId) &&
          (category.type === type || category.type === 'both'),
      ),
    [categories, type, transaction?.categoryId],
  );

  const dirty = !!transaction && (estimatedAmount !== !!transaction.estimatedAmount || draftChanged([transaction.type,transaction.description,transaction.amountInCents,isoDateToBr(transaction.date),transaction.categoryId,transaction.accountId,transaction.status,transaction.notes ?? ''],[type,description,amountInCents,date,categoryId,accountId,status,notes]));
  const close = () => requestDiscard(dirty,onRequestClose);
  const changeDate = (value: string) => { setDate(value); const parsed=brDateToIso(value); if(parsed) setStatus(current=>suggestedEntryStatus(current,parsed,todayIsoDate())); };
  const save = () => {
    if (!transaction) {
      return;
    }

    const normalizedDescription = description.trim();
    const dateValidationError = getBrDateValidationError(date);
    const isoDate = brDateToIso(date);

    if (!normalizedDescription) {
      onValidationError('Descrição obrigatória', 'Informe uma descrição para o lançamento.');
      return;
    }

    if (amountInCents <= 0) {
      onValidationError('Valor inválido', 'Informe um valor maior que zero.');
      return;
    }

    if (dateValidationError || !isoDate) {
      onValidationError(
        'Data inválida',
        dateValidationError ?? 'Informe uma data válida.',
      );
      return;
    }

    if (!availableCategories.some(category => category.id === categoryId) || !accounts.some(account => account.id === accountId && (account.isActive || account.id === transaction?.accountId))) {
      onValidationError(
        'Dados incompletos',
        'Selecione uma categoria e uma conta ou carteira.',
      );
      return;
    }

    if (status !== transaction.status) {
      onValidationError('Confirme a situação', 'Use a opção de confirmação ou marcar como pendente nas ações do lançamento.');
      return;
    }
    onSave({
      ...transaction,
      type,
      description: normalizedDescription,
      amountInCents,
      date: isoDate,
      categoryId,
      accountId,
      status,
      estimatedAmount: status === 'pending' && estimatedAmount ? true : undefined,
      notes: notes.trim() || undefined,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <FinancialFormSheet visible={visible} title="Editar lançamento" busy={false} onClose={close} footer={<><AppButton title="Salvar alterações" onPress={save} fullWidth /><AppButton title="Cancelar" variant="ghost" onPress={close} fullWidth /></>}>
      <AppText color="muted" style={styles.description}>
        Altere os campos desejados. Depois, escolha se deseja aplicar as alterações apenas a este lançamento ou aos pendentes da série.
      </AppText>

        <EntryOptions label="Tipo" value={type} onChange={next => { if (next !== type) { setType(next); setCategoryId(''); } }} options={[
          { id: 'expense', label: 'Despesa', icon: 'arrow-down-outline', tone: 'expense' },
          { id: 'income', label: 'Receita', icon: 'arrow-up-outline', tone: 'income' },
        ]} />

        <FormTextInput
          label="Descrição" leadingIcon="create-outline" compact
          maxLength={80}
          onChangeText={setDescription}
          value={description}
        />
        <MoneyInput
          label="Valor" emphasis tone={type} compact
          valueInCents={amountInCents}
          onChangeValue={setAmountInCents}
        />
        <DateInput leadingIcon="calendar-outline" compact label={transaction?.originalDueDate ? (status === 'paid' ? 'Data efetiva' : 'Data prevista') : 'Data'} editable={!transaction?.originalDueDate || status === 'paid'} onChangeText={changeDate} value={date} />
        {transaction?.originalDueDate && <AppText variant="caption" color="muted">Vencimento original: {isoDateToBr(transaction.originalDueDate)}. {status === 'pending' ? ' Altere a previsão nas ações do lançamento.' : ''}</AppText>}
        {status === 'pending' && <EntryOptions label="Valor informado" value={estimatedAmount ? 'estimated' : 'confirmed'} onChange={value => setEstimatedAmount(value === 'estimated')} options={[
          { id: 'confirmed', label: 'Confirmado' }, { id: 'estimated', label: 'Estimado' },
        ]} />}

        <ChoiceField compact icon="wallet-outline" label="Conta ou carteira" value={accountId}
          options={accounts.filter(account => account.isActive || account.id === transaction?.accountId).map(account => ({ ...account, name: account.isActive ? account.name : `${account.name} (inativa)` }))}
          onChange={setAccountId} />
        <ChoiceField key={type} compact icon="pricetag-outline" label="Categoria" value={categoryId} hierarchical options={hierarchicalChoices(categories,availableCategories)} onChange={setCategoryId} />

        <AppText variant="caption" color="muted">Situação: {status === 'paid' ? entryPaidLabel(type) : type === 'expense' ? 'A pagar' : 'A receber'}. Use as ações do registro para alterá-la.</AppText>

        <DetailDisclosure title="Mais opções">
          <FormTextInput
            label="Observação (opcional)"
            maxLength={250}
            multiline
            numberOfLines={3}
            onChangeText={setNotes}
            style={styles.notes}
            value={notes}
          />

        </DetailDisclosure>
    </FinancialFormSheet>
  );
}

const styles = StyleSheet.create({
  description: {
    marginBottom: 18,
  },
  notes: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
});
