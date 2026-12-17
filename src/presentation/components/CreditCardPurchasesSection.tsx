import { hierarchicalChoices, categoryPath } from '../../domain/services/categoryHierarchy';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { commitCreditCardPurchase } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { CreditCard } from '../../domain/entities/CreditCard';
import { cardControlMode, invoiceDatesForMonth } from '../../domain/services/creditCardManagement';
import { CardInvoiceNavigator } from './CardInvoiceNavigator';
import type { CreditCardPurchase } from '../../domain/entities/CreditCardPurchase';
import { calculateCardInvoices, createConsolidatedInvoice, planCreditCardPurchase, type CreditCardPurchaseOperation } from '../../domain/services/creditCardPurchases';
import { calculateInvoiceBalances } from '../../domain/services/creditCardPayments';
import { CreditCardAnticipationModal } from './CreditCardAnticipationModal';
import { InvoicePaymentAccountField } from './InvoicePaymentAccountField';
import { CreditCardInvoicePayments } from './CreditCardInvoicePayments';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { addMonthsToIso, brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { requestDiscard } from './discardChanges';
import { draftChanged } from '../models/dailyExperience';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { MoneyValue } from './MoneyValue';
import { DateInput } from './DateInput';
import { EntryOptions } from './EntryOptions';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { SectionTitle } from './SectionTitle';
import { ChoiceField } from './ChoiceField';
import { DetailDisclosure } from './ModuleMenu';
import { previewCardPurchase } from '../models/accountCardPresentation';
import { resolveChoiceId } from '../models/transactionList';

export function CreditCardPurchasesSection({card, quickEntry, onConsult, initialDueDate}: {card: CreditCard; quickEntry?: boolean; onConsult?: (dueDate: string) => void; initialDueDate?:string}) {
  const cards = useAppSelector(state => state.creditCards.items);
  const purchases = useAppSelector(state => state.creditCardPurchases.items);
  const payments = useAppSelector(state => state.creditCardPayments.items);
  const categories = useAppSelector(state => state.categories.items);
  const mode = cardControlMode(card);
  const today = todayIsoDate();
  const [invoiceDate, setInvoiceDate] = useState(initialDueDate ?? '');
  const [view, setView] = useState<'invoices' | 'purchases'>('invoices');
  const invoices = useMemo(() => calculateCardInvoices(cards, purchases), [cards, purchases]);
  const cardInvoices = calculateInvoiceBalances(invoices, payments, todayIsoDate()).filter(item => item.cardId === card?.id);
  const [honorInitialDueDate,setHonorInitialDueDate] = useState(!!initialDueDate);
  const targetMissing = honorInitialDueDate && !cardInvoices.some(item=>item.dueDate===initialDueDate);
  const invoice = targetMissing ? undefined : cardInvoices.find(item => item.dueDate === invoiceDate) ??
    cardInvoices.find(item => item.outstandingInCents > 0 && item.dueDate >= today) ?? cardInvoices.find(item => item.outstandingInCents > 0) ?? cardInvoices[cardInvoices.length - 1];
  const invoiceIndex = invoice ? cardInvoices.indexOf(invoice) : -1;
  const [visible, setVisible] = useState(false);
  const [formKind,setFormKind] = useState<'invoice'|'purchase'>('purchase');
  const [month,setMonth] = useState(today.slice(0,7));
  const [editing, setEditing] = useState<CreditCardPurchase | null>(null);
  const [description, setDescription] = useState('');
  const [estimated, setEstimated] = useState(false);
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState('');
  const [count, setCount] = useState('1');
  const [installmentMode, setInstallmentMode] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [operation, setOperation] = useState<Extract<CreditCardPurchaseOperation, { type: 'save' | 'delete' | 'consolidate' }> | null>(null);
  const [anticipationPurchaseId, setAnticipationPurchaseId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const expected = useRef({ purchases, cards, categories, payments });
  const activeCategories = categories.filter(item => item.type !== 'income' && (item.isActive || item.id === editing?.categoryId));

  const baseline = useRef<readonly unknown[]>([]);
  const close = (after?: () => void) => requestDiscard(draftChanged(baseline.current,[month,description,amount,date,count,installmentMode,categoryId,estimated]),()=>{setVisible(false);after?.();},busyRef.current);
  function open(purchase: CreditCardPurchase | null, kind: 'invoice' | 'purchase' = mode) {
    if (!card || busyRef.current) return;
    expected.current = { purchases, cards, categories, payments };
    setEditing(purchase);
    setFormKind(purchase ? (purchase.consolidatedInvoice ? 'invoice' : 'purchase') : kind);
    const current = invoiceDatesForMonth(card,today.slice(0,7));
    const openingMonth = purchase?.consolidatedInvoice?.dueDate.slice(0,7) ?? (current.dueDate >= today ? today.slice(0,7) : addMonthsToIso(`${today.slice(0,7)}-01`,1).slice(0,7));
    const openingCategory = purchase?.categoryId ?? resolveChoiceId('', categories.filter(item => item.isActive && item.type !== 'income'));
    baseline.current=[openingMonth,purchase?.description ?? '',purchase?.amountInCents ?? 0,isoDateToBr(purchase?.purchaseDate ?? todayIsoDate()),String(purchase?.installments ?? 1),(purchase?.installments ?? 1)>1,openingCategory,!!purchase?.consolidatedInvoice?.estimatedAmount];
    setMonth(openingMonth);
    setDescription(purchase?.description ?? '');
    setAmount(purchase?.amountInCents ?? 0);
    setEstimated(!!purchase?.consolidatedInvoice?.estimatedAmount);
    setDate(isoDateToBr(purchase?.purchaseDate ?? todayIsoDate()));
    setCount(String(purchase?.installments ?? 1));
    setInstallmentMode((purchase?.installments ?? 1) > 1);
    setCategoryId(openingCategory);
    setOperation(null);
    setError('');
    setVisible(true);
  }

  useEffect(() => { if (quickEntry && card.isActive) open(null); }, [quickEntry]);

  function review() {
    if (!card) return;
    if (formKind === 'invoice') {
      try {
        const draft = createConsolidatedInvoice(card, month, amount, createId('invoice'), new Date().toISOString(),today,editing ?? undefined,estimated);
        const candidate = {type:'save',draft} as const;
        planCreditCardPurchase(expected.current.purchases,expected.current.cards,expected.current.categories,candidate);
        void persist(candidate);
      } catch(cause) {setError(cause instanceof Error ? cause.message : 'Fatura inválida.');}
      return;
    }
    const purchaseDate = brDateToIso(date);
    if (!purchaseDate || !/^\d{1,3}$/.test(count) || (installmentMode && Number(count) < 2)) {
      setError('Informe uma data e um número de parcelas válidos.');
      return;
    }
    const now = new Date().toISOString();
    setError('');
    const candidate: CreditCardPurchaseOperation = { type: 'save', draft: { id: editing?.id ?? createId('purchase'), cardId: editing?.cardId ?? card.id,
      description: description.trim(), amountInCents: amount, purchaseDate, installments: Number(count), categoryId,
      createdAt: editing?.createdAt ?? now, updatedAt: now } };
    try {
      planCreditCardPurchase(expected.current.purchases, expected.current.cards, expected.current.categories, candidate);
      setOperation(candidate);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Compra inválida.');
    }
  }

  async function persist(candidate: NonNullable<typeof operation>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await commitCreditCardPurchase(candidate, expected.current.purchases, expected.current.cards, expected.current.categories, expected.current.payments);
      if(candidate.type === 'save' && candidate.draft.consolidatedInvoice) {setHonorInitialDueDate(false);setInvoiceDate(candidate.draft.consolidatedInvoice.dueDate);setView('invoices');}
      if(candidate.type === 'consolidate') setView('invoices');
      setVisible(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.');
      setOperation(null);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (!card) return null;
  const preview = visible && formKind === 'purchase' && !operation && (!installmentMode || Number(count) >= 2) ? previewCardPurchase(card, amount, count, brDateToIso(date)) : null;
  const cardPurchases = purchases.filter(item => item.cardId === card.id && !item.consolidatedInvoice);
  const consolidated = invoice?.items.length === 1 ? purchases.find(p => p.id === invoice.items[0]?.purchaseId && p.consolidatedInvoice) : undefined;
  const invoiceLinked = invoice ? payments.some(p => p.cardId === card.id && p.dueDate === invoice.dueDate) : false;
  const canConvert = !!invoice && mode === 'invoice' && !consolidated && invoice.items.length === 1 && cardPurchases.some(p => p.id === invoice.items[0]?.purchaseId && p.installments === 1 && !p.anticipations?.length);
  const effectiveView = mode === 'invoice' && !cardPurchases.length ? 'invoices' : view;
  const invoiceFormDates = formKind === 'invoice' ? editing?.consolidatedInvoice ?? invoiceDatesForMonth(card,month) : null;
  const existingMonthInvoice = formKind === 'invoice' && !editing ? cardInvoices.find(i => i.dueDate.slice(0,7) === month) : undefined;
  const existingMonthRecord = existingMonthInvoice?.items.length === 1 ? purchases.find(p => p.id === existingMonthInvoice.items[0]?.purchaseId && p.consolidatedInvoice) : undefined;
  const monthLocked = existingMonthInvoice && payments.some(p=>p.cardId===card.id&&p.dueDate===existingMonthInvoice.dueDate);
  const anticipationPurchase = cardPurchases.find(item => item.id === anticipationPurchaseId);
  return <>
    {quickEntry ? <AppButton title={mode === 'invoice' ? 'Registrar fatura' : 'Registrar compra'} leadingIcon="add-circle-outline" disabled={!card.isActive} onPress={() => open(null)} fullWidth /> : <>
    { (mode === 'purchase' || cardPurchases.length > 0) && <View style={styles.chips}>
      <FilterChip label="Faturas" selected={effectiveView === 'invoices'} onPress={() => setView('invoices')} />
      <FilterChip label={mode === 'invoice' ? 'Compras anteriores' : 'Compras'} selected={effectiveView === 'purchases'} onPress={() => setView('purchases')} />
    </View>}
    {effectiveView === 'invoices' && <AppCard style={styles.card}>
      <SectionTitle title="Faturas" />
      {targetMissing ? <><AppText color="muted">A fatura deste vencimento não está mais disponível.</AppText><AppButton title="Ver outras faturas" variant="secondary" onPress={()=>{setHonorInitialDueDate(false);setInvoiceDate('');}} /></> : !invoice ? <AppText color="muted">Nenhuma fatura gerada.</AppText> : <>
        <CardInvoiceNavigator month={invoice.dueDate.slice(0,7)} previousDisabled={invoiceIndex <= 0} nextDisabled={invoiceIndex >= cardInvoices.length-1}
          onPrevious={() => {setHonorInitialDueDate(false);setInvoiceDate(cardInvoices[invoiceIndex-1]?.dueDate ?? '');}} onNext={() => {setHonorInitialDueDate(false);setInvoiceDate(cardInvoices[invoiceIndex+1]?.dueDate ?? '');}}/>
        <AppCard emphasis style={{ gap: 6 }}>
        <AppText variant="subtitle">Vencimento: {isoDateToBr(invoice.dueDate)} · {invoice.status === 'paid' ? 'Paga' : invoice.status === 'overdue' ? 'Vencida' : invoice.status === 'closed' ? 'Fechada' : 'Aberta'}</AppText>
        <AppText variant="caption" color="muted">Fechamento: {isoDateToBr(invoice.closingDate)}</AppText>
        <AppText variant="caption" color="muted">{invoice.estimatedAmount ? 'Saldo a pagar · valor estimado' : 'Saldo a pagar'}</AppText>
        <MoneyValue value={formatCurrency(invoice.outstandingInCents)} variant="hero" color={invoice.outstandingInCents > 0 ? "expense" : "income"}/>
        <AppText variant="caption">Total: {formatCurrency(invoice.totalInCents)} · Pago: {formatCurrency(invoice.paidInCents)}</AppText>
        </AppCard>
        <InvoicePaymentAccountField key={JSON.stringify([invoice.cardId,invoice.dueDate])} cardId={invoice.cardId} dueDate={invoice.dueDate} outstanding={invoice.outstandingInCents} />
        {consolidated && <><AppText color="muted" variant="caption">Total informado, sem compras individuais.</AppText><AppButton title={invoice.estimatedAmount ? "Atualizar valor da fatura" : "Editar fatura"} variant="outline" disabled={invoiceLinked} onPress={() => open(consolidated)} fullWidth />
          {invoiceLinked && <AppText variant="caption" color="muted">Fatura com pagamento registrado. Corrija os pagamentos antes de alterar o total.</AppText>}</>}
        {canConvert && <AppButton title="Converter registro em fatura" variant="secondary" onPress={() => {const source = cardPurchases.find(p => p.id === invoice.items[0]?.purchaseId); if(source) {open(source);setOperation({type:'consolidate',id:source.id});}}} fullWidth/>}
        <CreditCardInvoicePayments key={JSON.stringify([invoice.cardId, invoice.dueDate])} invoice={invoice} />
        {!consolidated && <DetailDisclosure key={JSON.stringify([invoice.cardId, invoice.dueDate])} title={`Itens da fatura (${invoice.items.length})`}>
        {invoice.items.map(item => <AppCard key={`${item.purchaseId}-${item.installment}`} style={styles.row}>
          <AppText>{item.description} · {item.installment}/{item.totalInstallments}</AppText>
          <AppText variant="caption" color="muted">{categoryPath(categories,item.categoryId)} · {formatCurrency(item.amountInCents)}</AppText>
          {item.originalDueDate && <AppText variant="caption" color="muted">Antecipada em {isoDateToBr(item.anticipationDate!)} · Vencimento original: {isoDateToBr(item.originalDueDate)} · Desconto: {formatCurrency(item.discountInCents ?? 0)}</AppText>}
        </AppCard>)}
        </DetailDisclosure>}
      </>}
      </AppCard>}
      {effectiveView === 'purchases' && <AppCard style={styles.card}>
      <AppText variant="subtitle">Compras registradas ({cardPurchases.length})</AppText>
      {cardPurchases.length === 0 && <AppText color="muted">Nenhuma compra registrada.</AppText>}
      {cardPurchases.map(item => <AppCard key={item.id} style={styles.row}>
        <AppText variant="subtitle">{item.description}</AppText>
        <AppText variant="subtitle" color="expense">{formatCurrency(item.amountInCents)}</AppText>
        <AppText variant="caption" color="muted">{isoDateToBr(item.purchaseDate)} · {item.installments} parcela(s)</AppText>
        <AppButton title="Editar ou excluir" variant="outline" leadingIcon="create-outline" disabled={!!item.anticipations?.length} onPress={() => open(item)} />
        {!!item.anticipations?.length && <AppText variant="caption" color="muted">Corrija as antecipações antes de editar ou excluir a compra.</AppText>}
        {item.installments > 1 && (card.isActive || !!item.anticipations?.length) && <AppButton title="Antecipações de parcelas" variant="outline" leadingIcon="calendar-outline" onPress={() => setAnticipationPurchaseId(item.id)} />}
      </AppCard>)}
      </AppCard>}
    </>}
    {anticipationPurchase && <CreditCardAnticipationModal card={card} purchase={anticipationPurchase} onClose={() => setAnticipationPurchaseId(null)} />}
    <FinancialFormSheet visible={visible} title={operation ? 'Confirmar operação' : formKind === 'invoice' ? (editing ? 'Editar fatura' : 'Registrar fatura') : editing ? 'Editar compra' : 'Registrar compra'} onClose={()=>close()} busy={busy} bodyKey={operation ? 'review' : 'form'} footer={operation ? <>
      <AppButton title="Confirmar" variant={operation.type === 'delete' ? 'danger' : 'primary'} onPress={() => {if(operation) void persist(operation);}} isLoading={busy} fullWidth />
      <AppButton title="Voltar" variant="ghost" disabled={busy} onPress={() => operation.type === 'consolidate' ? close() : setOperation(null)} fullWidth />
    </> : <>
      {!(formKind==='invoice' && existingMonthInvoice) && <AppButton title={formKind==='invoice'?'Salvar fatura':'Revisar compra'} onPress={review} isLoading={busy} fullWidth/>}
      <AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={()=>close()} fullWidth/>
    </>}>
        {operation ? <>
          <AppText>{operation.type === 'delete' ? (formKind === 'invoice' ? 'A fatura informada será excluída. O histórico de outras faturas será preservado.' : 'A compra e todas as parcelas serão excluídas. Esta ação não pode ser desfeita.')
            : operation.type === 'consolidate' ? `Confirma que ${editing?.description} representa o total da fatura e não uma compra individual? Valor, vencimento e pagamentos serão preservados.`
            : operation.draft.consolidatedInvoice ? `${formatCurrency(operation.draft.amountInCents)} · Vencimento ${isoDateToBr(operation.draft.consolidatedInvoice.dueDate)}. Será registrado apenas o compromisso da fatura, sem saída bancária.`
            : `${operation.draft.description} · ${formatCurrency(operation.draft.amountInCents)} em ${operation.draft.installments} parcela(s). As faturas serão recalculadas.`}</AppText>
        </> : formKind === 'invoice' && invoiceFormDates ? <>
          <AppText variant="subtitle">{card.name}</AppText>
          <AppText color="muted" variant="caption">Informe o total da fatura. Não registre as compras novamente.</AppText>
          <AppText variant="caption">Mês do vencimento</AppText>
          <CardInvoiceNavigator month={month} previousDisabled={!!editing} nextDisabled={!!editing} onPrevious={() => setMonth(m=>addMonthsToIso(`${m}-01`,-1).slice(0,7))} onNext={() => setMonth(m=>addMonthsToIso(`${m}-01`,1).slice(0,7))}/>
          <AppText>Vencimento: {isoDateToBr(invoiceFormDates.dueDate)}</AppText>
          <AppText variant="caption" color="muted">Fechamento: {isoDateToBr(invoiceFormDates.closingDate)}</AppText>
          {existingMonthInvoice ? <AppCard style={{gap:8}}><AppText variant="subtitle">Fatura já registrada</AppText><AppText>{formatCurrency(existingMonthInvoice.totalInCents)}</AppText>
            <AppText variant="caption" color="muted">{existingMonthRecord ? monthLocked ? 'Há pagamento registrado. Corrija o pagamento antes de alterar o total.' : 'Edite esta fatura em vez de cadastrar outra.' : 'O mês possui compras detalhadas. Escolha outro mês ou consulte a fatura existente.'}</AppText>
            {existingMonthRecord && !monthLocked && <AppButton title="Editar fatura existente" onPress={()=>close(()=>open(existingMonthRecord))} fullWidth/>}
            <AppButton title="Consultar fatura" variant="secondary" onPress={()=>close(()=>{setHonorInitialDueDate(false);setInvoiceDate(existingMonthInvoice.dueDate);setView('invoices');if (quickEntry) onConsult?.(existingMonthInvoice.dueDate);})} fullWidth/>
          </AppCard> : <><MoneyInput label="Valor total da fatura" valueInCents={amount} onChangeValue={setAmount}/>
            <EntryOptions label="Valor informado" value={estimated ? 'estimated' : 'confirmed'} onChange={value => setEstimated(value === 'estimated')} options={[
              { id:'confirmed', label:'Confirmado' }, { id:'estimated', label:'Estimado' },
            ]} />
            {estimated && <AppText color="muted" variant="caption">A previsão usa este valor até você confirmar o total real da fatura.</AppText>}
          </>}
          {editing && <AppButton title="Excluir fatura" variant="danger" disabled={busy} onPress={()=>{setOperation({type:'delete',id:editing.id});setError('');}} fullWidth/>}
        </> : <>
          <AppText color="muted">Cartão: {card.name}</AppText>
          <FormTextInput label="Descrição" value={description} onChangeText={setDescription} maxLength={120} />
          <MoneyInput label="Valor total da compra" valueInCents={amount} onChangeValue={setAmount} />
          <DateInput label="Data da compra" value={date} onChangeText={setDate} />
          <View style={styles.chips}>
            <FilterChip label="À vista" selected={!installmentMode} onPress={() => { setInstallmentMode(false); setCount('1'); }} />
            <FilterChip label="Parcelada" selected={installmentMode} onPress={() => { if (!installmentMode) { setInstallmentMode(true); setCount('2'); } }} />
          </View>
          {installmentMode && <FormTextInput label="Número de parcelas (2 a 360)" value={count} onChangeText={setCount} maxLength={3} keyboardType="number-pad" />}
          <ChoiceField label="Categoria" value={categoryId} hierarchical options={hierarchicalChoices(categories,activeCategories)} onChange={setCategoryId} />
          {preview && <AppCard style={{ gap: 4 }}>
            <AppText color="muted" variant="caption">Prévia da compra</AppText>
            <AppText variant="subtitle" color="primary">{preview.installments === 1 ? formatCurrency(preview.maximumInCents) : `${preview.installments}x de ${formatCurrency(preview.minimumInCents)}${preview.maximumInCents !== preview.minimumInCents ? ` a ${formatCurrency(preview.maximumInCents)}` : ''}`}</AppText>
            <AppText variant="caption">Primeiro vencimento: {isoDateToBr(preview.firstDueDate)}</AppText>
            {preview.installments > 1 && <AppText variant="caption">Último vencimento: {isoDateToBr(preview.lastDueDate)}</AppText>}
          </AppCard>}
          {editing && <AppButton title="Excluir compra" variant="danger" onPress={() => { setError(''); setOperation({ type: 'delete', id: editing.id }); }} fullWidth />}
        </>}
        {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
      </FinancialFormSheet>
  </>;
}

const styles = StyleSheet.create({
  card: { gap: 12, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  row: { gap: 4, marginBottom: 8 },
});
