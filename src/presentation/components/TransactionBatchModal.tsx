import { categoryPath, hierarchicalChoices } from '../../domain/services/categoryHierarchy';
import { ChoiceField } from './ChoiceField';
import { useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Account } from '../../domain/entities/Account';
import type { Category } from '../../domain/entities/Category';
import type { FinancialTransaction } from '../../domain/entities/Transaction';
import { planTransactionBatch, type BatchOperation } from '../../domain/services/transactionBatch';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { formatCurrency } from '../../shared/utils/currency';
import { AppModal } from './AppModal';
import { AppText } from './AppText';
import { AppButton } from './AppButton';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { DateInput } from './DateInput';
import { MoneyInput } from './MoneyInput';
import { KeyboardAwareScrollView } from './KeyboardAwareScrollView';
import { useAppTheme } from '../theme/AppThemeProvider';

export interface BatchSession {
  ids: string[];
  items: FinancialTransaction[];
  accounts: Account[];
  categories: Category[];
  payoff?: boolean;
}
type Mode = 'edit' | 'delete' | 'paid' | 'pending' | 'advance' | 'payoff';
type Field = 'description' | 'amountInCents' | 'date' | 'accountId' | 'categoryId' | 'notes';
const fieldLabels: Record<Field, string> = { description: 'Descrição', amountInCents: 'Valor', date: 'Data', accountId: 'Conta', categoryId: 'Categoria', notes: 'Observação' };

