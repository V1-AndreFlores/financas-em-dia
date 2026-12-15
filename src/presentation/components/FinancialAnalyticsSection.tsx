import { categoryParentId } from '../../domain/services/categoryHierarchy';
import { categoryPath } from '../../domain/services/categoryHierarchy';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useAppSelector } from '../../application/store/hooks';
import { buildFinancialAnalytics, type AnalyticsFilter } from '../../domain/services/financialAnalytics';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { useAppTheme } from '../theme/AppThemeProvider';
import { barMagnitude } from '../models/chartScale';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { MoneyValue } from './MoneyValue';
import { FilterChip } from './FilterChip';
import { EmptyState } from './EmptyState';
import { DetailDisclosure } from './ModuleMenu';
import { ChoiceField } from './ChoiceField';
import { CategoryRing, ReportTrend, ReportMetric } from './ReportCharts';
import { combinedCategories, flowGroups, financialComparisonText, type ReportMode } from '../models/reportPresentation';

const money = formatCurrency;
const percent = (ratio: number | null) => ratio === null ? 'Sem receita' : `${(ratio * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const interval = (start: string, end: string) => `${isoDateToBr(start)} a ${isoDateToBr(end)}`;
const wrap = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 };

function Bar({ label, value, max, color = 'primary' }: { label: string; value: number | null; max: number; color?: 'primary' | 'income' | 'expense' | 'secondary' }) {
  const { theme } = useAppTheme();
  return <View style={{ gap: 4 }} accessible accessibilityLabel={`${label}: ${value === null ? 'Não disponível' : money(value)}`}>
    <View style={{ ...wrap, justifyContent: 'space-between' }}>
      <AppText variant="caption" style={{ flexShrink: 1 }}>{label}</AppText>
      <AppText variant="caption" style={{ fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 1 }}>{value === null ? 'Não disponível' : money(value)}</AppText>
    </View>
    {value !== null && <View style={{ height: 9, borderRadius: 5, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.inputBorder, overflow: 'hidden' }}>
      <View style={{ height: '100%', borderRadius: 5, width: `${barMagnitude(value, max) * 100}%`, backgroundColor: value < 0 ? theme.colors.expense : theme.colors[color] }} />
    </View>}
  </View>;
}

function Distribution({ rows }: { rows: { id: string; name: string; amount: number; ratio: number }[] }) {
  const total = rows.reduce((n, r) => n + r.amount, 0);
  return rows.length ? <View style={{ gap: 10 }}>{rows.map(r => <Bar key={r.id} label={`${r.name} · ${percent(r.ratio)}`} value={r.amount} max={total} color="expense" />)}</View> : <AppText variant="caption" color="muted">Sem despesas registradas neste grupo.</AppText>;
}

export function FinancialAnalyticsSection({ cycleStart, overview = false }: { cycleStart: string; overview?: boolean }) {
  const { theme } = useAppTheme();
  const accounts = useAppSelector(s => s.accounts.items);
  const categories = useAppSelector(s => s.categories.items);
  const transactions = useAppSelector(s => s.transactions.items);
  const creditCards = useAppSelector(s => s.creditCards.items);
  const creditCardPurchases = useAppSelector(s => s.creditCardPurchases.items);
  const creditCardPayments = useAppSelector(s => s.creditCardPayments.items);
  const debts = useAppSelector(s => s.debts.items);
  const incomeRecords = useAppSelector(s => s.income.items);
  const [cycles, setCycles] = useState<AnalyticsFilter['cycles']>(1);
  const [accountId, setAccountId] = useState<string>();
  const [scope, setScope] = useState<AnalyticsFilter['scope']>('bank');
  const [categoryId, setCategoryId] = useState<string>();
  const [view, setView] = useState<'flow' | 'categories' | 'balance' | 'commitments'>('flow');
  const [detailGroup,setDetailGroup]=useState('');
  const [cardDetailGroup,setCardDetailGroup]=useState('');
  const [mode, setMode] = useState<ReportMode>('realized');
  const asOf = todayIsoDate();
  const validAccount = accounts.some(a => a.id === accountId) ? accountId : undefined;
  const validCategory = categories.some(c => c.id === categoryId) ? categoryId : undefined;
  const effectiveScope = scope === 'account' && !validAccount ? 'bank' : scope;
  const result = useMemo(() => {
    try {
      return { report: buildFinancialAnalytics({ accounts, categories, transactions, creditCards, creditCardPurchases, creditCardPayments, debts, incomeRecords }, { endCycleStart: cycleStart, cycles, asOf, scope: effectiveScope, accountId: validAccount, categoryId: validCategory }), error: null };
    } catch (error) { return { report: null, error: error instanceof Error ? error.message : 'Não foi possível calcular os indicadores.' }; }
  }, [accounts, categories, transactions, creditCards, creditCardPurchases, creditCardPayments, debts, incomeRecords, cycleStart, cycles, asOf, effectiveScope, validAccount, validCategory]);
  const r = result.report;
  const max = (values: (number | null)[]) => values.reduce<number>((m, n) => Math.max(m, Math.abs(n ?? 0)), 1);
  const flowMax = r ? max(r.rows.flatMap(row => [row.income, row.expenses])) : 1;
  const balanceMax = r ? max(r.rows.flatMap(row => [row.balance, row.projectedBalance])) : 1;
  const debtMax = r ? max(r.rows.flatMap(row => [row.cardOutstanding, row.debtOutstanding])) : 1;
  const dueMax = r ? max(r.rows.flatMap(row => [row.cardDue, row.debtDue, row.payrollDue])) : 1;
  const detailRows=r?(mode==='realized'?r.paidCategoryDetails:combinedCategories(r.paidCategoryDetails,r.pendingCategoryDetails)):[];
  const rootRows=(rows:typeof detailRows)=>combinedCategories(rows.map(row=>({...row,id:categoryParentId(categories,row.id),name:categoryPath(categories,categoryParentId(categories,row.id))})),[]);
  const detailRoots=rootRows(detailRows);
  const mainRows=detailRoots;
  const activeDetail=detailRoots.some(x=>x.id===detailGroup)?detailGroup:'';
  const activeCardDetail=r?.cardPurchaseCategories.some(x=>x.id===cardDetailGroup)?cardDetailGroup:'';
  const detailFor=(rows:typeof detailRows,root:string)=>combinedCategories(rows.filter(row=>categoryParentId(categories,row.id)===root).map(row=>({...row,name:row.id===root?'Sem subcategoria':row.name})),[]);
  return <View style={{ gap: 12, marginBottom: 16 }}>
    <AppCard style={{ gap: 10 }}>
      <AppText accessibilityRole="header" variant="subtitle">{overview ? 'Visão geral · período de análise' : 'Período de análise'}</AppText>
      <View style={wrap}>{([1, 3, 6, 12] as const).map(n => <FilterChip key={n} label={`${n} ${n === 1 ? 'ciclo' : 'ciclos'}`} selected={cycles === n} onPress={() => setCycles(n)} />)}</View>
      {!overview && <>
        <View style={wrap}>
          <FilterChip label="Receitas e despesas" selected={view === 'flow'} onPress={() => setView('flow')} />
          <FilterChip label="Onde gastei" selected={view === 'categories'} onPress={() => setView('categories')} />
          <FilterChip label="Evolução dos saldos" selected={view === 'balance'} onPress={() => setView('balance')} />
          <FilterChip label="Compromissos" selected={view === 'commitments'} onPress={() => setView('commitments')} />
        </View>
        {view !== 'commitments' && <DetailDisclosure title="Filtros de conta e categoria">
          <ChoiceField label="Contas" value={effectiveScope === 'account' ? `account:${validAccount}` : effectiveScope} options={[{ id: 'bank', name: 'Bancos e carteiras' }, { id: 'benefit', name: 'Benefícios' }, ...accounts.map(a => ({ id: `account:${a.id}`, name: `${a.name}${a.isActive ? '' : ' (inativa)'}` }))]} onChange={id => { if (id === 'bank' || id === 'benefit') { setScope(id); setAccountId(undefined); } else { setAccountId(id.slice(8)); setScope('account'); } }} />
          {(view === 'flow' || view === 'categories') && <ChoiceField label="Categoria" value={validCategory ? `category:${validCategory}` : 'all'} hierarchical options={[{ id: 'all', name: 'Todas' }, ...categories.map(c => ({ id: `category:${c.id}`, usageId:c.id, color:c.color,icon:c.icon,favorite:c.favorite,sortOrder:c.sortOrder,isActive:c.isActive,name: c.isActive?c.name:`${c.name} (inativa)`, ...(c.parentId?{parentId:`category:${c.parentId}`}:{}) }))]} onChange={id => setCategoryId(id === 'all' ? undefined : id.slice(9))} />}
        </DetailDisclosure>}
        {view !== 'commitments' && <AppText variant="caption" color="muted">Escopo: {effectiveScope === 'bank' ? 'Bancos e carteiras' : effectiveScope === 'benefit' ? 'Benefícios' : accounts.find(a => a.id === validAccount)?.name}{(view === 'flow' || view === 'categories') ? ` · ${validCategory ? categoryPath(categories,validCategory) : 'Todas as categorias'}` : ''}</AppText>}
      </>}
      {(view === 'flow' || view === 'categories') && <View style={wrap}>
        <FilterChip label="Pago e recebido" selected={mode === 'realized'} onPress={() => setMode('realized')} />
        <FilterChip label="Com previsões" selected={mode === 'forecast'} onPress={() => setMode('forecast')} />
      </View>}
      {r && <AppText variant="caption" color="muted">{interval(r.first, r.end)} · referência {isoDateToBr(asOf)}</AppText>}
    </AppCard>
    {result.error && <EmptyState title="Relatório indisponível" description={result.error} />}
    {r && view === 'flow' && <>
      <AppCard style={{ gap: 10 }} emphasis>
        <AppText variant="caption" color="muted">{mode === 'realized' ? 'Resultado realizado' : 'Resultado com previsões cadastradas'}</AppText>
        <MoneyValue variant="hero" color={(mode === 'realized' ? r.total.paidResult : r.total.result) < 0 ? 'expense' : 'income'} value={money(mode === 'realized' ? r.total.paidResult : r.total.result)} />
        <View style={wrap}>
          <ReportMetric preserveValue label="Receitas" value={money(mode === 'realized' ? r.total.paidIncome : r.total.income)} color="income" />
          <ReportMetric preserveValue label="Despesas" value={money(mode === 'realized' ? r.total.paidExpenses : r.total.expenses)} color="expense" />
        </View>
        <AppText variant="caption" color="muted">Resultado não é saldo bancário. {overview ? 'Bancos e carteiras, sem benefícios ou transferências.' : 'Transferências excluídas do resultado.'}</AppText>
      </AppCard>
      <AppCard style={{ gap: 10 }}>
        <AppText variant="subtitle">Evolução financeira</AppText>
        <ReportTrend groups={flowGroups(r.rows, mode)} series={[{ label: 'Receitas', color: theme.colors.income }, { label: 'Despesas', color: theme.colors.expense }, { label: 'Resultado', color: theme.colors.primary }]} />
        <AppText variant="caption" color="muted">{mode === 'realized' ? 'Somente valores pagos ou recebidos até a data de referência.' : 'Valores pagos, recebidos e ainda previstos.'}</AppText>
      </AppCard>
      {!overview && mode==='realized' && <AppCard style={{gap:6}}>
        <AppText variant="subtitle">Comparação com o período anterior</AppText>
        <AppText variant="caption" color="muted">{interval(r.previousStart,r.previousEnd)}</AppText>
        {financialComparisonText(r.total,r.comparison).map(line=><AppText key={line}>{line}</AppText>)}
        <AppText variant="caption" color="muted">Somente valores pagos e recebidos cadastrados. Períodos em andamento ou com registros incompletos podem ter diferenças naturais.</AppText>
      </AppCard>}
      {!overview && <DetailDisclosure title="Comparativos e valores detalhados">
      <AppCard style={{ gap: 8 }}>
        <AppText variant="subtitle">Resultado do período</AppText>
        <View style={wrap}>
          <ReportMetric preserveValue label="Receitas recebidas" value={money(r.total.paidIncome)} color="income" />
          <ReportMetric preserveValue label="Despesas pagas" value={money(r.total.paidExpenses)} color="expense" />
          <ReportMetric preserveValue label="Resultado realizado" value={money(r.total.paidResult)} color={r.total.paidResult < 0 ? 'expense' : 'income'} />
          <ReportMetric preserveValue label="Receitas previstas" value={money(r.total.pendingIncome)} color="income" />
          <ReportMetric preserveValue label="Despesas previstas" value={money(r.total.pendingExpenses)} color="expense" />
        </View>
        <AppText variant="title" color={r.total.result < 0 ? 'expense' : 'income'}>{money(r.total.result)}</AppText>
        <AppText variant="caption" color="muted">Resultado incluindo previsões cadastradas · despesas/receitas: {percent(r.total.ratio)} · margem de economia: {percent(r.total.savingsRate)}</AppText>
        <AppText variant="subtitle">Período anterior equivalente</AppText>
        <AppText variant="caption">{interval(r.previousStart, r.previousEnd)}</AppText>
        <AppText>Receitas recebidas: {money(r.comparison.paidIncome)}</AppText>
        <AppText>Despesas pagas: {money(r.comparison.paidExpenses)}</AppText>
        <AppText>Resultado realizado: {money(r.comparison.paidResult)}</AppText>
        <AppText variant="caption" color="muted">Diferença do resultado realizado: {money(r.paidResultDifference)}. Períodos em andamento podem ter dados incompletos.</AppText>
      </AppCard>
      <AppCard style={{ gap: 14 }}>
        <AppText variant="subtitle">Receitas e despesas por ciclo</AppText>
        <AppText variant="caption" color="muted">Barras na mesma escala; valores previstos incluem registros marcados como pagos ou recebidos com data futura. Transferências não entram no resultado. Percentuais consideram somente o escopo e a categoria selecionados.</AppText>
        {r.rows.map(row => <View key={row.start} style={{ gap: 6 }}>
          <AppText variant="caption" style={{ fontWeight: '700' }}>{interval(row.start, row.end)}</AppText>
          <Bar label="Receitas recebidas" value={row.paidIncome} max={flowMax} color="income" />
          <Bar label="Receitas previstas" value={row.pendingIncome} max={flowMax} color="income" />
          <Bar label="Despesas pagas" value={row.paidExpenses} max={flowMax} color="expense" />
          <Bar label="Despesas previstas" value={row.pendingExpenses} max={flowMax} color="expense" />
          <AppText variant="caption">Resultado previsto: {money(row.result)} · comprometimento: {percent(row.ratio)}</AppText>
        </View>)}
      </AppCard>
      <AppCard style={{ gap: 12 }}><AppText variant="subtitle">Despesas pagas por categoria</AppText><Distribution rows={r.paidCategories} /><AppText variant="subtitle">Despesas previstas por categoria</AppText><Distribution rows={r.pendingCategories} /><AppText variant="caption" color="muted">Pagamentos de faturas são classificados em Outros. As compras não são somadas novamente. Percentuais relativos ao filtro selecionado. Sem filtro, as categorias principais incluem as subcategorias. Selecione um grupo para detalhar suas classificações.</AppText></AppCard>
      </DetailDisclosure>}
    </>}
    {r && (view === 'categories' || overview && view === 'flow') && <>
      <AppCard style={{ gap: 10 }}>
        <AppText variant="subtitle">Despesas por categoria</AppText>
        <AppText variant="caption" color="muted">{mode === 'realized' ? 'Despesas pagas' : 'Despesas previstas e pagas'}</AppText>
        <View style={wrap}><FilterChip label="Categorias" selected={!activeDetail} onPress={()=>setDetailGroup('')}/><FilterChip label="Subcategorias" selected={Boolean(activeDetail)} onPress={()=>setDetailGroup(detailRoots[0]?.id??'')}/></View>
        {activeDetail&&<ChoiceField label="Grupo para detalhar" value={activeDetail} options={detailRoots} onChange={setDetailGroup}/>}
        <CategoryRing rows={activeDetail?detailFor(detailRows,activeDetail):mainRows} categories={categories} />
        {activeDetail&&<AppText variant="caption" color="muted">Total do grupo selecionado, incluindo registros sem subcategoria.</AppText>}
        <AppText variant="caption" color="muted">Pagamentos de faturas são classificados em Outros. Compras não são somadas novamente.</AppText>
      </AppCard>
      <DetailDisclosure title="Todas as categorias e valores"><Distribution rows={activeDetail?detailFor(detailRows,activeDetail):mainRows}/></DetailDisclosure>
    </>}
    {r && view === 'balance' && <AppCard style={{ gap: 14 }}>
      <AppText variant="subtitle">Evolução dos saldos</AppText>
      <AppText variant="caption" color="muted">Posições reconstruídas pelos registros atuais, não extratos históricos. O filtro de categoria não altera o saldo. Transferências entram no saldo de cada conta. Não inclui crédito contratado, faturas e parcelas não lançadas nem recorrências ainda não geradas.</AppText>
      <ReportTrend groups={r.rows.map(row => ({ id: row.start, label: `${row.start.slice(5,7)}/${row.start.slice(2,4)}`, end: row.end, values: [row.balance, row.projectedBalance] }))} series={[{ label: 'Saldo realizado', color: theme.colors.primary }, { label: 'Saldo previsto', color: theme.colors.secondary }]} />
      <AppText variant="caption" color="muted">Valores sem abertura podem estar incompletos. Consulte os detalhes por ciclo.</AppText>
      <DetailDisclosure title="Detalhes dos saldos por ciclo">
      {r.rows.map(row => <View key={row.start} style={{ gap: 6 }}><AppText variant="caption" style={{ fontWeight: '700' }}>{interval(row.start, row.end)}</AppText><Bar label={`Saldo realizado${row.cutoff ? ` em ${isoDateToBr(row.cutoff)}` : ''}`} value={row.balance} max={balanceMax} /><Bar label="Saldo previsto ao fim" value={row.projectedBalance} max={balanceMax} /><AppText variant="caption" color="muted">{row.unknownAccounts !== null ? `${row.unknownAccounts} conta(s) sem abertura na posição realizada · ` : ''}{row.projectedUnknownAccounts} sem abertura no fim do ciclo.</AppText></View>)}
      </DetailDisclosure>
    </AppCard>}
    {r && view === 'commitments' && <>
      <AppCard style={{ gap: 10 }}><AppText variant="subtitle">Compras com cartão</AppText><AppText variant="caption" color="muted">Visão global, sem filtros de conta ou categoria. Valor bruto da compra pela data de aquisição, não saída de caixa. Antecipações e pagamentos não são novas compras.</AppText><AppText variant="title">{money(r.cardPurchasesTotal)}</AppText>{r.cardSpending.map(c => <Bar key={c.id} label={c.name} value={c.amount} max={r.cardPurchasesTotal} />)}<View style={wrap}><FilterChip label="Categorias" selected={!activeCardDetail} onPress={()=>setCardDetailGroup('')}/><FilterChip label="Subcategorias" selected={Boolean(activeCardDetail)} onPress={()=>setCardDetailGroup(r.cardPurchaseCategories[0]?.id??'')}/></View>{activeCardDetail&&<ChoiceField label="Grupo de compras" value={activeCardDetail} options={r.cardPurchaseCategories} onChange={setCardDetailGroup}/>}<CategoryRing rows={activeCardDetail?detailFor(r.cardPurchaseDetails,activeCardDetail):r.cardPurchaseCategories} categories={categories}/>{activeCardDetail&&detailFor(r.cardPurchaseDetails,activeCardDetail).length>6&&<DetailDisclosure title="Todas as subcategorias de compras"><Distribution rows={detailFor(r.cardPurchaseDetails,activeCardDetail)}/></DetailDisclosure>}<AppText variant="subtitle">Faturas informadas</AppText><AppText variant="title">{money(r.consolidatedInvoicesTotal)}</AppText><AppText variant="caption" color="muted">Total pelo vencimento no período, sem detalhamento por categoria. Pagamentos são contabilizados separadamente no caixa.</AppText><AppText variant="subtitle">Limites na data de referência</AppText>{r.cardLimits.map(c => <View key={c.id} style={{ gap: 4 }}><Bar label={c.name + ' · utilizado'} value={c.used} max={Math.max(c.limit, c.used)} /><AppText variant="caption">Contratado: {money(c.limit)} · disponível: {money(c.available)}</AppText></View>)}</AppCard>
      <AppCard style={{ gap: 14 }}><AppText variant="subtitle">Evolução do endividamento</AppText><AppText variant="caption" color="muted">Posições reconstruídas conforme os contratos e pagamentos ainda registrados. Não representam histórico imutável nem patrimônio líquido. Valores atuais em aberto: cartões {money(r.cardOutstanding)} · contratos {money(r.debtOutstanding)}.</AppText>{r.rows.map(row => <View key={row.start} style={{ gap: 6 }}><AppText variant="caption" style={{ fontWeight: '700' }}>{interval(row.start, row.end)}</AppText><Bar label="Compras brutas no ciclo" value={row.cardPurchases} max={max(r.rows.map(x => x.cardPurchases))} /><Bar label="Saldo devedor dos cartões" value={row.cardOutstanding} max={debtMax} /><Bar label="Saldo devedor dos contratos" value={row.debtOutstanding} max={debtMax} /></View>)}</AppCard>
      <AppCard style={{ gap: 14 }}><AppText variant="subtitle">Compromissos em aberto por vencimento</AppText><AppText variant="caption" color="muted">Posição atual, independente dos filtros. Não somar novamente ao caixa. Consignados separados. Vencidos em todo o histórico: cartões {money(r.overdue.card)} · dívidas {money(r.overdue.debt)} · folha {money(r.overdue.payroll)}.</AppText>{r.rows.map(row => <View key={row.start} style={{ gap: 6 }}><AppText variant="caption" style={{ fontWeight: '700' }}>{interval(row.start, row.end)}</AppText><Bar label="Faturas" value={row.cardDue} max={dueMax} /><Bar label="Parcelas de dívidas" value={row.debtDue} max={dueMax} /><Bar label="Desconto em folha" value={row.payrollDue} max={dueMax} /></View>)}</AppCard>
    </>}
  </View>;
}
