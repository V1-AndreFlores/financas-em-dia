import { hasMatchingIncomeCredit } from '../../domain/services/incomeReview';
import { hierarchicalChoices } from '../../domain/services/categoryHierarchy';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../application/navigation/AppNavigator';
import { commitTransfer } from '../../application/store';
import type { TransferOperation } from '../../domain/services/transferManagement';
import { StyleSheet, View } from 'react-native';

import { useAppDispatch, useAppSelector } from '../../application/store/hooks';
import type {
  RecurrenceFrequency,
  TransactionEntryMode,
  TransactionStatus,
  TransactionType,
} from '../../domain/entities/Transaction';
import { transactionsAdded } from '../../features/transactions/transactionsSlice';
import {
  brDateToIso,
  isoDateToBr,
  todayIsoDate,
} from '../../shared/utils/date';
import {
  createInstallmentTransactions,
  createOpenEndedRecurringTransactions,
  createRecurringTransactions,
  createSingleTransaction,
  monthEndOccurrence,
} from '../../shared/utils/transactionSeries';
import { CardQuickEntry } from '../components/CardQuickEntry';
import { DebtsSection } from '../components/DebtsSection';
import { AppButton } from '../components/AppButton';
import { AppCard } from '../components/AppCard';
import { duplicateEntryDraft, draftChanged, entryFieldErrors, type DuplicateDraft } from '../models/dailyExperience';
import { requestDiscard } from '../components/discardChanges';
import { AppDialog } from '../components/AppDialog';
import { AppHeader } from '../components/AppHeader';
import { AppScreen } from '../components/AppScreen';
import { AppText } from '../components/AppText';
import { DateInput } from '../components/DateInput';
import { EntryOptions } from '../components/EntryOptions';
import { AddEntryMenu, type AddShortcut } from '../components/AddEntryMenu';
import { entryPaidLabel } from '../models/entryPresentation';
import { FormTextInput } from '../components/FormTextInput';
import { MoneyInput } from '../components/MoneyInput';
import { canSaveEntryStatus, resolveChoiceId, suggestEntryAccount, suggestedEntryStatus, suggestHistoricalCategory } from '../models/transactionList';
import { ChoiceField } from '../components/ChoiceField';
import { DetailDisclosure, ModuleBack, useModulePage } from '../components/ModuleMenu';
import { TransferFormModal, type TransferSession } from '../components/TransferFormModal';

interface FeedbackDialogState {
  title: string;
  message: string;
  actionTitle?: string;
  confirmDistinctIncome?: boolean;
}

const frequencyLabels: Record<RecurrenceFrequency, string> = {
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
  yearly: 'Anual',
};

