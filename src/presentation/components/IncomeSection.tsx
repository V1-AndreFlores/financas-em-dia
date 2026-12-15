import { categoryPath } from '../../domain/services/categoryHierarchy';
import { legacyIncomeCategory, suggestedIncomeCategory } from '../../domain/services/incomeManagement';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/AppThemeProvider';
import { salaryComposition, salaryMonthLabel } from '../models/salaryPresentation';
import { commitIncome } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { ComplementaryIncomeKind, IncomeRecord, IncomeReceipt } from '../../domain/entities/IncomeRecord';
import { COMPLEMENTARY_INCOME_LABELS, incomeNet } from '../../domain/services/incomeManagement';
import { findIncomeReceiptMatches, summarizeIncomeDetails } from '../../domain/services/incomeReview';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { addMonthsToIso, brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { SalaryFormSheet } from './SalaryFormSheet';
import { SalaryMonthField } from './SalaryMonthField';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { DetailDisclosure } from './ModuleMenu';

const DEDUCTIONS = { inss: 'INSS', irrf: 'IRRF', payroll: 'Consignados', other: 'Outros descontos' } as const;
const STATUSES = { pending: 'A receber', paid: 'Recebido', recordOnly: 'Já lançado (somente informação)' } as const;
const toForm = (r: IncomeRecord): IncomeRecord => ({ ...r, receipts: r.receipts.map(p => ({ ...p, date: isoDateToBr(p.date) })) });

export function IncomeSection() {
  const categories=useAppSelector(state=>state.categories.items);
  const records = useAppSelector(state => state.income.items);
  const accounts = useAppSelector(state => state.accounts.items);
  const transactions = useAppSelector(state => state.transactions.items);
  const { theme } = useAppTheme();
  const [draft, setDraft] = useState<IncomeRecord | null>(null);
  const [visible, setVisible] = useState(false);
  const [confirm, setConfirm] = useState<'save' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [expandedReceipt, setExpandedReceipt] = useState<string | null>(null);
  const [filterMonth, setFilterMonth] = useState(() => [...records].sort((a,b) => b.month.localeCompare(a.month))[0]?.month ?? todayIsoDate().slice(0, 7));
  const expected = useRef({ records, accounts, transactions });
  const busyRef = useRef(false);
  const sources = [...new Set(records.map(r => r.source))].sort((a,b) => a.localeCompare(b));
  const selected = records.filter(r => r.month === filterMonth);
  const salaryRecords = selected.filter(r => !r.complement);
  const extraRecords = selected.filter(r => r.complement);
  const summary = summarizeIncomeDetails(selected);
  const composition = salaryComposition(salaryRecords);

  function open(previous: IncomeRecord) {
    if (busyRef.current) return;
    expected.current = { records, accounts, transactions };
    setDraft(toForm(previous)); setError(''); setConfirm(null); setReviewed(false); setAdvanced(false); setExpandedReceipt(null); setVisible(true);
  }
  function close() { if (!busyRef.current) { setVisible(false); setConfirm(null); } }
  function update(patch: Partial<IncomeRecord>) { if (!busyRef.current) setDraft(r => r ? { ...r, ...patch } : r); }
  function changeReceipt(id: string, patch: Partial<IncomeReceipt>) {
    if (!busyRef.current) setDraft(r => r ? { ...r, receipts: r.receipts.map(p => p.id === id ? { ...p, ...patch } : p) } : r);
  }
  function addReceipt(kind: IncomeReceipt['kind']) {
    if (!draft || draft.receipts.length >= 20 || (draft.complement && kind === 'benefit')) return;
    const eligibleAccounts = accounts.filter(a => a.isActive && (a.type === 'benefit') === (kind === 'benefit'));
    const eligible = eligibleAccounts.length === 1 ? eligibleAccounts[0] : undefined;
    const remainder = incomeNet(draft) - draft.receipts.filter(p => p.kind === 'salary').reduce((s,p) => s+p.amountInCents,0);
    const count = draft.receipts.filter(p => p.kind === 'salary').length;
    const description = kind === 'benefit' ? 'Benefício' : draft.complement
      ? draft.complement.kind === 'thirteenth' && count < 2 ? `${count + 1}ª parcela do décimo terceiro` : COMPLEMENTARY_INCOME_LABELS[draft.complement.kind]
      : count ? 'Complemento salarial' : 'Salário / adiantamento';
    const id = createId('receipt');
    update({ receipts: [...draft.receipts, { id, kind, description,
      amountInCents: kind === 'salary' ? Math.max(0,remainder) : 0, date: isoDateToBr(todayIsoDate()), accountId: eligible?.id ?? '', status: 'pending' }] });
    setExpandedReceipt(id);
  }
  async function submit() {
    if (busyRef.current || !draft || !confirm) return;
    busyRef.current = true; setBusy(true); setError('');
    try {
      if (confirm === 'delete') await commitIncome({ type: 'delete', id: draft.id }, expected.current.records, expected.current.accounts, expected.current.transactions);
      else {
        if (hasNewMatches && !reviewed) throw new Error('Confira os possíveis recebimentos duplicados antes de salvar.');
        const receipts = draft.receipts.map(p => {
          const date = brDateToIso(p.date);
          if (!date) throw new Error('Informe datas válidas em todos os recebimentos.');
          return { ...p, description: p.description.trim(), date };
        });
        await commitIncome({ type: 'save', draft: { ...draft, source: draft.source.trim(), month: draft.month.trim(), ...(draft.complement ? { complement: { ...draft.complement, reference: draft.complement.reference.trim() } } : {}), receipts, updatedAt: new Date().toISOString() } }, expected.current.records, expected.current.accounts, expected.current.transactions);
        setFilterMonth(draft.month.trim());
      }
      setVisible(false); setConfirm(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível gravar.'); setConfirm(null); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const net = draft ? incomeNet(draft) : 0;
  const salaryTotal = draft?.receipts.filter(p=>p.kind==='salary').reduce((s,p)=>s+p.amountInCents,0) ?? 0;
  const matchesFor = (p: IncomeReceipt) => {
    const date = brDateToIso(p.date);
    return date ? findIncomeReceiptMatches({ ...p, date }, draft?.id ?? '', transactions, records) : [];
  };
  const draftSummary = summarizeIncomeDetails(draft ? [draft] : []);
  const hasNewMatches = !!draft?.receipts.some(p => p.status !== 'recordOnly' && matchesFor(p).length > 0);
  const deductionsTotal = draft ? Object.values(draft.deductions).reduce((total, v) => total + v, 0) : 0;
  return <>
    <View style={[styles.monthRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" style={styles.monthArrow} onPress={() => setFilterMonth(m => addMonthsToIso(`${m}-01`, -1).slice(0, 7))}>
        <Ionicons name="chevron-back" size={22} color={theme.colors.primary}/>
      </Pressable>
      <AppText style={styles.monthLabel}>{salaryMonthLabel(filterMonth)}</AppText>
      <Pressable accessibilityRole="button" accessibilityLabel="Próximo mês" style={styles.monthArrow} onPress={() => setFilterMonth(m => addMonthsToIso(`${m}-01`, 1).slice(0, 7))}>
        <Ionicons name="chevron-forward" size={22} color={theme.colors.primary}/>
      </Pressable>
    </View>
    <AppText variant="caption" color="muted">Registros detalhados de versões anteriores. Para novos salários, benefícios ou outras entradas, use Adicionar → Receita. Os recebimentos existentes continuam contabilizados normalmente.</AppText>
    <AppCard style={styles.card}>
      <View style={styles.heading}>
        <View style={[styles.icon,{backgroundColor:theme.colors.accentSurface}]}><Ionicons name="document-text-outline" size={24} color={theme.colors.primary}/></View>
        <View style={styles.grow}><AppText variant="subtitle">Composição salarial</AppText><AppText variant="caption" color="muted">Holerites do mês de referência</AppText></View>
      </View>
      {composition ? <>
        <AppText variant="caption" color="muted">Líquido detalhado</AppText>
        <AppText variant="hero" color="income">{formatCurrency(composition.net)}</AppText>
        <View style={styles.metrics}>
          <View style={[styles.metric,{backgroundColor:theme.colors.surfaceSecondary,borderColor:theme.colors.border}]}><AppText variant="caption" color="muted">Bruto</AppText><AppText variant="subtitle">{formatCurrency(composition.gross)}</AppText></View>
          <View style={[styles.metric,{backgroundColor:theme.colors.surfaceSecondary,borderColor:theme.colors.border}]}><AppText variant="caption" color="muted">Descontos</AppText><AppText variant="subtitle" color="expense">{formatCurrency(composition.deductionTotal)}</AppText></View>
        </View>
        <AppText variant="caption" color="muted">{composition.count} {composition.count===1?'holerite':'holerites'} · Não somar aos lançamentos salariais.</AppText>
        <DetailDisclosure title="Demonstrativo de descontos">
          {(Object.keys(DEDUCTIONS) as (keyof typeof DEDUCTIONS)[]).map(key=><View key={key} style={[styles.detailRow,{borderBottomColor:theme.colors.border}]}><AppText style={styles.grow}>{DEDUCTIONS[key]}</AppText><AppText color="expense" style={styles.amount}>{formatCurrency(composition.deductions[key])}</AppText></View>)}
        </DetailDisclosure>
      </> : <AppText variant="caption" color="muted">Nenhum holerite anterior neste mês de referência.</AppText>}
      {!!salaryRecords.length && <DetailDisclosure title="Ver holerites cadastrados">
        {salaryRecords.map(r => <View key={r.id} style={[styles.item,{borderTopWidth:1,borderTopColor:theme.colors.border}]}>
          <AppText variant="subtitle">{r.source}</AppText>
          <AppText>Bruto: {formatCurrency(r.grossInCents)} · Líquido: {formatCurrency(incomeNet(r))}</AppText>
          <AppButton title="Editar holerite" variant="outline" leadingIcon="create-outline" onPress={() => open(r)} />
        </View>)}
      </DetailDisclosure>}
      <AppText variant="caption" color="muted">Ao corrigir um registro anterior, escolha Já lançado se o crédito já existir em Lançamentos.</AppText>
    </AppCard>
    <AppCard style={styles.card}>
      <View style={styles.heading}>
        <View style={[styles.icon,{backgroundColor:theme.colors.accentSurface}]}><Ionicons name="gift-outline" size={24} color={theme.colors.primary}/></View>
        <View style={styles.grow}><AppText variant="subtitle">Receitas complementares</AppText><AppText variant="caption" color="muted">Décimo terceiro, férias e outras receitas</AppText></View>
      </View>
      <AppText variant="title" color="income">{formatCurrency(summary.complementaryNet)}</AppText>
      <AppText variant="caption" color="muted">Líquido detalhado no mês de referência, incluindo créditos já lançados.</AppText>
      {extraRecords.map(r => <View key={r.id} style={[styles.item,{borderTopWidth:1,borderTopColor:theme.colors.border}]}>
        <AppText variant="subtitle">{COMPLEMENTARY_INCOME_LABELS[r.complement!.kind]}</AppText>
        <AppText>{r.source} · {formatCurrency(incomeNet(r))}</AppText>
        <AppText variant="caption" color="muted">{r.complement!.reference}</AppText>
        <AppButton title="Ver / editar recebimentos" variant="outline" leadingIcon="create-outline" onPress={() => open(r)} />
      </View>)}
      <View style={[styles.detailRow,{borderBottomColor:theme.colors.border}]}>
        <Ionicons name="card-outline" size={22} color={theme.colors.primary}/><AppText style={styles.grow}>Benefícios do holerite</AppText><AppText variant="subtitle" style={styles.amount}>{formatCurrency(summary.benefits)}</AppText>
      </View>
      <AppText variant="caption" color="muted">Benefícios ficam separados do dinheiro em conta.</AppText>
    </AppCard>
    <SalaryFormSheet visible={visible} onClose={close} busy={busy} bodyKey={confirm ?? 'edit'} title={confirm === 'delete' ? 'Excluir composição?' : confirm === 'save' ? 'Confirmar composição?' : draft?.complement ? 'Editar receita complementar' : 'Editar composição'}>
        {draft && (confirm ? <>
          <AppText>{confirm === 'delete' ? 'Os créditos desta composição serão removidos dos saldos e projeções. Lançamentos manuais não serão alterados.' : 'Confira os valores e como serão contabilizados. Alterações também podem corrigir créditos já recebidos.'}</AppText>
          <AppText>{draft.source} · {draft.month} · Líquido {formatCurrency(net)}</AppText>
          {draft.complement && <AppText>{COMPLEMENTARY_INCOME_LABELS[draft.complement.kind]} · {draft.complement.reference}</AppText>}
          {confirm === 'save' && <>
            <AppText>Recebidos (caixa): {formatCurrency(draftSummary.received)}</AppText>
            <AppText>A receber (previsão): {formatCurrency(draftSummary.pending)}</AppText>
            <AppText>Já lançados (sem nova entrada): {formatCurrency(draftSummary.recordOnly)}</AppText>
            <AppText>Benefícios separados: {formatCurrency(draftSummary.benefits)}</AppText>
            {draft.receipts.map(p => <View key={p.id} style={styles.item}>
              <AppText>{p.description} · {formatCurrency(p.amountInCents)}</AppText>
              <AppText variant="caption" color="muted">{p.date} · {accounts.find(a => a.id === p.accountId)?.name ?? 'Conta não selecionada'} · {STATUSES[p.status]}</AppText>
              {p.status !== 'recordOnly' && matchesFor(p).map((match,i) => <AppText key={`${match.id}-${i}`} color="expense" variant="caption">Possível duplicidade: {match.description} ({match.origin}, {match.status === 'paid' ? 'recebido' : 'previsto'}).</AppText>)}
            </View>)}
            {hasNewMatches && <>
              <AppText color="expense">Se for o mesmo crédito, volte e escolha Já lançado. Confirme somente créditos distintos; a proteção existente de salários continua ativa.</AppText>
              <FilterChip label="Conferi: são créditos distintos" selected={reviewed} onPress={() => setReviewed(v => !v)} />
            </>}
          </>}
          {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
          <AppButton title={confirm === 'delete' ? 'Confirmar exclusão' : 'Confirmar gravação'} variant={confirm==='delete'?'danger':'primary'} onPress={() => void submit()} isLoading={busy} disabled={confirm === 'save' && hasNewMatches && !reviewed} fullWidth />
          <AppButton title="Voltar" variant="ghost" disabled={busy} onPress={() => setConfirm(null)} fullWidth />
        </> : <>
          <FormTextInput label="Fonte de renda / empregador" leadingIcon="briefcase-outline" compact value={draft.source} onChangeText={source=>update({source})} maxLength={100} editable={!busy} />
          {!!sources.length && <ChoiceField label="Usar fonte já cadastrada (opcional)" icon="briefcase-outline" compact value={draft.source} options={sources.map(source => ({id:source,name:source}))} onChange={source => update({source})} />}
          <SalaryMonthField value={draft.month} onChange={month=>update({month})} disabled={busy} />
          {draft.complement && <>
            <ChoiceField label="Tipo de receita" icon="gift-outline" compact value={draft.complement.kind} options={(Object.keys(COMPLEMENTARY_INCOME_LABELS) as ComplementaryIncomeKind[]).map(kind => ({id:kind,name:COMPLEMENTARY_INCOME_LABELS[kind]}))} onChange={value => {
              const kind = value as ComplementaryIncomeKind;
              update({ complement: { kind, reference: draft.complement!.reference, ...(kind === 'vacation' ? { vacationThirdInCents: draft.complement?.vacationThirdInCents ?? 0 } : {}) } });
            }} />
            <FormTextInput label="Referência (ex.: 13º de 2026, período de férias, comprovante)" value={draft.complement.reference} onChangeText={reference=>update({complement:{...draft.complement!,reference}})} maxLength={100} editable={!busy}/>
            <AppText variant="caption" color="muted">{draft.complement.kind === 'thirteenth' ? 'Inclua as duas parcelas na mesma receita, se houver.' : 'Informe apenas o valor adicional, sem repetir o salário.'}</AppText>
          </>}
          <MoneyInput label={draft.complement?.kind === 'vacation' ? 'Bruto de férias (incluindo adicional)' : 'Renda bruta'} emphasis tone="income" compact valueInCents={draft.grossInCents} onChangeValue={grossInCents=>update({grossInCents})} />
          {draft.complement?.kind === 'vacation' && <>
            <MoneyInput label="Adicional de 1/3 de férias (incluído no bruto)" valueInCents={draft.complement.vacationThirdInCents ?? 0} onChangeValue={vacationThirdInCents=>update({complement:{...draft.complement!,vacationThirdInCents}})} />
            <AppText>Base sem adicional: {formatCurrency(draft.grossInCents-(draft.complement.vacationThirdInCents ?? 0))}</AppText>
          </>}
          <AppButton title={advanced ? 'Ocultar descontos' : 'Informar descontos'} variant="outline" leadingIcon="calculator-outline"
            description="INSS, IRRF e outros descontos" summary={{label:'Total dos descontos',value:formatCurrency(deductionsTotal),tone:'expense'}}
            accessibilityState={{expanded:advanced}} disabled={busy} onPress={() => setAdvanced(v => !v)} fullWidth />
          {advanced && <AppCard style={styles.formGroup}>{(Object.keys(DEDUCTIONS) as (keyof typeof DEDUCTIONS)[]).map(key=><MoneyInput key={key} tone="expense" compact label={DEDUCTIONS[key]} valueInCents={draft.deductions[key]} onChangeValue={v=>update({deductions:{...draft.deductions,[key]:v}})} />)}</AppCard>}
          <AppCard emphasis style={styles.card}>
            <AppText color="muted">Líquido calculado</AppText>
            <AppText variant="title" color={net < 0 ? 'expense' : 'income'}>{formatCurrency(net)}</AppText>
            <AppText>Distribuído: {formatCurrency(salaryTotal)}</AppText>
            {net !== salaryTotal && <AppText color="expense">{net > salaryTotal ? 'Falta distribuir' : 'Distribuído a mais'}: {formatCurrency(Math.abs(net-salaryTotal))}</AppText>}
          </AppCard>
          <AppText variant="subtitle" style={styles.formHeading}>{draft.complement ? 'Recebimentos' : 'Recebimentos e benefícios'}</AppText>
          <AppText variant="caption" color="muted">Adiantamento não é desconto. Para não repetir uma entrada, escolha Já lançado.</AppText>
          <AppText variant="caption" color="muted">Novos créditos recebem classificação automática quando identificável. Créditos antigos mantêm a classificação original. Benefícios e valores já lançados não são duplicados.</AppText>
          {draft.receipts.map((p,i)=><AppCard key={p.id} style={styles.formGroup}>
            <AppText variant="subtitle">{p.kind==='salary'?(draft.complement?'Recebimento':'Crédito salarial'):'Benefício'} {i+1} · {formatCurrency(p.amountInCents)}</AppText>
            <AppText variant="caption" color="muted">{p.date} · {STATUSES[p.status]}</AppText>
            {p.status!=='recordOnly'&&<AppText variant="caption" color="muted">Classificação: {categoryPath(categories,p.categoryId??(records.some(r=>r.id===draft.id&&r.receipts.some(x=>x.id===p.id&&x.status!=='recordOnly'))?legacyIncomeCategory(draft,p,categories):suggestedIncomeCategory(draft,p,categories)))}</AppText>}
            <AppButton title={expandedReceipt === p.id ? 'Recolher detalhes' : 'Editar recebimento'} variant="outline" leadingIcon="create-outline" disabled={busy} accessibilityState={{expanded:expandedReceipt === p.id}} onPress={() => setExpandedReceipt(current => current === p.id ? null : p.id)} />
            {expandedReceipt === p.id && <>
            <FormTextInput label="Descrição" value={p.description} onChangeText={description=>changeReceipt(p.id,{description})} maxLength={100} editable={!busy}/>
            <MoneyInput emphasis tone="income" compact label="Valor do crédito" valueInCents={p.amountInCents} onChangeValue={amountInCents=>changeReceipt(p.id,{amountInCents})}/>
            <DateInput leadingIcon="calendar-outline" compact label="Data prevista ou recebida" value={p.date} onChangeText={date=>changeReceipt(p.id,{date})} editable={!busy}/>
            <ChoiceField label={p.kind === 'benefit' ? 'Conta de benefícios' : 'Conta de recebimento'} icon="wallet-outline" compact value={p.accountId} options={accounts.filter(a => (a.isActive || a.id === p.accountId) && (a.type === 'benefit') === (p.kind === 'benefit'))} onChange={accountId => changeReceipt(p.id,{accountId})} />
            {!accounts.some(a=>a.isActive&&(a.type==='benefit')===(p.kind==='benefit')) && <AppText color="muted">Cadastre uma conta ativa compatível em Finanças.</AppText>}
            <ChoiceField label="Situação" icon="checkmark-circle-outline" compact value={p.status} options={(Object.keys(STATUSES) as IncomeReceipt['status'][]).map(status => ({id:status,name:STATUSES[status]}))} onChange={status => changeReceipt(p.id,{status:status as IncomeReceipt['status']})} />
            {p.status !== 'recordOnly' && matchesFor(p).length > 0 && <>
              <AppText color="expense" variant="caption">Há crédito com a mesma conta, data e valor. Confira se é o mesmo recebimento.</AppText>
              <AppButton title="Já está em outro lançamento" variant="outline" leadingIcon="link-outline" disabled={busy} onPress={() => changeReceipt(p.id,{status:'recordOnly'})} />
            </>}
            <AppButton title="Remover crédito da composição" variant="ghost" onPress={()=>update({receipts:draft.receipts.filter(x=>x.id!==p.id)})}/>
            </>}
          </AppCard>)}
          <AppButton title={draft.complement ? 'Adicionar recebimento' : 'Adicionar crédito salarial'} variant="outline" leadingIcon="add-circle-outline" disabled={busy || draft.receipts.length>=20} onPress={()=>addReceipt('salary')} fullWidth/>
          {!draft.complement && <AppButton title="Adicionar benefício" variant="outline" leadingIcon="add-circle-outline" disabled={busy || draft.receipts.length>=20} onPress={()=>addReceipt('benefit')} fullWidth/>}
          {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
          <View style={styles.actions}>
            <AppButton title="Revisar composição" onPress={()=>{setError('');setReviewed(false);setConfirm('save');}} fullWidth />
            <AppButton title="Excluir composição" variant="danger" onPress={()=>{setError('');setConfirm('delete');}} fullWidth/>
            <AppButton title="Cancelar" variant="ghost" onPress={close} fullWidth/>
          </View>
        </>)}
    </SalaryFormSheet>
  </>;
}
const styles = StyleSheet.create({
  monthRow:{flexDirection:'row',alignItems:'center',gap:4,borderWidth:1,borderRadius:12,marginBottom:12}, monthArrow:{width:48,minHeight:48,alignItems:'center',justifyContent:'center'}, monthLabel:{flex:1,textAlign:'center',fontWeight:'700'},
  formGroup:{gap:8}, formHeading:{marginTop:8},
  card:{gap:10,marginBottom:12}, item:{gap:6,paddingVertical:12}, actions:{gap:10,marginTop:12},
  heading:{flexDirection:'row',alignItems:'center',gap:10}, icon:{width:42,height:42,borderRadius:12,alignItems:'center',justifyContent:'center'},
  grow:{flex:1,minWidth:0}, metrics:{flexDirection:'row',flexWrap:'wrap',gap:8},
  metric:{flexGrow:1,flexBasis:136,minWidth:0,borderWidth:1,borderRadius:12,padding:10,gap:4},
  detailRow:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8,borderBottomWidth:1,paddingVertical:8}, amount:{flexShrink:1,textAlign:'right'},
});
