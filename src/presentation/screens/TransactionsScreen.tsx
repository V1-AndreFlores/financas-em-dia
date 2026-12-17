import { categoryPaths, categoryMatches } from '../../domain/services/categoryHierarchy';
import { useIsFocused } from '@react-navigation/native';
import { duplicateEntryDraft, dueDestination } from '../models/dailyExperience';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrency } from '../../shared/utils/currency';
import { useAppTheme } from '../theme/AppThemeProvider';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../application/navigation/AppNavigator';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { groupTransactionsByDate, normalizeTransactionSearch, transactionDateHeading, transactionListSummary } from '../models/transactionList';

import { commitTransfer, commitTransactionBatch, deleteTransactionScope, editTransactionScope } from '../../application/store';
import { findFinancialQualityIssues } from '../../domain/services/financialDataQuality';
import { buildConsolidatedMovements } from '../../domain/services/financialConsolidation';
import { pendingInstallmentIds, type BatchOperation } from '../../domain/services/transactionBatch';
import { planTransactionEdit } from '../../domain/services/transactionEditing';
import { planTransactionDeletion, type TransactionDeletionScope } from '../../domain/services/transactionDeletion';
import { useAppSelector } from '../../application/store/hooks';
import type { FinancialTransaction } from '../../domain/entities/Transaction';
import {
  getFinancialPeriod,
  getFinancialPeriodReferenceDate,
  isDateInPeriod,
} from '../../shared/utils/financialPeriod';
import { AppActionSheet } from '../components/AppActionSheet';
import { AppButton } from '../components/AppButton';
import { AppCard } from '../components/AppCard';
import { AppDialog } from '../components/AppDialog';
import { HomeHeading } from '../components/HomeOverview';
import { AppScreen } from '../components/AppScreen';
import { EmptyState } from '../components/EmptyState';
import { TransactionQuickFilters } from '../components/TransactionQuickFilters';
import {
  defaultTransactionAdvancedFilters,
  TransactionFiltersModal,
  type TransactionAdvancedFilters,
} from '../components/TransactionFiltersModal';
import { TransactionTimingSheet } from '../components/TransactionTimingSheet';
import { TransactionFormModal } from '../components/TransactionFormModal';
import { TransactionBatchModal, type BatchSession } from '../components/TransactionBatchModal';
import { AppText } from '../components/AppText';
import { MoneyValue } from '../components/MoneyValue';
import { TransactionRow } from '../components/TransactionRow';

import { TransferFormModal, type TransferSession } from '../components/TransferFormModal';
import type { TransferOperation } from '../../domain/services/transferManagement';

const MODAL_TRANSITION_DELAY = 190;

interface FeedbackDialogState {
  title: string;
  message: string;
}

