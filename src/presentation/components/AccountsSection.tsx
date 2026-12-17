import { debtAccountReferences } from '../../domain/services/debtSettlements';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/AppThemeProvider';
import { commitAccount, deleteAccount, commitBalanceAdjustment, store } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import { buildConsolidatedMovements } from '../../domain/services/financialConsolidation';
import { calculateAccountBalances } from '../../domain/services/financialBalance';
import { summarizeAccountPositions, partitionAccountsForManagement } from '../models/accountCardPresentation';
import type { Account } from '../../domain/entities/Account';
import { accountHasTransactionLinks, primaryPaymentAccount, supportsOverdraft } from '../../domain/services/accountManagement';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AccountLimitDetails } from './AccountLimitDetails';
import { BalanceAdjustmentForm } from './BalanceAdjustmentForm';
import { MoneyValue } from './MoneyValue';
import { AccountFormModal } from './AccountFormModal';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppDialog } from './AppDialog';
import { AppText } from './AppText';
import { SectionTitle } from './SectionTitle';
import { FinancialItemHeader } from './FinancialItemHeader';
import { DetailDisclosure } from './ModuleMenu';

const MODAL_TRANSITION_DELAY = 190;
interface FeedbackDialogState { title: string; message: string; actionTitle?: string }

export function AccountsSection() {
  const { theme } = useAppTheme();
  const accounts = useAppSelector((state) => state.accounts?.items ?? []);
  const categories = useAppSelector((state) => state.categories?.items ?? []);
  const transactions = useAppSelector((state) => state.transactions?.items ?? []);
  const debts = useAppSelector(state => state.debts.items);
  const incomeRecords = useAppSelector(state => state.income.items);
  const cardPayments = useAppSelector(state => state.creditCardPayments.items);
  const cards = useAppSelector(state => state.creditCards.items);
  const purchases = useAppSelector(state => state.creditCardPurchases.items);
  const [showInactive, setShowInactive] = useState(false);
  const { fontScale } = useWindowDimensions();
  const [adjustmentSession, setAdjustmentSession] = useState<{account:Account; balance:number; expected:ReturnType<typeof store.getState>; date:string} | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const accountBusyRef = useRef(false);
  const [accountPendingToggle, setAccountPendingToggle] = useState<Account | null>(null);
  const balanceDate = todayIsoDate();
  const cashMovements = useMemo(() => buildConsolidatedMovements({accounts, categories, transactions, creditCards:cards, creditCardPurchases:purchases, creditCardPayments:cardPayments, debts, incomeRecords}, balanceDate).movements,
    [accounts,categories,transactions,cards,purchases,cardPayments,debts,incomeRecords,balanceDate]);
  const balances = useMemo(() => new Map(calculateAccountBalances(accounts, cashMovements, balanceDate)
    .map((balance) => [balance.accountId, balance])), [accounts, cashMovements, balanceDate]);
  const accountSummary = useMemo(() => summarizeAccountPositions(accounts.filter(a => a.type !== 'benefit'), balances), [accounts, balances]);
  const [accountEditorVisible, setAccountEditorVisible] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [accountPendingDeletion, setAccountPendingDeletion] =
    useState<Account | null>(null);
  const [feedbackDialog, setFeedbackDialog] =
    useState<FeedbackDialogState | null>(null);
  const feedbackTransitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const linked = (id: string) => accounts.some(a => a.id === id && a.balanceAdjustments?.length) || accountHasTransactionLinks(transactions, id) ||
    incomeRecords.some(r => r.receipts.some(p => p.accountId === id)) ||
    cardPayments.some(p => p.accountId === id) ||
    cards.some(c => c.plannedPayments?.some(p => p.accountId === id)) ||
    debts.some(d => debtAccountReferences(d).some(p => p.accountId === id));
  useEffect(
    () => () => {
      if (feedbackTransitionTimer.current) {
        clearTimeout(feedbackTransitionTimer.current);
      }
    },
    [],
  );

  const showFeedback = (
    title: string,
    message: string,
    actionTitle = 'Continuar',
  ) => {
    setFeedbackDialog({ title, message, actionTitle });
  };

  const showFeedbackAfterTransition = (title: string, message: string) => {
    if (feedbackTransitionTimer.current) {
      clearTimeout(feedbackTransitionTimer.current);
    }

    feedbackTransitionTimer.current = setTimeout(() => {
      showFeedback(title, message);
      feedbackTransitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  const saveAccount = async (account: Account) => {
    if (accountBusyRef.current) return;
    accountBusyRef.current = true;
    setAccountBusy(true);
    try {
      if (editingAccount && !accounts.includes(editingAccount)) throw new Error('A conta mudou. Feche e abra o cadastro novamente.');
      await commitAccount(account, accounts, transactions);
      const wasEditing = editingAccount !== null;
      setAccountEditorVisible(false);
      setEditingAccount(null);
      showFeedbackAfterTransition(wasEditing ? 'Conta atualizada' : 'Conta adicionada', 'Os dados da conta foram salvos.');
    } catch (error) {
      showFeedback('Não foi possível salvar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      accountBusyRef.current = false;
      setAccountBusy(false);
    }
  };

  const selectPrimary = async (account: Account) => {
    if (accountBusyRef.current || account.id === primaryPaymentAccount(accounts)?.id) return;
    accountBusyRef.current = true;
    setAccountBusy(true);
    try {
      if (!accounts.includes(account) || !account.isActive || account.type === 'benefit') throw new Error('Selecione uma conta ativa.');
      await commitAccount({ ...account, isDefault: true, updatedAt: new Date().toISOString() }, accounts, transactions);
    } catch (error) {
      showFeedback('Não foi possível definir a conta principal', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      accountBusyRef.current = false;
      setAccountBusy(false);
    }
  };

  const confirmToggleAccount = async () => {
    const account = accountPendingToggle;
    if (!account || accountBusyRef.current) return;
    accountBusyRef.current = true;
    setAccountBusy(true);
    try {
      if (!accounts.includes(account)) throw new Error('A conta mudou. Revise a operação.');
      await commitAccount({ ...account, isActive: !account.isActive, updatedAt: new Date().toISOString() }, accounts, transactions);
      showFeedbackAfterTransition(account.isActive ? 'Conta desativada' : 'Conta reativada', 'O histórico foi preservado.');
    } catch (error) {
      showFeedbackAfterTransition('Não foi possível alterar a conta', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setAccountPendingToggle(null);
      accountBusyRef.current = false;
      setAccountBusy(false);
    }
  };

  const confirmDeleteAccount = async () => {
    const account = accountPendingDeletion;
    if (!account || accountBusyRef.current) return;
    accountBusyRef.current = true;
    setAccountBusy(true);
    try {
      if (!accounts.includes(account)) throw new Error('A conta mudou. Revise a operação.');
      await deleteAccount(account.id, accounts, transactions);
      showFeedbackAfterTransition('Conta excluída', `A conta “${account.name}” foi excluída.`);
    } catch (error) {
      showFeedbackAfterTransition('Não foi possível excluir', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setAccountPendingDeletion(null);
      accountBusyRef.current = false;
      setAccountBusy(false);
    }
  };

  const management = partitionAccountsForManagement(accounts, showInactive);
  const primaryId = primaryPaymentAccount(accounts)?.id;
  const renderAccount = (account: Account) => (
    <AppCard key={account.id} style={styles.accountCard}>
      <FinancialItemHeader name={account.name} active={account.isActive} kind="account" subtitle={account.type === 'benefit' ? 'Carteira de benefícios' : undefined} />
      <View style={styles.balanceBlock}>
        <AppText variant="caption" color="muted">Saldo atual</AppText>
        <MoneyValue variant="title" color={(balances.get(account.id)?.balanceInCents ?? 0) < 0 ? 'expense' : 'primary'} value={balances.get(account.id)?.hasOpeningBalance ? formatCurrency(balances.get(account.id)?.balanceInCents ?? 0) : 'Saldo ainda não disponível'} />
      </View>
      {account.isActive && account.type !== 'benefit' && <>
        <View style={styles.limitRow}>
          <AppText variant="caption" color="muted" style={styles.flexLabel}>Limite disponível</AppText>
          <AppText variant="caption" style={styles.limitValue}>{balances.get(account.id)?.hasOpeningBalance ? formatCurrency(balances.get(account.id)!.overdraftAvailableInCents) : 'Não disponível'}</AppText>
        </View>
        <Pressable accessibilityRole="radio" accessibilityState={{checked:primaryId === account.id,disabled:accountBusy}} accessibilityLabel={`${account.name}: conta principal de pagamento`}
          disabled={accountBusy} onPress={() => void selectPrimary(account)}
          style={[styles.primaryRow, {borderColor:theme.colors.border}]}>
          <Ionicons name={primaryId === account.id ? 'radio-button-on' : 'radio-button-off'} color={primaryId === account.id ? theme.colors.primary : theme.colors.muted} size={22}/>
          <AppText color={primaryId === account.id ? 'primary' : 'muted'} style={styles.flexLabel}>{primaryId === account.id ? 'Conta principal de pagamento' : 'Definir como principal'}</AppText>
        </Pressable>
      </>}
      <View style={styles.quickActions}>
        <AppButton title="Editar" variant="outline" style={[styles.quickAction, { flexBasis: 120 * Math.max(1, fontScale) }]} disabled={accountBusy} onPress={() => { setEditingAccount(account); setAccountEditorVisible(true); }} />
        {account.isActive && balances.get(account.id)?.hasOpeningBalance && <AppButton title="Ajustar saldo" variant="secondary" style={[styles.quickAction, { flexBasis: 120 * Math.max(1, fontScale) }]} disabled={accountBusy} onPress={() => setAdjustmentSession({account, balance:balances.get(account.id)!.balanceInCents, expected:store.getState(), date:balanceDate})} />}
      </View>
      <DetailDisclosure title="Ver detalhes">
        <View style={styles.details}>
          {supportsOverdraft(account.type) && balances.get(account.id) && (account.overdraftLimitInCents ?? 0) > 0 && <AccountLimitDetails balance={balances.get(account.id)!} active={account.isActive} />}
          {balances.get(account.id)?.hasOpeningBalance && balances.get(account.id)?.projectedBalanceInCents !== balances.get(account.id)?.balanceInCents && <AppText variant="caption" color="muted">Saldo previsto até hoje: {formatCurrency(balances.get(account.id)?.projectedBalanceInCents ?? 0)}</AppText>}
        </View>
      <View style={{ gap: 8, marginTop: 8 }}>
        {!!account.balanceAdjustments?.length && <DetailDisclosure title={`Histórico de ajustes (${account.balanceAdjustments.length})`}>
          {[...account.balanceAdjustments].reverse().map(a => <AppCard key={a.id} style={{gap:4}}>
            <AppText variant="caption">{isoDateToBr(a.date)} · {a.reason}</AppText>
            <MoneyValue value={formatCurrency(a.differenceInCents)} color={a.differenceInCents < 0 ? 'expense' : 'primary'} />
            <AppText variant="caption" color="muted">Saldo antes: {formatCurrency(a.previousBalanceInCents)} · informado: {formatCurrency(a.targetBalanceInCents)}</AppText>
          </AppCard>)}
        </DetailDisclosure>}
        <AppButton title={account.isActive ? 'Desativar conta' : 'Reativar conta'} variant="secondary" disabled={accountBusy}
          onPress={() => setAccountPendingToggle(account)} />
        <AppButton
          title="Excluir conta"
          variant="danger"
          disabled={accountBusy || linked(account.id)}
          onPress={() => setAccountPendingDeletion(account)}
        />
      </View>
      {linked(account.id) && <AppText variant="caption" color="muted">Esta conta possui registros ou previsões vinculadas e não pode ser excluída.</AppText>}
      </DetailDisclosure>
    </AppCard>
  );

  return <>
        <AppCard emphasis style={styles.sectionCard}>
          <AppText color="muted">Saldo das contas</AppText>
          <MoneyValue variant="hero" color={accountSummary.bankBalanceInCents < 0 ? 'expense' : 'default'} value={formatCurrency(accountSummary.bankBalanceInCents)} />
          <AppText variant="caption" color="muted">Somente contas ativas.</AppText>
          {accountSummary.unknownCount > 0 && <AppText variant="caption" color="muted">{accountSummary.unknownCount} conta(s) ativa(s) sem saldo disponível nesta data.</AppText>}
        </AppCard>
        <SectionTitle title="Minhas contas" />
        {!primaryId && accounts.some(a=>a.isActive && a.type !== 'benefit') && <AppText variant="caption" color="muted">Defina uma conta principal para prever pagamentos sem conta informada.</AppText>}
        <View style={styles.sectionCard}>
          <AppButton
            title="Adicionar conta"
            leadingIcon="add-circle-outline"
            variant="outline"
            onPress={() => {
              setEditingAccount(null);
              setAccountEditorVisible(true);
            }}
            fullWidth
          />
          <View style={styles.list}>
            {management.ordinary.map(renderAccount)}
            {!management.ordinary.length && <AppText color="muted">Nenhuma conta {showInactive ? 'cadastrada' : 'ativa'}.</AppText>}
          </View>
          {management.hasInactive && <AppButton title={showInactive ? 'Ocultar contas inativas' : 'Mostrar contas inativas'} variant="ghost" onPress={() => setShowInactive(v=>!v)} accessibilityState={{expanded:showInactive}} fullWidth />}
          {management.legacyBenefits.length > 0 && <DetailDisclosure title="Carteiras de benefícios anteriores">
            <View style={styles.list}>{management.legacyBenefits.map(renderAccount)}</View>
          </DetailDisclosure>}
        </View>
      {adjustmentSession && <BalanceAdjustmentForm session={adjustmentSession} onClose={()=>setAdjustmentSession(null)} onSave={async draft=>{
        await commitBalanceAdjustment(adjustmentSession.account.id,draft,adjustmentSession.expected,adjustmentSession.balance);
        setAdjustmentSession(null);
        showFeedbackAfterTransition('Saldo ajustado','O ajuste foi registrado no histórico da conta.');
      }} />}
      <AccountFormModal
        visible={accountEditorVisible}
        account={editingAccount}
        saving={accountBusy}
        onRequestClose={() => {
          if (accountBusyRef.current) return;
          setAccountEditorVisible(false);
          setEditingAccount(null);
        }}
        onSave={saveAccount}
        onValidationError={(title, message) =>
          showFeedback(title, message, 'Corrigir')
        }
      />

      <AppDialog
        visible={accountPendingToggle !== null}
        title={accountPendingToggle?.isActive ? 'Desativar conta?' : 'Reativar conta?'}
        message={accountPendingToggle?.isActive ? 'A conta ficará indisponível para novos lançamentos. O saldo contábil e o histórico serão preservados. Pendências e recorrências abertas precisam ser resolvidas antes.' : 'A conta voltará a ficar disponível para novos lançamentos.'}
        onRequestClose={() => { if (!accountBusyRef.current) setAccountPendingToggle(null); }}
        actions={[
          { title: 'Confirmar', disabled: accountBusy, onPress: () => void confirmToggleAccount() },
          { title: 'Cancelar', variant: 'ghost', disabled: accountBusy, onPress: () => setAccountPendingToggle(null) },
        ]}
      />

      <AppDialog
        visible={accountPendingDeletion !== null}
        title="Excluir conta?"
        message={
          accountPendingDeletion
            ? linked(accountPendingDeletion.id)
              ? `A conta “${accountPendingDeletion.name}” possui histórico financeiro e não pode ser excluída.`
              : `A conta “${accountPendingDeletion.name}” será excluída. Esta ação não pode ser desfeita.`
            : undefined
        }
        onRequestClose={() => { if (!accountBusyRef.current) setAccountPendingDeletion(null); }}
        actions={[
          {
            title: 'Excluir conta',
            variant: 'danger',
            disabled: accountBusy,
            onPress: () => void confirmDeleteAccount(),
          },
          {
            title: 'Cancelar',
            variant: 'ghost',
            disabled: accountBusy,
            onPress: () => setAccountPendingDeletion(null),
          },
        ]}
      />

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
        ]}
      />
  </>;
}

const styles = StyleSheet.create({
  accountCard: { gap: 10 },
  balanceBlock: { gap: 3 },
  limitRow: { flexDirection:'row', flexWrap:'wrap', alignItems:'center', justifyContent:'space-between', gap:6 },
  limitValue: { fontWeight:'600', maxWidth:'100%', textAlign:'right' },
  flexLabel: { flex:1, minWidth:0 },
  primaryRow: { flexDirection:'row', alignItems:'center', borderTopWidth:StyleSheet.hairlineWidth, minHeight:44, gap:8, paddingVertical:7 },
  quickActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickAction: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  details: { gap: 4 },
  list: { marginTop: 12, marginBottom: 12, gap: 12 },
  sectionCard: { marginBottom: 12 },
});