type EntryPage = TransactionType | 'cards' | 'debts';
export function AddTransactionScreen({ navigation, route }: BottomTabScreenProps<RootTabParamList, 'Adicionar'>) {
  const closeGuard = useRef<(() => boolean) | null>(null);
  const { page, open, close, discard } = useModulePage<EntryPage>(closeGuard);
  const [cardTarget, setCardTarget] = useState<{cardId?:string;dueDate?:string}>({});
  const [duplicate, setDuplicate] = useState<DuplicateDraft | null>(null);
  const accounts = useAppSelector(state => state.accounts.items);
  const items = useAppSelector(state => state.transactions.items);
  const [transfer, setTransfer] = useState<TransferSession | null>(null);
  const [shortcutNotice, setShortcutNotice] = useState<string | null>(null);
  const focused = useIsFocused();
  const [transferFeedback, setTransferFeedback] = useState<string | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (feedbackTimer.current) clearTimeout(feedbackTimer.current); }, []);
  const select = (id: AddShortcut) => {
    if (id === 'expense' || id === 'income') { setDuplicate(null); open(id); }
    else if (id === 'transfer') setTransfer({ items, accounts });
    else if (id === 'cards') { setCardTarget({}); open('cards'); }
    else open('debts');
  };
  // Consume one navigation request, without discarding a form already in progress.
  const shortcut = route.params?.shortcut;
  const duplicateId = route.params?.duplicateId;
  const cardId = route.params?.cardId;
  const dueDate = route.params?.dueDate;
  const consumedShortcut = useRef(false);
  useEffect(() => {
    if (!shortcut && !duplicateId) { consumedShortcut.current = false; return; }
    if (!focused || consumedShortcut.current) return;
    consumedShortcut.current = true;
    navigation.setParams({ shortcut: undefined, duplicateId: undefined, cardId: undefined, dueDate: undefined });
    if (page !== null || transfer !== null) {
      setShortcutNotice('Finalize o cadastro atual ou volte ao menu Adicionar antes de iniciar outra operação.');
      return;
    }
    if (duplicateId) {
      const source = items.find(item => item.id === duplicateId);
      const draft = source && duplicateEntryDraft(source);
      if (draft) { setDuplicate(draft); open(draft.type); }
      else setShortcutNotice('O lançamento original não está mais disponível para cópia.');
      return;
    }
    setDuplicate(null);
    if (shortcut === 'transfer') setTransfer({ items, accounts });
    else if (shortcut === 'cards') { setCardTarget({cardId,dueDate}); open('cards'); }
    else if (shortcut) open(shortcut);
  }, [focused, shortcut, duplicateId, cardId, dueDate, navigation, page, transfer, items, accounts, open]);
  const confirm = async (operation: TransferOperation) => {
    if (!transfer) return;
    const result = await commitTransfer(operation, transfer.items, transfer.accounts);
    setTransfer(null);
    feedbackTimer.current = setTimeout(() => {
      setTransferFeedback(result.warnings ? 'Transferência salva. Os lembretes não puderam ser sincronizados.' : 'As duas contas foram atualizadas.');
      feedbackTimer.current = null;
    }, 190);
  };
  return <>
    {page === 'cards' ? <AppScreen><ModuleBack label="Voltar a Adicionar" onPress={close}/><AppHeader title="Cartão de crédito"/><CardQuickEntry initialCardId={cardTarget.cardId} initialDueDate={cardTarget.dueDate} onManage={() => { close(); navigation.navigate('Relatorios', { module: 'cards' }); }}/></AppScreen> : page === 'debts' ? <AppScreen><ModuleBack label="Voltar a Adicionar" onPress={close}/><AppHeader title="Nova dívida ou empréstimo"/><DebtsSection quickEntry onManage={() => { close(); navigation.navigate('Relatorios', { module: 'debts' }); }}/></AppScreen> : page ? <EntryForm key={page} initialType={page} duplicate={duplicate} closeGuard={closeGuard} onBack={close} onDiscard={discard} /> : <AppScreen>
      <AddEntryMenu onSelect={select} />
    </AppScreen>}
    {transfer && <TransferFormModal session={transfer} onClose={() => setTransfer(null)} onCommit={confirm} />}
    <AppDialog visible={shortcutNotice !== null} title="Novo lançamento" message={shortcutNotice ?? ''} onRequestClose={() => setShortcutNotice(null)} actions={[{title: 'Entendi', onPress: () => setShortcutNotice(null)}]} />
    <AppDialog visible={transferFeedback !== null} title="Transferência concluída" message={transferFeedback ?? ''}
      onRequestClose={() => setTransferFeedback(null)} actions={[{ title: 'Continuar', onPress: () => setTransferFeedback(null) }]} />
  </>;
}

