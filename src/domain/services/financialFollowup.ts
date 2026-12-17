import type { FinancialStatement, StatementOptions, StatementColumn, StatementTable, StatementCell } from './financialStatement';
import type { PlanningData } from './financialPlanning';
import { buildDailyFinancialProjection } from './dailyFinancialProjection';
import { buildConsolidatedMovements, sumFinancialAmounts as sum } from './financialConsolidation';
import { summarizeFinancialRisk } from './financialRiskAlert';
import { debtPayoffOfferStatus, summarizeDebtPayoffs } from './debtManagement';
import { debtHasSchedule, debtOutstanding } from './debtPayments';
import type { FinancialQualityIssue } from './financialDataQuality';
import { isoDateToBr, parseIsoDate } from '../../shared/utils/date';
import { getFinancialPeriod } from '../../shared/utils/financialPeriod';
import type { DebtKind, DebtOfferSource } from '../entities/Debt';

export type FollowupDays = 30 | 60 | 90;
type Daily = ReturnType<typeof buildDailyFinancialProjection>;
const text = (label: string): StatementColumn => ({label,format:'text'});
const date = (label: string): StatementColumn => ({label,format:'date'});
const money = (label: string): StatementColumn => ({label,format:'money'});
const ratio = (label: string): StatementColumn => ({label,format:'ratio'});
const types: Record<DebtKind,string> = { personal:'Empréstimo',payroll:'Consignado',financing:'Financiamento',overdue:'Dívida em aberto',agreement:'Acordo / renegociação',other:'Dívida em aberto' };
const origins: Record<DebtOfferSource,string> = { serasa:'Serasa',bank:'Banco',direct:'Negociação direta',other:'Outra' };
type Label = (id: string) => string;
const table = (id: string, section: StatementTable['section'], title: string, scope: string, columns: StatementColumn[], rows: StatementCell[][], compact = false): StatementTable => {
  if (rows.some(row => row.length !== columns.length || row.some((v,i) => typeof v === 'number' && (!Number.isFinite(v) || (columns[i]!.format !== 'ratio' && !Number.isSafeInteger(v)))))) throw new Error('Valor inválido no acompanhamento.');
  return {id,section,title,scope,columns,rows,...(compact ? {compact:true as const} : {})};
};

/** Propostas não são pagamentos, não alteram saldos e não entram no fluxo. */
export function buildDebtOfferTables(data: PlanningData, asOf: string, debt: Label): StatementTable[] {
  const debts = data.debts ?? [];
  const known = debts.filter(d => d.balanceDate <= asOf);
  const totals = summarizeDebtPayoffs(known, asOf);
  const absent = debts.length - known.length;
  return [
    table('debt-payoff-summary','debts','Dívidas e possibilidades de quitação',
      'Posição na referência. A estimativa combina saldos conhecidos e propostas compatíveis; não é cotação de liquidação nem reduz o saldo.',
      [text('Indicador'),money('Valor')],[
        ['Saldo devedor conhecido',totals.totalInCents],
        ['Estimativa para quitar (com propostas aplicáveis)',totals.estimatedInCents],
        ['Economia possível',totals.savingsInCents],
        ...(absent ? [[`${absent} dívida(s) com saldo posterior à referência`,null] as StatementCell[]] : []),
      ]),
    table('debt-offers','debts','Propostas de quitação',
      'Propostas registradas, inclusive vencidas. Apenas propostas compatíveis e não vencidas integram a estimativa; sem validade informada, confirme com o credor.',
      [text('Credor / dívida'),text('Origem / situação'),date('Registrada em'),date('Válida até'),money('Saldo de referência'),money('Valor da proposta'),money('Economia aplicável'),ratio('Desconto aplicável')],
      debts.flatMap(d => {
        const offer = d.payoffOffer;
        if (!offer) return [];
        const status = d.balanceDate > asOf ? 'outdated' : debtPayoffOfferStatus(d,asOf);
        const label = status === 'valid' ? offer.validUntil ? 'Vigente' : 'Compatível · validade não informada' : status === 'expired' ? 'Vencida' : 'Revisar saldo / referência';
        const saving = status === 'valid' ? offer.balanceInCents - offer.amountInCents : null;
        return [[debt(d.id),`${offer.source ? origins[offer.source] : 'Origem não informada'} · ${label}`,offer.recordedOn,offer.validUntil??null,offer.balanceInCents,offer.amountInCents,saving,saving === null ? null : saving/offer.balanceInCents]];
      })),
  ];
}