export function TransactionsScreen({ navigation, route }: BottomTabScreenProps<RootTabParamList, 'Lancamentos'>) {
  const focused = useIsFocused();
  const { theme } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / Math.max(1, fontScale) >= 365;
  const [searchFocused, setSearchFocused] = useState(false);
  const accounts = useAppSelector((state) => state.accounts?.items ?? []);
  const categories = useAppSelector((state) => state.categories?.items ?? []);
  const transactions = useAppSelector((state) => state.transactions?.items ?? []);
  const debts = useAppSelector(state => state.debts.items);
  const incomeRecords = useAppSelector(state => state.income.items);
  const payments = useAppSelector(state => state.creditCardPayments.items);
  const cards = useAppSelector(state => state.creditCards.items);
  const purchases = useAppSelector(state => state.creditCardPurchases.items);
  const today = todayIsoDate();
  const cashMovements = useMemo(() => buildConsolidatedMovements({accounts,categories,transactions,creditCards:cards,creditCardPurchases:purchases,creditCardPayments:payments,debts,incomeRecords}, today).movements, [accounts,categories,transactions,payments,cards,purchases,debts,incomeRecords,today]);
  const quality = useMemo(() => new Map(findFinancialQualityIssues({accounts,categories,transactions,creditCards:cards,creditCardPurchases:purchases,creditCardPayments:payments,debts,incomeRecords}, today)
    .map(issue => [issue.transactionId, issue.kind === 'possible-invoice-duplicate' ? 'Possível duplicidade com fatura. Confira o registro.' : 'Confira a recorrência do 13º salário.'])),
    [accounts,categories,transactions,payments,cards,purchases,debts,incomeRecords,today]);
  const openCommitment = (key: string) => {
    const target = dueDestination(key);
    if (target?.module === 'cards') navigation.navigate('Adicionar', {shortcut:'cards',cardId:target.cardId,dueDate:target.dueDate});
    else if (target?.module === 'debts') navigation.navigate('Relatorios', target);
  };
  const startDay = useAppSelector((state) => state.settings.financialMonthStartDay);
  const monthOffset = useAppSelector((state) => state.financialPeriod.monthOffset);

  const [transferSession, setTransferSession] = useState<TransferSession | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchSession, setBatchSession] = useState<BatchSession | null>(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<TransactionAdvancedFilters>(
    defaultTransactionAdvancedFilters,
  );
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [selectedTransaction, setSelectedTransaction] =
    useState<FinancialTransaction | null>(null);
  const [timingSession, setTimingSession] = useState<{ item: FinancialTransaction; mode: 'delay' | 'status'; items: typeof transactions; accounts: typeof accounts; categories: typeof categories } | null>(null);
  const [editTransaction, setEditTransaction] =
    useState<FinancialTransaction | null>(null);
  const [editDraft, setEditDraft] = useState<FinancialTransaction | null>(null);
  const [editScope, setEditScope] = useState<TransactionDeletionScope | null>(null);
  const [editing, setEditing] = useState(false);
  const editBusy = useRef(false);
  const editExpected = useRef<{ items: typeof transactions; accounts: typeof accounts; categories: typeof categories } | null>(null);
  const [deleteTransaction, setDeleteTransaction] =
    useState<FinancialTransaction | null>(null);
  const [deletionScope, setDeletionScope] = useState<TransactionDeletionScope | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletionBusy = useRef(false);
  const deletionExpectedItems = useRef<FinancialTransaction[] | null>(null);
  const [feedbackDialog, setFeedbackDialog] =
    useState<FeedbackDialogState | null>(null);
  const transitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (transitionTimer.current) {
        clearTimeout(transitionTimer.current);
      }
    },
    [],
  );

  const period = getFinancialPeriod(
    getFinancialPeriodReferenceDate(monthOffset),
    startDay,
  );

  const categoryMap = useMemo(
    () => categoryPaths(categories),
    [categories],
  );
  const accountMap = useMemo(
    () => new Map(accounts.map((account) => [account.id, account.name])),
    [accounts],
  );

  const filteredTransactions = useMemo(() => {
    const normalizedSearch = normalizeTransactionSearch(search);

    return [...cashMovements]
      .filter((transaction) => {
        if (filters.periodScope === 'cycle') {
          return isDateInPeriod(transaction.date, period);
        }

        if (
          filters.periodScope === 'custom' &&
          filters.customStartDate &&
          filters.customEndDate
        ) {
          return (
            transaction.date >= filters.customStartDate &&
            transaction.date <= filters.customEndDate
          );
        }

        return true;
      })
      .filter((transaction) => filters.type === 'all' || (filters.type === 'transfer' ? !!transaction.transferId : !transaction.transferId && transaction.type === filters.type))
      .filter(
        (transaction) =>
          filters.status === 'all' || transaction.status === filters.status,
      )
      .filter(
        (transaction) =>
          filters.categoryId === null || categoryMatches(categories,transaction.categoryId,filters.categoryId),
      )
      .filter(
        (transaction) =>
          filters.accountId === null || transaction.accountId === filters.accountId,
      )
      .filter(
        (transaction) =>
          transaction.amountInCents >= filters.minimumAmountInCents &&
          (filters.maximumAmountInCents === 0 ||
            transaction.amountInCents <= filters.maximumAmountInCents),
      )
      .filter((transaction) => {
        if (!normalizedSearch) {
          return true;
        }

        const categoryName = categoryMap.get(transaction.categoryId) ?? '';
        const accountName = accountMap.get(transaction.accountId) ?? '';
        const searchableValue =
          normalizeTransactionSearch(`${transaction.description} ${categoryName} ${accountName} ${transaction.notes ?? ''}`);

        return searchableValue.includes(normalizedSearch);
      })
      .sort((a, b) => {
        const byDate = b.date.localeCompare(a.date);
        return byDate !== 0 ? byDate : b.createdAt.localeCompare(a.createdAt);
      });
  }, [accountMap, categoryMap, categories, filters, period, search, cashMovements]);

  useEffect(() => {
    const id = route.params?.transactionId;
    if (!focused || !id) return;
    navigation.setParams({ transactionId: undefined });
    if (timingSession || selectedTransaction || editTransaction || editDraft || deleteTransaction || batchSession || transferSession || filtersVisible || feedbackDialog || transitionTimer.current) return;
    const item = transactions.find(t => t.id === id);
    if (item && !item.transferId) { setSelectionMode(false); setSelectedIds([]); setSelectedTransaction(item); }
    else setFeedbackDialog({ title: 'Registro indisponível', message: 'O lançamento não está mais disponível nesta lista.' });
  }, [focused, route.params?.transactionId, navigation, transactions, timingSession, selectedTransaction, editTransaction, editDraft, deleteTransaction, batchSession, transferSession, filtersVisible, feedbackDialog]);

  const groupedTransactions = useMemo(() => groupTransactionsByDate(filteredTransactions), [filteredTransactions]);

  const summary = useMemo(() => transactionListSummary(filteredTransactions), [filteredTransactions]);

  // A seleção não atravessa mudanças de filtro, ciclo ou revisão dos lançamentos.
  useEffect(() => { setSelectedIds([]); }, [search, filters, monthOffset, startDay, transactions, accounts, categories, payments, incomeRecords]);
  const selectableTransactions = filteredTransactions.filter(item => !item.commitment && !item.transferId && !item.cardPaymentId && !item.debtPaymentId && !item.incomeReceiptId);
  const visibleIds = new Set(selectableTransactions.map(item => item.id));
  const visibleSelection = selectedIds.filter(id => visibleIds.has(id));
  const selectedSet = new Set(visibleSelection);
  const closeSelection = () => { setSelectionMode(false); setSelectedIds([]); };
  const openBatch = () => {
    if (visibleSelection.length) setBatchSession({ ids: visibleSelection, items: transactions, accounts, categories });
  };
  const openPayoff = () => {
    if (!selectedTransaction) return;
    const ids = pendingInstallmentIds(transactions, selectedTransaction.id);
    if (!ids.length) return;
    const session = { ids, items: transactions, accounts, categories, payoff: true };
    setSelectedTransaction(null);
    transitionTimer.current = setTimeout(() => { setBatchSession(session); transitionTimer.current = null; }, MODAL_TRANSITION_DELAY);
  };
  const confirmBatch = async (operation: BatchOperation) => {
    if (!batchSession) return;
    const result = await commitTransactionBatch(batchSession.ids, operation, batchSession.items, batchSession.accounts, batchSession.categories);
    setBatchSession(null);
    closeSelection();
    transitionTimer.current = setTimeout(() => {
      setFeedbackDialog({ title: 'Operação concluída', message: `${result.affectedCount} lançamento(s) processados.${result.warnings ? ' Os lembretes não puderam ser sincronizados.' : ''}` });
      transitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  const confirmTransfer = async (operation: TransferOperation) => {
    if (!transferSession) return;
    const result = await commitTransfer(operation, transferSession.items, transferSession.accounts);
    setTransferSession(null);
    transitionTimer.current = setTimeout(() => {
      setFeedbackDialog({ title: 'Transferência concluída', message: `As duas movimentações foram processadas.${result.warnings ? ' Os lembretes não puderam ser sincronizados.' : ''}` });
      transitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  const activeFilterCount = [
    filters.periodScope !== 'cycle',
    filters.type !== 'all',
    filters.status !== 'all',
    filters.categoryId !== null,
    filters.accountId !== null,
    filters.minimumAmountInCents > 0,
    filters.maximumAmountInCents > 0,
  ].filter(Boolean).length;

  const openTiming = (mode: 'delay' | 'status') => {
    const item = transactions.find(t => t.id === selectedTransaction?.id);
    setSelectedTransaction(null);
    if (!item) return;
    transitionTimer.current = setTimeout(() => {
      setTimingSession({ item, mode, items: transactions, accounts, categories });
      transitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  const openEdit = () => {
    if (!selectedTransaction) {
      return;
    }

    const transaction = transactions.find((item) => item.id === selectedTransaction.id);
    if (!transaction) { setSelectedTransaction(null); return; }
    editExpected.current = { items: transactions, accounts, categories };
    setSelectedTransaction(null);
    transitionTimer.current = setTimeout(() => {
      setEditTransaction(transaction);
      transitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  const requestDeleteConfirmation = () => {
    if (!selectedTransaction) {
      return;
    }

    const transaction = selectedTransaction;
    setSelectedTransaction(null);
    transitionTimer.current = setTimeout(() => {
      setDeletionScope(null);
      setDeleteTransaction(transaction);
      transitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  const linkedDeletion = !!(deleteTransaction?.recurring || deleteTransaction?.installment);
  const deletionOptions = useMemo(() => {
    if (!deleteTransaction) return [];
    const scopes: TransactionDeletionScope[] = linkedDeletion ? ['single', 'following', 'all'] : ['single'];
    return scopes.flatMap((scope) => {
      try {
        const plan = planTransactionDeletion(transactions, deleteTransaction.id, scope);
        return [{ scope, plan }];
      } catch {
        return [];
      }
    });
  }, [deleteTransaction, linkedDeletion, transactions]);
  const chosenDeletion = deletionOptions.find((option) => option.scope === deletionScope);
  const closeDeletion = () => {
    if (deletionBusy.current) return;
    setDeleteTransaction(null);
    setDeletionScope(null);
  };
  const confirmDelete = async () => {
    if (!deleteTransaction || !chosenDeletion || !deletionExpectedItems.current || deletionBusy.current) return;
    deletionBusy.current = true;
    setDeleting(true);
    try {
      const result = await deleteTransactionScope(deleteTransaction.id, chosenDeletion.scope, deletionExpectedItems.current);
      setDeleteTransaction(null);
      setDeletionScope(null);
      setFeedbackDialog({ title: 'Operação concluída', message:
        `${result.deletedCount} lançamento(s) excluído(s).${result.endsRecurrence ? ' Recorrência encerrada.' : ''}${result.warnings ? ' Os lembretes não puderam ser sincronizados.' : ''}` });
    } catch {
      setDeleteTransaction(null);
      setDeletionScope(null);
      setFeedbackDialog({ title: 'Não foi possível excluir', message: 'A exclusão não foi confirmada. Revise os dados e tente novamente.' });
    } finally {
      deletionBusy.current = false;
      setDeleting(false);
    }
  };

  const saveEditedTransaction = (transaction: FinancialTransaction) => {
    setEditTransaction(null);
    setEditScope(null);
    transitionTimer.current = setTimeout(() => {
      setEditDraft(transaction);
      transitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };
  const editOptions = useMemo(() => {
    if (!editDraft || !editExpected.current) return [];
    const expected = editExpected.current;
    const linked = !!(editDraft.recurring || editDraft.installment);
    const scopes: TransactionDeletionScope[] = linked ? ['single', 'following', 'all'] : ['single'];
    return scopes.map((scope) => {
      try {
        const plan = planTransactionEdit(expected.items, editDraft, scope, expected.accounts, expected.categories);
        return { scope, plan, error: undefined };
      } catch (error) {
        return { scope, plan: undefined, error: error instanceof Error ? error.message : 'Alteração inválida.' };
      }
    });
  }, [editDraft]);
  const chosenEdit = editOptions.find((option) => option.scope === editScope);
  const closeEdit = () => {
    if (editBusy.current) return;
    setEditDraft(null);
    setEditScope(null);
  };
  const confirmEdit = async () => {
    const expected = editExpected.current;
    if (!editDraft || !chosenEdit?.plan || !expected || editBusy.current) return;
    editBusy.current = true;
    setEditing(true);
    let feedback: FeedbackDialogState;
    try {
      const result = await editTransactionScope(editDraft, chosenEdit.scope, expected.items, expected.accounts, expected.categories);
      feedback = { title: 'Alterações salvas', message: `${result.editedCount} lançamento(s) atualizado(s).${result.updatesFuture ? ' O modelo das próximas ocorrências também foi atualizado.' : ''}${result.warnings ? ' Os lembretes não puderam ser sincronizados.' : ''}` };
    } catch (error) {
      feedback = { title: 'Não foi possível salvar', message: error instanceof Error && error.message === 'Os dados mudaram. Revise a operação e tente novamente.' ? error.message : 'As alterações não foram confirmadas. Revise os dados e tente novamente.' };
    } finally {
      editBusy.current = false;
      setEditing(false);
      setEditDraft(null);
      setEditScope(null);
    }
    transitionTimer.current = setTimeout(() => {
      setFeedbackDialog(feedback);
      transitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  return (
    <>
      <AppScreen contentContainerStyle={styles.screen}>
        {filters.periodScope === 'cycle' ? <HomeHeading title="Registros"/> : <>
          <View style={styles.brand}>
            <Ionicons name="stats-chart" size={24} color={theme.colors.primary}/>
            <AppText style={styles.brandText}>Finanças em Dia</AppText>
          </View>
          <AppText accessibilityRole="header" variant="title">Registros</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Alterar período dos lançamentos" onPress={() => setFiltersVisible(true)} style={[styles.scope, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Ionicons name="calendar-outline" size={20} color={theme.colors.primary}/>
            <AppText style={styles.scopeLabel}>{filters.periodScope === 'all' ? 'Todos os períodos' : `${isoDateToBr(filters.customStartDate ?? period.start)} a ${isoDateToBr(filters.customEndDate ?? period.end)}`}</AppText>
            <Ionicons name="chevron-down" size={18} color={theme.colors.primary}/>
          </Pressable>
        </>}
        <View style={[styles.search, { backgroundColor: theme.colors.surface, borderColor: searchFocused ? theme.colors.primary : theme.colors.inputBorder }]}>
          <Ionicons name="search-outline" size={23} color={theme.colors.muted}/>
          <TextInput accessibilityLabel="Buscar lançamento" autoCapitalize="none" autoCorrect={false} placeholder="Buscar lançamento" placeholderTextColor={theme.colors.muted} value={search} onChangeText={setSearch} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} style={[styles.searchInput, { color: theme.colors.text }]}/>
          {!!search && <Pressable accessibilityRole="button" accessibilityLabel="Limpar pesquisa" onPress={() => setSearch('')} style={styles.clearSearch}><Ionicons name="close-circle-outline" size={22} color={theme.colors.muted}/></Pressable>}
        </View>

        <TransactionQuickFilters filters={filters} onChange={next => setFilters(current => ({ ...current, ...next }))} />

        <View style={styles.filterActions}>
          <Pressable accessibilityRole="button" onPress={() => setFiltersVisible(true)} style={styles.toolbarAction}>
            <Ionicons name="options-outline" size={19} color={theme.colors.primary}/><AppText color="primary" style={styles.toolbarText}>Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</AppText>
          </Pressable>
          {activeFilterCount > 0 && <Pressable accessibilityRole="button" onPress={() => setFilters(defaultTransactionAdvancedFilters)} style={styles.toolbarAction}><AppText color="primary" style={styles.toolbarText}>Limpar filtros</AppText></Pressable>}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !selectionMode && !selectableTransactions.length }} disabled={!selectionMode && !selectableTransactions.length} onPress={() => selectionMode ? closeSelection() : setSelectionMode(true)} style={[styles.toolbarAction, { opacity: !selectionMode && !selectableTransactions.length ? 0.5 : 1 }]}>
            <Ionicons name={selectionMode ? 'close-outline' : 'checkbox-outline'} size={19} color={theme.colors.primary}/><AppText color="primary" style={styles.toolbarText}>{selectionMode ? 'Cancelar seleção' : 'Selecionar'}</AppText>
          </Pressable>
        </View>
        {selectionMode && <AppCard style={styles.selection}>
          <AppText style={styles.summaryTitle}>{visibleSelection.length} de {selectableTransactions.length} editáveis selecionados</AppText>
          <View style={[styles.selectionActions, !compact && styles.metricsStacked]}>
          <AppButton title={visibleSelection.length === selectableTransactions.length && selectableTransactions.length > 0 ? 'Desmarcar todos' : 'Selecionar todos'} accessibilityLabel={visibleSelection.length === selectableTransactions.length && selectableTransactions.length > 0 ? 'Desmarcar todos' : 'Selecionar todos os registros filtrados editáveis'} style={styles.selectionButton} variant="secondary" disabled={!selectableTransactions.length} onPress={() => setSelectedIds(visibleSelection.length === selectableTransactions.length ? [] : selectableTransactions.map(item => item.id))}/>
          <AppButton title="Operações em massa" style={styles.selectionButton} disabled={!visibleSelection.length} onPress={openBatch}/>
          </View>
        </AppCard>}
        <AppCard style={styles.summary}>
          <View style={styles.summaryHeading}>
            <AppText style={styles.summaryTitle}>Resumo dos registros</AppText>
            <AppText variant="caption" color="muted">{filteredTransactions.length} {filteredTransactions.length === 1 ? 'registro' : 'registros'}</AppText>
          </View>
          <View style={[styles.metrics, !compact && styles.metricsStacked]}>
            <View style={styles.metric}><View style={[styles.metricIcon, { backgroundColor: `${theme.colors.income}18` }]}><Ionicons name="arrow-up-outline" size={19} color={theme.colors.income}/></View><View style={styles.metricText}><AppText variant="caption" color="muted">Receitas</AppText><MoneyValue color="income" style={styles.metricValue} value={formatCurrency(summary.income)} /></View></View>
            <View style={styles.metric}><View style={[styles.metricIcon, { backgroundColor: `${theme.colors.expense}18` }]}><Ionicons name="arrow-down-outline" size={19} color={theme.colors.expense}/></View><View style={styles.metricText}><AppText variant="caption" color="muted">Despesas</AppText><MoneyValue color="expense" style={styles.metricValue} value={formatCurrency(summary.expense)} /></View></View>
          </View>
          <AppText variant="caption" color="muted">Pagos, recebidos e pendentes do filtro. Inclui benefícios; sem transferências.</AppText>
        </AppCard>
        {filteredTransactions.length === 0 ? <AppCard>
          <EmptyState title="Nenhum resultado" description="Altere os filtros ou registre um novo lançamento." />
          <AppButton title="Novo lançamento" variant="secondary" disabled={selectionMode} onPress={() => navigation.navigate('Adicionar')}/>
        </AppCard> : groupedTransactions.map(group => {
          const dateHeading = transactionDateHeading(group.date);
          return <View key={group.date} style={styles.dateGroup}>
          <View style={styles.dateHeading}>
            <Ionicons name="calendar-outline" color={theme.colors.primary} size={20}/>
            <AppText style={styles.dateLabel} accessibilityRole="header">{dateHeading.label}</AppText>
            {!!dateHeading.weekday && <AppText variant="caption" color="muted" style={styles.weekday}>{dateHeading.weekday}</AppText>}
          </View>
          <View style={styles.rows}>
            {group.items.map(transaction => (
              <TransactionRow
                key={transaction.commitment ? `commitment:${transaction.commitment.key}` : (transaction.cardPaymentId || transaction.debtPaymentId || transaction.incomeReceiptId) ? `payment:${transaction.id}` : `ordinary:${transaction.id}`}
                transaction={transaction}
                groupedByDate
                card
                category={categories.find(c=>c.id===transaction.categoryId)} parentCategory={categories.find(c=>c.id===categories.find(x=>x.id===transaction.categoryId)?.parentId)} categoryName={categoryMap.get(transaction.categoryId) ?? 'Sem categoria'}
                reviewNote={quality.get(transaction.id)}
                accountName={transaction.commitment ? (transaction.commitment.accountId ? `${accountMap.get(transaction.commitment.accountId)} (${transaction.commitment.accountSource === 'primary' ? 'principal · prevista' : 'prevista'})` : 'Conta a definir no pagamento') : accountMap.get(transaction.accountId) ?? 'Conta removida'}
                selected={selectionMode && !transaction.commitment && !transaction.transferId && !transaction.cardPaymentId && !transaction.debtPaymentId && !transaction.incomeReceiptId ? selectedSet.has(transaction.id) : undefined}
                onPress={transaction.commitment ? (selectionMode ? undefined : () => openCommitment(transaction.commitment!.key)) : (transaction.cardPaymentId || transaction.debtPaymentId || transaction.incomeReceiptId) ? undefined : transaction.transferId ? (selectionMode ? undefined : () => setTransferSession({ items: transactions, accounts, transferId: transaction.transferId })) : () => selectionMode ? setSelectedIds(current => current.includes(transaction.id) ? current.filter(id => id !== transaction.id) : [...current, transaction.id]) : setSelectedTransaction(transaction)}
              />
            ))}
          </View>
        </View>; })}
      </AppScreen>

      <AppActionSheet
        visible={selectedTransaction !== null}
        title="Ações do lançamento"
        description={
          selectedTransaction
            ? `Escolha o que deseja fazer com “${selectedTransaction.description}”.`
            : undefined
        }
        actions={[
          {
            title: 'Editar lançamento',
            variant: 'primary',
            onPress: openEdit,
          },
          {
            title:
              selectedTransaction?.status === 'paid'
                ? 'Marcar como pendente'
                : selectedTransaction?.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento',
            variant: 'secondary',
            onPress: () => openTiming('status'),
          },
          ...(selectedTransaction?.type === 'expense' && selectedTransaction.status === 'pending' ? [{
            title: selectedTransaction.plannedPaymentDate ? 'Alterar data prevista' : 'Adiar pagamento', variant: 'secondary' as const, onPress: () => openTiming('delay'),
          }] : []),
          ...(selectedTransaction && duplicateEntryDraft(selectedTransaction) ? [{
            title: 'Duplicar lançamento', variant: 'secondary' as const, onPress: () => {
              const id = selectedTransaction.id;
              setSelectedTransaction(null);
              transitionTimer.current = setTimeout(() => { navigation.navigate('Adicionar', { duplicateId: id }); transitionTimer.current = null; }, MODAL_TRANSITION_DELAY);
            },
          }] : []),
          ...(selectedTransaction && pendingInstallmentIds(transactions, selectedTransaction.id).length ? [{
            title: 'Quitar parcelamento', variant: 'secondary' as const, onPress: openPayoff,
          }] : []),
          {
            title: 'Excluir lançamento',
            variant: 'danger',
            onPress: requestDeleteConfirmation,
          },
        ]}
        onRequestClose={() => setSelectedTransaction(null)}
      />

      {transferSession && <TransferFormModal session={transferSession} onClose={() => setTransferSession(null)} onCommit={confirmTransfer} />}

      {batchSession && <TransactionBatchModal session={batchSession} onClose={() => setBatchSession(null)} onCommit={confirmBatch} />}

      {timingSession && <TransactionTimingSheet item={timingSession.item} mode={timingSession.mode}
        onClose={() => setTimingSession(null)} onSave={async draft => {
          const result = await editTransactionScope(draft, 'single', timingSession.items, timingSession.accounts, timingSession.categories);
          if (result.warnings) {
            transitionTimer.current = setTimeout(() => { setFeedbackDialog({ title: 'Alterações salvas', message: 'Os lembretes não puderam ser sincronizados.' }); transitionTimer.current = null; }, MODAL_TRANSITION_DELAY);
          }
        }} />}

      <TransactionFormModal
        visible={editTransaction !== null}
        transaction={editTransaction}
        accounts={accounts}
        categories={categories}
        onRequestClose={() => setEditTransaction(null)}
        onSave={saveEditedTransaction}
        onValidationError={(title, message) => setFeedbackDialog({ title, message })}
      />

      <AppDialog
        visible={editDraft !== null}
        title={editScope ? 'Confirmar alterações?' : 'Aplicar alterações a quais lançamentos?'}
        message={editScope
          ? chosenEdit?.error ?? (chosenEdit?.plan
            ? `${chosenEdit.plan.editedCount} lançamento(s) serão alterados. ${chosenEdit.plan.preservedPaidCount ? `${chosenEdit.plan.preservedPaidCount} registro(s) pagos ou recebidos serão preservados. ` : ''}${chosenEdit.plan.updatesFuture ? 'As próximas ocorrências também usarão o novo modelo. ' : ''}${editScope !== 'single' ? 'Somente os campos modificados serão replicados. Se a data mudou, os vencimentos serão recalculados pela posição na série.' : ''}`
            : 'Operação indisponível.')
          : 'A edição coletiva preserva os pagos ou recebidos e replica somente os campos alterados, inclusive em outros ciclos. A situação só pode ser modificada individualmente.'}
        onRequestClose={closeEdit}
        actions={editScope ? [
          { title: editing ? 'Salvando...' : 'Confirmar alterações', disabled: editing || !chosenEdit?.plan || (!chosenEdit.plan.editedCount && !chosenEdit.plan.updatesFuture), onPress: confirmEdit },
          { title: 'Voltar', variant: 'ghost', disabled: editing, onPress: () => setEditScope(null) },
        ] : [
          ...editOptions.map(({ scope }) => ({
            title: scope === 'single' ? 'Somente este lançamento' : scope === 'following' ? 'Este e seguintes pendentes' : 'Todos os pendentes vinculados',
            variant: 'secondary' as const,
            onPress: () => setEditScope(scope),
          })),
          { title: 'Cancelar', variant: 'ghost', onPress: closeEdit },
        ]}
      />

      <TransactionFiltersModal
        visible={filtersVisible}
        value={filters}
        period={period}
        accounts={accounts}
        categories={categories}
        onApply={(nextFilters) => {
          setFilters(nextFilters);
          setFiltersVisible(false);
        }}
        onRequestClose={() => setFiltersVisible(false)}
        onValidationError={(title, message) => setFeedbackDialog({ title, message })}
      />

      <AppDialog
        visible={deleteTransaction !== null}
        title={deletionScope ? 'Confirmar exclusão?' : 'Excluir lançamento?'}
        message={deletionScope && chosenDeletion
          ? `Serão excluídos ${chosenDeletion.plan.deletedCount} lançamento(s). ${chosenDeletion.plan.preservedPaidCount > 0 ? `${chosenDeletion.plan.preservedPaidCount} registro(s) pagos ou recebidos serão mantidos. ` : ''}${chosenDeletion.plan.endsRecurrence ? 'A recorrência será encerrada e não gerará novos lançamentos. ' : ''}Esta ação não pode ser desfeita.`
          : linkedDeletion
            ? 'As opções coletivas preservam os pagos ou recebidos, incluem outros ciclos e encerram recorrências sem término. Para excluir a última ocorrência de uma série aberta, encerre-a primeiro.'
            : 'Somente este lançamento será removido.'}
        onRequestClose={closeDeletion}
        actions={deletionScope ? [
          { title: deleting ? 'Excluindo...' : 'Confirmar exclusão', variant: 'danger', disabled: deleting || !chosenDeletion, onPress: confirmDelete },
          { title: 'Voltar', variant: 'ghost', disabled: deleting, onPress: () => setDeletionScope(null) },
        ] : [
          ...deletionOptions.map(({ scope, plan }) => ({
            title: scope === 'single' ? 'Somente esta ocorrência' : scope === 'following' ? 'Esta e seguintes pendentes' : 'Todas as pendentes',
            variant: 'secondary' as const,
            disabled: !plan.deletedCount && !plan.endsRecurrence,
            onPress: () => {
              deletionExpectedItems.current = transactions;
              setDeletionScope(scope);
            },
          })),
          { title: 'Cancelar', variant: 'ghost', onPress: closeDeletion },
        ]}
      />

      <AppDialog
        visible={feedbackDialog !== null}
        title={feedbackDialog?.title ?? ''}
        message={feedbackDialog?.message}
        onRequestClose={() => setFeedbackDialog(null)}
        actions={[
          {
            title: 'Continuar',
            onPress: () => setFeedbackDialog(null),
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  brandText: { fontSize: 17, fontWeight: '700' },
  scope: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderRadius: 12 },
  scopeLabel: { flex: 1, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 13, paddingHorizontal: 12, minHeight: 48 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, paddingVertical: 10 },
  clearSearch: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  filterActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  toolbarAction: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 6 },
  toolbarText: { fontSize: 14, fontWeight: '600' },
  selection: { gap: 6, padding: 12 },
  selectionActions: { flexDirection: 'row', gap: 6 },
  selectionButton: { flex: 1, paddingHorizontal: 8 },
  summary: { padding: 10, gap: 4 },
  summaryHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  summaryTitle: { fontWeight: '700' },
  metrics: { flexDirection: 'row', gap: 8 },
  metricsStacked: { flexDirection: 'column' },
  metric: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 },
  metricIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  metricText: { flex: 1, minWidth: 0 },
  metricValue: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dateGroup: { gap: 7, marginTop: 3 },
  dateHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  dateLabel: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  weekday: { marginLeft: 'auto' },
  rows: { gap: 7 },
});