function EntryForm({ initialType, duplicate, closeGuard, onBack, onDiscard }: { initialType: TransactionType; duplicate: DuplicateDraft | null; closeGuard: React.RefObject<(() => boolean) | null>; onBack: () => void; onDiscard: () => void }) {
  const dispatch = useAppDispatch();
  const accountItems = useAppSelector((state) => state.accounts.items);
  const categoryItems = useAppSelector((state) => state.categories.items);
  const transactions = useAppSelector(state => state.transactions.items);
  const incomeRecords = useAppSelector(state => state.income.items);

  const accounts = useMemo(
    () => accountItems.filter((account) => account.isActive),
    [accountItems],
  );

  const [entryMode, setEntryMode] = useState<TransactionEntryMode>('single');
  const [type, setType] = useState<TransactionType>(initialType);
  const [description, setDescription] = useState(duplicate?.description ?? '');
  const [amountInCents, setAmountInCents] = useState(duplicate?.amountInCents ?? 0);
  const [date, setDate] = useState(isoDateToBr(todayIsoDate()));
  const [categoryId, setCategoryId] = useState(duplicate?.categoryId ?? '');
  const [accountId, setAccountId] = useState(() => suggestEntryAccount(duplicate?.accountId ?? '', accounts));
  const [estimatedAmount, setEstimatedAmount] = useState(false);
  const [status, setStatus] = useState<TransactionStatus>(duplicate ? 'pending' : 'paid');
  const [notes, setNotes] = useState(duplicate?.notes ?? '');
  const [recurrenceFrequency, setRecurrenceFrequency] =
    useState<RecurrenceFrequency>('monthly');
  const [monthlyTiming, setMonthlyTiming] = useState<'fixed' | 'monthEnd'>('fixed');
  const [recurrenceEndMode, setRecurrenceEndMode] = useState<'unlimited' | 'limited'>(
    'unlimited',
  );
  const [occurrenceCount, setOccurrenceCount] = useState('12');
  const [totalInstallments, setTotalInstallments] = useState('10');
  const [startingInstallment, setStartingInstallment] = useState('1');
  const [showErrors,setShowErrors] = useState(false);
  const [feedbackDialog, setFeedbackDialog] =
    useState<FeedbackDialogState | null>(null);

  const availableCategories = useMemo(
    () =>
      categoryItems.filter(
        (category) =>
          category.isActive &&
          (category.type === type || category.type === 'both'),
      ),
    [categoryItems, type],
  );

  useEffect(() => {
    setAccountId((currentAccountId) =>
      suggestEntryAccount(currentAccountId, accounts),
    );
  }, [accounts]);

  useEffect(() => {
    setCategoryId((currentCategoryId) =>
      resolveChoiceId(currentCategoryId, availableCategories),
    );
  }, [availableCategories]);

  const cleanType = useRef(initialType);
  const [selectionEdited, setSelectionEdited] = useState(false);
  const [formEdited, setFormEdited] = useState(!!duplicate);
  const dirty = estimatedAmount || formEdited || selectionEdited || draftChanged([cleanType.current,'',0,isoDateToBr(todayIsoDate()),'paid','single','','monthly','fixed','unlimited','12','10','1'], [type,description,amountInCents,date,status,entryMode,notes,recurrenceFrequency,monthlyTiming,recurrenceEndMode,occurrenceCount,totalInstallments,startingInstallment]);
  useEffect(() => {
    const guard = () => { if (!dirty) return false; requestDiscard(true, onDiscard); return true; };
    closeGuard.current = guard;
    return () => { if (closeGuard.current === guard) closeGuard.current = null; };
  }, [dirty, closeGuard, onDiscard]);
  const fieldErrors = entryFieldErrors({description,amountInCents,date,accountId,categoryId},accounts.map(a=>a.id),availableCategories.map(c=>c.id));
  const suggestedCategory = !categoryId ? suggestHistoricalCategory(description,type,transactions,availableCategories,todayIsoDate()) : undefined;
  const changeDate = (value: string) => {
    setDate(value);
    const parsed = brDateToIso(value);
    if (parsed) setStatus(current => suggestedEntryStatus(current, parsed, todayIsoDate()));
  };
  const changeType = (nextType: TransactionType) => {
    setType(nextType);
    setCategoryId('');
  };

  const resetForm = () => {
    const nextCategoryId = resolveChoiceId('', availableCategories);
    const nextAccountId = suggestEntryAccount(accountId, accounts);

    setShowErrors(false);
    cleanType.current = type;
    setFormEdited(false); setSelectionEdited(false);
    setEntryMode('single');
    setDescription('');
    setAmountInCents(0);
    setDate(isoDateToBr(todayIsoDate()));
    setCategoryId(nextCategoryId);
    setAccountId(nextAccountId);
    setStatus('paid');
    setEstimatedAmount(false);
    setNotes('');
    setRecurrenceFrequency('monthly');
    setMonthlyTiming('fixed');
    setRecurrenceEndMode('unlimited');
    setOccurrenceCount('12');
    setTotalInstallments('10');
    setStartingInstallment('1');
  };

  const save = (confirmDistinctIncome = false) => {
    const normalizedDescription = description.trim();
    const isoDate = brDateToIso(date);
    if (Object.values(fieldErrors).some(Boolean) || !isoDate) { setShowErrors(true); return; }

    if (!canSaveEntryStatus(status, isoDate, todayIsoDate())) {
      setFeedbackDialog({
        title: 'Data futura',
        message: 'Selecione A pagar ou A receber para uma data futura, ou informe a data em que ocorreu.',
        actionTitle: 'Corrigir',
      });
      return;
    }

    const monthEnd = entryMode === 'recurring' && recurrenceFrequency === 'monthly' && monthlyTiming === 'monthEnd';
    if (monthEnd && isoDate !== monthEndOccurrence(isoDate)) {
      setFeedbackDialog({ title: 'Data inicial inválida', message: 'Para repetir no último dia do mês, informe o último dia do mês na data inicial.', actionTitle: 'Corrigir' });
      return;
    }
    const baseInput = {
      type,
      description: normalizedDescription,
      amountInCents,
      date: isoDate,
      categoryId,
      accountId,
      status,
      ...(estimatedAmount && (status === 'pending' || entryMode !== 'single') ? { estimatedAmount: true as const } : {}),
      notes: notes.trim() || undefined,
    };

    let generated;

    if (entryMode === 'recurring') {
      if (recurrenceEndMode === 'unlimited') {
        generated = createOpenEndedRecurringTransactions(
          baseInput,
          recurrenceFrequency,
          monthEnd,
        );
      } else {
        const count = Number(occurrenceCount);

        if (!Number.isInteger(count) || count < 2 || count > 60) {
          setFeedbackDialog({
            title: 'Quantidade inválida',
            message: 'Informe de 2 a 60 ocorrências para o lançamento recorrente.',
            actionTitle: 'Corrigir',
          });
          return;
        }

        generated = createRecurringTransactions(
          baseInput,
          recurrenceFrequency,
          count,
          monthEnd,
        );
      }
    } else if (entryMode === 'installment') {
      const total = Number(totalInstallments);
      const start = Number(startingInstallment);

      if (!Number.isInteger(total) || total < 2 || total > 120) {
        setFeedbackDialog({
          title: 'Parcelamento inválido',
          message: 'Informe um total entre 2 e 120 parcelas.',
          actionTitle: 'Corrigir',
        });
        return;
      }

      if (!Number.isInteger(start) || start < 1 || start > total) {
        setFeedbackDialog({
          title: 'Parcela inicial inválida',
          message: 'A parcela inicial deve estar entre 1 e o total do parcelamento.',
          actionTitle: 'Corrigir',
        });
        return;
      }

      generated = createInstallmentTransactions(baseInput, total, start);
    } else {
      generated = [createSingleTransaction(baseInput)];
    }

    if (type === 'income' && !confirmDistinctIncome && hasMatchingIncomeCredit(generated, transactions, incomeRecords)) {
      setFeedbackDialog({ title: 'Possível receita duplicada', message: 'Já existe uma receita com a mesma conta, data e valor. Se for o mesmo recebimento, ajuste o registro existente. Continue somente se forem créditos diferentes.', actionTitle: 'Voltar e conferir', confirmDistinctIncome: true });
      return;
    }
    dispatch(transactionsAdded(generated));
    resetForm();

    const message =
      entryMode === 'single'
        ? 'O lançamento foi registrado no dispositivo.'
        : entryMode === 'recurring'
          ? recurrenceEndMode === 'unlimited'
            ? `${generated.length} ocorrências iniciais foram criadas. Novas ocorrências serão geradas automaticamente ao avançar para ciclos futuros.`
            : `${generated.length} ocorrências foram criadas. Cada uma pode ser editada separadamente.`
          : `${generated.length} parcelas foram criadas a partir da parcela ${startingInstallment}/${totalInstallments}.`;

    setFeedbackDialog({
      title: type === 'expense' ? 'Despesa registrada' : 'Receita registrada',
      message,
      actionTitle: 'Continuar',
    });
  };

  return (
    <>
      <AppScreen footer={<AppButton title={type === 'expense' ? 'Salvar despesa' : 'Salvar receita'} onPress={() => save()} fullWidth />}>
        <ModuleBack label="Voltar a Adicionar" onPress={onBack} />
        <AppHeader title={type === 'expense' ? 'Nova despesa' : 'Nova receita'} />
        {formEdited && duplicate && <AppText variant="caption" color="muted">Cópia independente. Confira a data, o valor e a situação antes de salvar.</AppText>}
        <EntryOptions label="Tipo" value={type} onChange={next => { if (next !== type) changeType(next); }} options={[
          { id: 'expense', label: 'Despesa', icon: 'arrow-down-outline', tone: 'expense' },
          { id: 'income', label: 'Receita', icon: 'arrow-up-outline', tone: 'income' },
        ]} />
        <AppCard style={styles.formCard}>
          {showErrors && Object.values(fieldErrors).some(Boolean) && <AppText color="expense" accessibilityLiveRegion="polite">Confira os campos destacados antes de salvar.</AppText>}
          <MoneyInput
            label={entryMode === 'installment' ? 'Valor de cada parcela' : type === 'income' ? 'Valor a receber (líquido)' : 'Valor'}
            errorMessage={showErrors?fieldErrors.amount:undefined}
            emphasis tone={type} compact
            valueInCents={amountInCents}
            onChangeValue={setAmountInCents}
          />

          <FormTextInput
            label="Descrição" errorMessage={showErrors?fieldErrors.description:undefined}
            leadingIcon="create-outline" compact
            maxLength={80}
            onChangeText={setDescription}
            placeholder={type === 'expense' ? 'Ex.: Conta de energia' : 'Ex.: Salário'}
            value={description}
          />

          <DateInput
            label={entryMode === 'installment' ? 'Data da parcela inicial' : 'Data'}
            leadingIcon="calendar-outline" compact errorMessage={showErrors?fieldErrors.date:undefined}
            onChangeText={changeDate}
            value={date}
          />

          <ChoiceField compact icon="wallet-outline" label="Conta ou carteira" errorMessage={showErrors?fieldErrors.account:undefined} value={accountId} options={accounts} onChange={id => {setSelectionEdited(true);setAccountId(id);}} />
          <ChoiceField key={type} compact icon="pricetag-outline" label="Categoria" errorMessage={showErrors?fieldErrors.category:undefined} value={categoryId} hierarchical createCategoryType={type} options={hierarchicalChoices(categoryItems,availableCategories)} onChange={id => {setSelectionEdited(true);setCategoryId(id);}} />
          {suggestedCategory && <AppButton title={`Usar categoria anterior: ${availableCategories.find(c=>c.id===suggestedCategory)?.name}`} variant="ghost" onPress={()=>{setSelectionEdited(true);setCategoryId(suggestedCategory);}} />}
          <EntryOptions label={entryMode === 'single' ? 'Situação' : 'Situação da primeira ocorrência'} value={status} onChange={next => setStatus(suggestedEntryStatus(next, brDateToIso(date) ?? todayIsoDate(), todayIsoDate()))} options={[
            { id: 'paid', label: entryPaidLabel(type), icon: 'checkmark-circle-outline', tone: 'income' },
            { id: 'pending', label: type === 'expense' ? 'A pagar' : 'A receber', icon: 'time-outline' },
          ]} />

          {(status === 'pending' || entryMode !== 'single') && <EntryOptions label="Valor informado" value={estimatedAmount ? 'estimated' : 'confirmed'} onChange={value => setEstimatedAmount(value === 'estimated')} options={[
            { id: 'confirmed', label: 'Confirmado' }, { id: 'estimated', label: 'Estimado' },
          ]} />}
          {brDateToIso(date) && brDateToIso(date)! > todayIsoDate() && <AppText variant="caption" color="muted">Uma data futura fica pendente até você confirmar o {type === 'expense' ? 'pagamento' : 'recebimento'}.</AppText>}
          <DetailDisclosure title={entryMode === 'single' ? 'Mais opções (repetição e observações)' : entryMode === 'recurring' ? 'Repete · editar opções' : 'Parcelado · editar opções'}>
          <EntryOptions label="Repetição" value={entryMode} onChange={setEntryMode} columns={3} options={[
            { id: 'single', label: 'Não repetir' },
            { id: 'recurring', label: 'Repetir' },
            { id: 'installment', label: 'Parcelado' },
          ]} />
          {entryMode === 'recurring' ? (
            <>
              <EntryOptions label="Repetir a cada" value={recurrenceFrequency} onChange={setRecurrenceFrequency}
                options={(Object.keys(frequencyLabels) as RecurrenceFrequency[]).map(id => ({ id, label: frequencyLabels[id] }))} />
              {recurrenceFrequency === 'monthly' && <EntryOptions label="Dia do mês" value={monthlyTiming} onChange={value => {
                  setMonthlyTiming(value);
                  const parsed = brDateToIso(date);
                  if (value === 'monthEnd' && parsed) changeDate(isoDateToBr(monthEndOccurrence(parsed)));
                }} minimumWidth={132} options={[
                { id: 'fixed', label: 'Dia da data inicial' },
                { id: 'monthEnd', label: 'Último dia do mês' },
              ]} />}
              <EntryOptions label="Até quando?" value={recurrenceEndMode} onChange={setRecurrenceEndMode} minimumWidth={132} options={[
                { id: 'unlimited', label: 'Sem data de término' },
                { id: 'limited', label: 'Quantidade definida' },
              ]} />
              {recurrenceEndMode === 'limited' ? (
                <FormTextInput
                  label="Quantidade de lançamentos" compact
                  keyboardType="number-pad"
                  maxLength={2}
                  onChangeText={(value) =>
                    setOccurrenceCount(value.replace(/\D/g, ''))
                  }
                  placeholder="12"
                  value={occurrenceCount}
                />
              ) : (
                <AppText variant="caption" color="muted" style={styles.help}>
                  Repete automaticamente nos próximos períodos.
                </AppText>
              )}
            </>
          ) : null}

          {entryMode === 'installment' ? (
            <>
              <View style={styles.twoColumns}>
                <View style={styles.column}>
                  <FormTextInput
                    label="Total de parcelas" compact
                    keyboardType="number-pad"
                    maxLength={3}
                    onChangeText={(value) => setTotalInstallments(value.replace(/\D/g, ''))}
                    placeholder="10"
                    value={totalInstallments}
                  />
                </View>
                <View style={styles.column}>
                  <FormTextInput
                    label="Começar na parcela" compact
                    keyboardType="number-pad"
                    maxLength={3}
                    onChangeText={(value) => setStartingInstallment(value.replace(/\D/g, ''))}
                    placeholder="1"
                    value={startingInstallment}
                  />
                </View>
              </View>
              <AppText variant="caption" color="muted" style={styles.help}>
                Exemplo: em uma compra de 10 vezes já na terceira parcela, informe total 10 e início 3. Serão criadas as parcelas 3/10 até 10/10.
              </AppText>
            </>
          ) : null}


            <FormTextInput
              label="Observação (opcional)"
              maxLength={250}
              multiline
              numberOfLines={3}
              onChangeText={setNotes}
              placeholder="Informações adicionais"
              style={styles.notes}
              value={notes}
            />

          </DetailDisclosure>
          {entryMode !== 'single' && <AppText variant="caption" color="muted" style={styles.help}>As próximas ocorrências serão pendentes.</AppText>}


        </AppCard>
      </AppScreen>

      <AppDialog
        visible={feedbackDialog !== null}
        title={feedbackDialog?.title ?? ''}
        message={feedbackDialog?.message}
        onRequestClose={() => setFeedbackDialog(null)}
        actions={[
          {
            title: feedbackDialog?.actionTitle ?? 'Entendi',
            onPress: () => setFeedbackDialog(null),
          },
          ...(feedbackDialog?.confirmDistinctIncome ? [{ title: 'São créditos diferentes', variant: 'secondary' as const, onPress: () => save(true) }] : []),
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  formCard: { padding: 14 },
  column: {
    flex: 1,
    minWidth: 140,
  },
  help: {
    marginBottom: 10,
  },
  notes: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  twoColumns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
});