/** Complemento do extrato: reutiliza os dados e os cálculos, sem criar registros. */
export function buildFollowupTables(data: PlanningData, options: StatementOptions, daily: Daily,
  base: FinancialStatement['tables'], account: Label, debt: Label, category: Label, issues: FinancialQualityIssue[]) {
  const { asOf, financialMonthStartDay } = options;
  const horizon = daily.horizonEnd;
  const scope = `De ${asOf} a ${horizon}; ao fim de cada dia. Compromissos atrasados sem data futura são projetados na referência.`;
  const consolidated = buildConsolidatedMovements(data,asOf,horizon);
  const accounts = new Map(data.accounts.map(a=>[a.id,a]));
  const risk = summarizeFinancialRisk(data,daily);
  const transactionsById = new Map(data.transactions.map(t=>[t.id,t]));
  const tables: StatementTable[] = [];
  const notices: string[] = [];
  const push = (...args: Parameters<typeof table>) => tables.push(table(...args));
  const netOther = (d: Daily['days'][number]) => sum([d.transfersIn,-d.transfersOut,d.balanceAdjustments,d.openingResources]);
  const projected = consolidated.movements.filter(t => t.date <= horizon && (t.status === 'pending' || t.date > asOf));
  const estimated = (t: typeof projected[number]) => !!t.estimatedAmount || consolidated.estimatedRecurrenceIds.has(t.id);
  const estimatedCount = projected.filter(t => estimated(t) && !t.transferId && (t.commitment || accounts.get(t.accountId)?.type !== 'benefit')).length;
  push('followup-overview','summary','Acompanhamento: riscos e previsão',scope,
    [text('Indicador'),text('Resultado')],[
      ['Alerta do horizonte',risk ? risk.alternative ? (risk.alternative.peakAdditionalCredit ? 'Atenção aos próximos pagamentos' : 'Alternativa de pagamento disponível') : risk.kind === 'shortfall' ? 'Risco de falta de dinheiro' : 'Atenção ao saldo: uso previsto de limite' : daily.partial ? 'Previsão parcial; não foi possível confirmar ausência de risco' : 'Nenhum risco identificado nos registros'],
      ['Data do alerta',risk ? isoDateToBr(risk.date) : 'Não identificada'],
      ['Conta do alerta',risk?.accountName ?? (risk ? 'Consolidado / sem conta definida' : 'Não se aplica')],
      ...(risk?.alternative ? [['Alternativa de cobertura (simulação)', account(risk.alternative.accountId)] as StatementCell[]] : []),
      ['Previsão',daily.partial ? 'Parcial' : estimatedCount ? 'Inclui valores estimados' : 'Conforme registros disponíveis'],
      ['Estimativas no horizonte',String(estimatedCount)],
      ['Ordem de entradas e saídas no mesmo dia',daily.days.some(d=>d.orderUncertain) ? 'Desconhecida em um ou mais dias' : 'Sem conflito identificado'],
    ]);
  push('followup-risk-amounts','summary','Valores críticos',scope,[text('Indicador'),money('Valor')],[
    ['Saldo bancário contabilizado na referência (inclui inativas)',daily.initialBankBalance],
    [`Menor saldo previsto em ${isoDateToBr(daily.minimumClosing.date)}`,daily.minimumClosing.balance],
    [`Saldo previsto em ${isoDateToBr(horizon)}`,daily.finalBalance],
    ['Valor do alerta',risk?.amount ?? null],
    ...(risk?.accountPosition ? [
      ['Saldo próprio previsto da conta do alerta',risk.accountPosition.ownFunds],
      ['Limite disponível previsto da conta do alerta',risk.accountPosition.availableCredit],
    ] as StatementCell[][] : []),
    ...(risk?.alternative ? [
      ['Saldo próprio previsto da alternativa',risk.alternative.ownFunds],
      ['Limite disponível previsto da alternativa',risk.alternative.availableCredit],
      ['Possível uso adicional do limite da alternativa no horizonte',risk.alternative.peakAdditionalCredit],
    ] as StatementCell[][] : []),
    ['Maior uso previsto de limites por conta',Math.max(...daily.days.map(d=>d.knownUsedCredit))],
    ['Maior falta nas contas (somada, não adicionar à falta consolidada)',Math.max(...daily.days.map(d=>d.knownAccountShortfall))],
    ['Maior falta mesmo somando os limites (limite inferior)',Math.max(...daily.days.map(d=>d.pooledShortfallLowerBound))],
    ['Compromissos sem conta no horizonte',daily.unassignedOutstanding],
  ]);
  const riskScope = 'Valores positivos de contas inativas não são disponibilidade. Limites não são compartilhados; valores de contas sem abertura são parciais.';
  push('followup-account-risk','accounts','Risco e limites por conta',riskScope,
    [text('Conta'),date('Menor saldo em'),money('Menor saldo'),date('Primeira falta em'),money('Maior falta'),money('Menor limite restante')],
    data.accounts.filter(a=>a.type!=='benefit').map(a=>{
      const rows = daily.days.flatMap(d=>d.accountRows.filter(x=>x.accountId===a.id).map(x=>({...x,date:d.date})));
      const known = rows.filter(r=>r.hasOpeningBalance);
      const minimum = known.reduce<typeof known[number]|undefined>((low,r)=>!low||r.closing<low.closing?r:low,undefined);
      const first = rows.find(r=>r.shortfall>0);
      return [`${account(a.id)}${a.isActive?'':' · Inativa'}${known.length!==rows.length?' · Parcial':''}`,minimum?.date??null,minimum?.closing??null,first?.date??null,known.length ? Math.max(...known.map(r=>r.shortfall)) : null,known.length ? Math.min(...known.map(r=>r.remainingCredit)) : null];
    }),true);
  push('followup-daily','accounts','Evolução diária do saldo bancário',scope+' Outros = transferências líquidas, ajustes de saldo e aberturas. A primeira abertura é a posição efetivada na referência; valores parciais não equivalem a saldos confirmados.',
    [date('Data'),money('Abertura'),money('Entradas'),money('Saídas'),money('Outros'),money('Saldo final')],
    daily.days.map(d=>[d.date,d.opening,d.income,d.expenses,netOther(d),d.closing]),true);
  push('followup-risk-days','accounts','Dias com risco ou compromissos sem conta',riskScope,
    [date('Data'),money('Limite utilizado'),money('Falta por conta'),money('Falta consolidada'),money('Sem conta acumulado')],
    daily.days.filter(d=>d.knownUsedCredit||d.knownAccountShortfall||d.pooledShortfallLowerBound||d.cumulativeUnassigned).map(d=>[d.date,d.knownUsedCredit,d.knownAccountShortfall,d.pooledShortfallLowerBound,d.cumulativeUnassigned]),true);
  const byCycle = new Map<string,Daily['days']>();
  for (const d of daily.days) {
    const key = getFinancialPeriod(parseIsoDate(d.date)!,financialMonthStartDay).start;
    const rows = byCycle.get(key)??[]; rows.push(d); byCycle.set(key,rows);
  }
  push('followup-cycles','summary','Totais da previsão por ciclo','Somente dias dentro do horizonte, inclusive ciclos incompletos. Aberturas, ajustes e transferências não compõem o resultado de receitas e despesas.',
    [text('Trecho do ciclo'),money('Entradas'),money('Saídas'),money('Resultado'),money('Outros'),money('Saldo final')],
    [...byCycle.values()].map(rows=>{
      const first=rows[0]!,last=rows.at(-1)!;
      const income=sum(rows.map(d=>d.income)),expenses=sum(rows.map(d=>d.expenses));
      return [`${isoDateToBr(first.date)} a ${isoDateToBr(last.date)}`,income,expenses,sum([income,-expenses]),sum(rows.map(netOther)),last.closing];
    }),true);
  const movementTable = base.find(t=>t.id==='movements')!;
  push('followup-period-movements','movements','Lançamentos do período selecionado',movementTable.scope,
    [date('Data'),text('Descrição / categoria'),text('Conta'),text('Tipo / situação / origem'),money('Valor')],
    movementTable.rows.map(r=>[r[0]!,`${r[1]} · ${r[3]}`,r[2]!,`${r[4]} · ${r[5]} · ${r[6]}`,r[7]!]),true);
  push('followup-pending','movements','Compromissos e recebimentos do horizonte',scope+' Valores em aberto; lançamentos aqui apresentados não devem ser somados novamente ao fluxo do período.',
    [date('Vencimento'),date('Data de caixa'),text('Descrição / categoria'),text('Conta / situação'),money('Valor')],
    projected.filter(t=>!t.transferId && !t.commitment && accounts.get(t.accountId)?.type!=='benefit').map(t=>[
      t.originalDueDate??t.date,t.date<asOf?asOf:t.date,`${t.description} · ${category(t.categoryId)}`,`${account(t.accountId)} · ${t.status==='paid'?'Efetivado com data futura':t.type==='income'?'A receber':'A pagar'}${t.type==='expense'&&(t.originalDueDate??t.date)<asOf?' · Vencido':''}${estimated(t)?' · Estimado':''}${t.recurring?' · Recorrente':''}`,t.amountInCents]),true);
  for (const kind of ['card','debt'] as const) {
    const items = consolidated.commitments.filter(c=>kind==='card'?c.kind==='card':c.kind!=='card');
    push(`followup-${kind}-commitments`,kind==='card'?'cards':'debts',kind==='card'?'Faturas residuais em aberto':'Parcelas residuais de dívidas',scope+' Inclui obrigações futuras fora do horizonte identificadas com a data prevista; consignados não são saídas adicionais de caixa.',
      [date('Vencimento'),date('Data de caixa'),text('Compromisso'),text('Conta / situação'),money('Em aberto')],
      items.map(c=>[c.originalDueDate??c.date,c.kind==='payroll'?null:c.date<asOf?asOf:c.date,c.description,
        `${c.kind==='payroll'?'Desconto em folha':c.accountId?`${account(c.accountId)}${c.accountSource === 'primary' ? ' (principal)' : ''}`:'Sem conta prevista'}${(c.originalDueDate??c.date)<asOf?' · Vencido':''}${c.date>horizon?' · Fora do horizonte':''}${c.estimatedAmount?' · Estimado':''}`,c.amount]),true);
  }
  push('followup-debts','debts','Saldo e tipo das dívidas','Saldo conhecido na referência, não necessariamente valor de liquidação. Dívidas arquivadas com saldo continuam incluídas.',
    [text('Credor / dívida'),text('Tipo / situação'),date('Saldo informado em'),money('Saldo devedor')],
    (data.debts??[]).map(d=>[debt(d.id),`${types[d.kind]}${d.isPayrollDeducted?' · Em folha':''}${d.isNegativated?' · Negativada':''}${d.archived?' · Arquivada':''}`,
      d.balanceDate,d.balanceDate>asOf?null:debtOutstanding(d,asOf)]),true);
  const issueRows: StatementCell[][] = [];
  for (const issue of issues) {
    const item = transactionsById.get(issue.transactionId);
    if (!item) continue;
    issueRows.push([issue.kind==='possible-invoice-duplicate'?'Possível duplicidade com fatura':'Revisar recorrência do 13º',
      `${item.description} · ${isoDateToBr(item.originalDueDate??item.date)}`,
      issue.kind==='possible-invoice-duplicate'?'Conferir em Registros e Cartões; não excluir automaticamente.':'Verificar se a frequência é anual ou lançamento único.']);
  }
  for (const a of data.accounts.filter(a=>a.type!=='benefit'&&a.initialBalanceDate>asOf)) issueRows.push(['Saldo sem abertura na referência',account(a.id),'Conferir a data e o saldo inicial cadastrado.']);
  for (const d of data.debts??[]) {
    const status=debtPayoffOfferStatus(d,asOf);
    if (d.balanceDate>asOf) issueRows.push(['Saldo posterior à referência',debt(d.id),'Conferir a data do saldo informado.']);
    if (status==='valid' && !d.payoffOffer?.validUntil) issueRows.push(['Validade não informada',debt(d.id),'Confirmar a proposta com o credor antes da quitação.']);
    if (status==='expired'||status==='outdated') issueRows.push([status==='expired'?'Proposta vencida':'Proposta a revisar',debt(d.id),'Consultar o credor e atualizar a proposta se necessário.']);
    if (d.balanceDate<=asOf&&!d.isPayrollDeducted&&!debtHasSchedule(d)&&debtOutstanding(d,asOf)>0) issueRows.push(['Dívida sem cronograma',debt(d.id),'Valor total não distribuído no fluxo: informe parcelas somente se aplicável.']);
  }
  if (daily.unassignedOutstanding) issueRows.push(['Compromissos sem conta prevista','Projeção consolidada','Definir a conta principal ou revisar a conta específica da fatura; compromissos sem conta continuam no consolidado.']);
  if (estimatedCount) issueRows.push(['Valores estimados',`${estimatedCount} compromisso(s) / recebimento(s)`,'Confirmar valores reais antes de efetivar.']);
  if (daily.recurrenceLimitReached) issueRows.push(['Limite de projeção de recorrências','Horizonte parcial','Revisar recorrências; não interpretar ausência de registros como ausência de obrigações.']);
  push('followup-quality','summary','Pontos para revisar','Indícios e informações insuficientes; nenhuma correção automática.',[text('Ponto de atenção'),text('Registro / escopo'),text('Como revisar')],issueRows,true);
  notices.push('A previsão não estima juros ou IOF por adiamento e não garante autorização bancária. Saldos negativos não constituem renda. O relatório não é backup.');
  if (estimatedCount) notices.push('Valores estimados influenciam o saldo previsto; confirme os valores reais. Valores desconhecidos não são presumidos como zero.');
  return {tables,notices};
}