export function TransactionBatchModal({ session, onClose, onCommit }: {
  session: BatchSession; onClose: () => void; onCommit: (operation: BatchOperation) => Promise<void>;
}) {
  const { theme } = useAppTheme();
  const { height } = useWindowDimensions();
  const [mode, setMode] = useState<Mode>(session.payoff ? 'payoff' : 'edit');
  const [field, setField] = useState<Field>('description');
  const [text, setText] = useState('');
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(isoDateToBr(todayIsoDate()));
  const [reference, setReference] = useState('');
  const [confirmation, setConfirmation] = useState<{ operation: BatchOperation; message: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const selection = new Set(session.ids);
  const selected = session.items.filter(item => selection.has(item.id));
  const eligibleAdvance = selected.every(item => item.installment && item.type === 'expense' && item.status === 'pending');
  const switchField = (next: Field) => { setField(next); setText(''); setAmount(0); setReference(''); setDate(''); setError(''); };
  const switchMode = (next: Mode) => { setMode(next); setDate(next === 'advance' ? isoDateToBr(todayIsoDate()) : ''); setError(''); };
  const review = () => {
    try {
      let operation: BatchOperation;
      if (mode === 'edit') {
        const changes = field === 'amountInCents' ? { amountInCents: amount }
          : field === 'date' ? { date: brDateToIso(date) ?? '' }
          : field === 'accountId' ? { accountId: reference }
          : field === 'categoryId' ? { categoryId: reference }
          : field === 'notes' ? { notes: text.trim() || undefined } : { description: text.trim() };
        operation = { kind: 'edit', changes };
      } else if (mode === 'delete') operation = { kind: 'delete' };
      else if (mode === 'paid' || mode === 'pending') operation = { kind: 'status', status: mode };
      else operation = { kind: 'settle', date: brDateToIso(date) ?? '', mode: mode === 'payoff' ? 'all' : 'selected' };
      const plan = planTransactionBatch(session.items, session.ids, operation, session.accounts, session.categories);
      if (!plan.affectedCount) throw new Error('Nenhum lançamento será alterado.');
      const editValue = field === 'amountInCents' ? formatCurrency(amount) : field === 'date' ? date
        : field === 'accountId' ? session.accounts.find(item => item.id === reference)?.name
        : field === 'categoryId' ? categoryPath(session.categories,reference) : text.trim() || '(vazio)';
      const message = `${plan.affectedCount} lançamento(s) ${mode === 'delete' ? 'serão excluídos definitivamente' : 'serão atualizados'}. ` +
        (plan.preservedPaidCount ? `${plan.preservedPaidCount} registro(s) pagos ou recebidos serão preservados. ` : '') +
        (operation.kind === 'settle' ? `Total nominal: ${formatCurrency(plan.settlementTotal)}. Data de pagamento: ${isoDateToBr(operation.date)}. Os vencimentos serão substituídos pela data informada e as parcelas marcadas como pagas. As contas originais serão mantidas. Sem descontos ou juros calculados. ` : '') +
        (operation.kind === 'status' ? 'As datas e os valores permanecem iguais. ' : '') +
        (operation.kind === 'edit' ? `Campo: ${fieldLabels[field]}. Novo valor: ${editValue}. Apenas o campo escolhido será alterado. ` : '') +
        'Nenhuma ocorrência futura será alterada automaticamente.';
      setError(''); setConfirmation({ operation, message });
    } catch (err) { setError(err instanceof Error ? err.message : 'Operação inválida.'); }
  };
  const confirm = async () => {
    if (!confirmation || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try { await onCommit(confirmation.operation); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível salvar.'); setConfirmation(null); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const close = () => { if (!busyRef.current) onClose(); };
  return (
    <AppModal visible presentation="bottom" onRequestClose={close} dismissOnBackdropPress={false}
      maxWidth={620} contentStyle={{ maxHeight: height * 0.90, padding: theme.spacing.lg }}>
      <AppText variant="title">{confirmation ? 'Confirmar operação?' : session.payoff ? 'Quitar parcelamento' : 'Operações em massa'}</AppText>
      <KeyboardAwareScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <AppText color="muted">{session.ids.length} lançamento(s) {session.payoff ? 'pendentes da série, em todos os ciclos' : 'selecionados'}. </AppText>
          {confirmation ? <AppText>{confirmation.message}</AppText> : <>
            {!session.payoff && <View style={styles.chips}>
              {([['edit', 'Editar'], ['delete', 'Excluir'], ['paid', 'Efetivar'], ['pending', 'Marcar pendente'], ...(eligibleAdvance ? [['advance', 'Antecipar parcelas']] : [])] as [Mode, string][]).map(([value, label]) =>
                <FilterChip key={value} label={label} selected={mode === value} onPress={() => switchMode(value)} />)}
            </View>}
            {(mode === 'edit' || mode === 'delete') && <AppText color="muted">Somente os pendentes selecionados serão alterados. Para encerrar recorrências, use a exclusão por série.</AppText>}
            {mode === 'edit' && <>
              <View style={styles.chips}>{(Object.keys(fieldLabels) as Field[]).map(key => <FilterChip key={key} label={fieldLabels[key]} selected={field === key} onPress={() => switchField(key)} />)}</View>
              {(field === 'description' || field === 'notes') && <FormTextInput label={fieldLabels[field]} value={text} onChangeText={setText} maxLength={field === 'description' ? 80 : 250} />}
              {field === 'amountInCents' && <MoneyInput label="Novo valor de cada lançamento" valueInCents={amount} onChangeValue={setAmount} />}
              {field === 'date' && <DateInput label="Nova data de todos os selecionados" value={date} onChangeText={setDate} />}
              {field === 'accountId' && <View style={styles.chips}>
                {session.accounts.filter(item=>item.isActive).map(item=><FilterChip key={item.id} label={item.name} selected={reference===item.id} onPress={()=>setReference(item.id)}/>)}
              </View>}
              {field === 'categoryId' && <ChoiceField label="Categoria" value={reference} hierarchical options={hierarchicalChoices(session.categories,session.categories.filter(c=>c.isActive && selected.every(t=>c.type==='both'||c.type===t.type)))} onChange={setReference}/> }
            </>}
            {(mode === 'advance' || mode === 'payoff') && <>
              <AppText color="muted">Registre pagamentos já realizados pelo valor nominal das parcelas, sem cálculo de descontos. A data original será substituída pela data de pagamento.</AppText>
              <DateInput label="Data do pagamento" value={date} onChangeText={setDate} />
            </>}
            {(mode === 'paid' || mode === 'pending') && <AppText color="muted">Altera somente a situação dos lançamentos selecionados, inclusive os pagos ou recebidos. Valores e datas serão mantidos.</AppText>}
          </>}
          {error ? <AppText color="expense">{error}</AppText> : null}
          <AppButton title={busy ? 'Salvando...' : confirmation ? 'Confirmar operação' : 'Revisar operação'} variant={confirmation && mode === 'delete' ? 'danger' : 'primary'} disabled={busy} onPress={confirmation ? confirm : review} fullWidth />
          <AppButton title={confirmation ? 'Voltar' : 'Cancelar'} variant="ghost" disabled={busy} onPress={confirmation ? () => setConfirmation(null) : close} fullWidth />
        </View>
      </KeyboardAwareScrollView>
    </AppModal>
  );
}
const styles = StyleSheet.create({ content: { gap: 12, paddingTop: 12 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } });
