const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildDailyFinancialProjection } = require('../src/domain/services/dailyFinancialProjection');
const { findFinancialQualityIssues } = require('../src/domain/services/financialDataQuality');
const { buildFinancialDashboard } = require('../src/domain/services/financialDashboard');
const { buildFinancialAnalytics } = require('../src/domain/services/financialAnalytics');
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { buildConsolidatedMovements } = require('../src/domain/services/financialConsolidation');
const { createOpenEndedRecurringTransactions, createRecurringTransactions, extendOpenEndedRecurringTransactions, projectOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { planTransactionDeletion } = require('../src/domain/services/transactionDeletion');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');

const asOf = '2027-01-01', now = asOf + 'T12:00:00.000Z', horizon = '2027-01-31';
const seed = createInitialSnapshot();
const account = (id, balance = 0, limit = 0, more = {}) => ({
  ...seed.accounts[0], id, type: 'checking', name: id, initialBalanceDate: '2026-12-01',
  initialBalanceInCents: balance, overdraftLimitInCents: limit, isActive: true, ...more,
});
const movement = (id, type, amountInCents, date, accountId = 'A', status = 'pending', more = {}) => ({
  id, description: id, type, amountInCents, date, accountId, status, createdAt: now, updatedAt: now, categoryId: 'category-other', ...more,
});
const data = (extra = {}) => ({ ...seed, accounts: [account('A')], transactions: [], creditCards: [], creditCardPurchases: [],
  creditCardPayments: [], debts: [], incomeRecords: [], ...extra });
const card = { id: 'card', name: 'Cartão A', controlMode: 'invoice', limitInCents: 100000,
  closingDay: 9, dueDay: 20, isActive: true, createdAt: now, updatedAt: now };
const invoice = { id: 'invoice', cardId: card.id, categoryId: 'category-other', description: 'Fatura janeiro',
  amountInCents: 30000, purchaseDate: '2027-01-09', installments: 1, consolidatedInvoice: { closingDate: '2027-01-09', dueDate: '2027-01-20' }, createdAt: now, updatedAt: now };
const byDate = (p, date) => p.days.find(d => d.date === date);
const metric = (r, id, name) => r.tables.find(t => t.id === id).rows.find(t => t[0] === name)[1];
const row = (r, id) => r.tables.find(t => t.id === id).rows;
const plan = d => buildDailyFinancialProjection(d, asOf, horizon);
const report = (d, start = asOf, end = horizon, date = asOf) => buildFinancialStatement(d, { start, end, asOf: date, financialMonthStartDay: 1, projectionCycles: 12 });

test('UX10M20 CT-01: saldo intermediário negativo acima do limite, antes da receita', () => {
  const d = data({ accounts: [account('A', 50000, 500000)], transactions: [
    movement('despesa', 'expense', 570000, '2027-01-10'), movement('receita', 'income', 200000, '2027-01-15'),
  ] });
  const before = JSON.stringify(d), p = plan(d);
  assert.deepEqual(p.minimumClosing, { date: '2027-01-10', balance: -520000 });
  assert.equal(p.firstKnownAccountShortfall, '2027-01-10'); assert.equal(p.firstPooledShortfall, '2027-01-10');
  assert.equal(byDate(p, '2027-01-10').accountRows[0].usedCredit, 500000);
  assert.equal(byDate(p, '2027-01-10').accountRows[0].requiredCredit, 520000);
  assert.equal(byDate(p, '2027-01-10').knownAccountShortfall, 20000);
  assert.equal(byDate(p, '2027-01-10').pooledShortfallLowerBound, 20000);
  assert.equal(p.finalBalance, -320000); assert.equal(p.days.at(-1).accountRows[0].remainingCredit, 180000);
  assert.equal(p.finalBalance, buildFinancialDashboard(d, {start: asOf, end: horizon}, asOf).projectedBank);
  assert.equal(JSON.stringify(d), before);
});

test('UX10M20 CT-02: insuficiência por conta mesmo com consolidado positivo; transferência não é receita', () => {
  const d = data({ accounts: [account('A', 10000), account('B', 100000)], transactions: [
    movement('despesa A', 'expense', 40000, '2027-01-05'),
    movement('transf-out', 'expense', 30000, '2027-01-06', 'B', 'paid', {transferId:'tr'}),
    movement('transf-in', 'income', 30000, '2027-01-06', 'A', 'paid', {transferId:'tr'}),
  ] });
  const p = plan(d), short = byDate(p,'2027-01-05'), transfer = byDate(p,'2027-01-06');
  assert.equal(short.closing, 70000); assert.equal(short.knownAccountShortfall, 30000);
  assert.equal(short.pooledShortfallLowerBound, 0); assert.equal(short.accountRows[1].closing, 100000);
  assert.equal(transfer.closing, 70000); assert.equal(transfer.income, 0); assert.equal(transfer.expenses, 0);
  assert.equal(transfer.transfersIn, 30000); assert.equal(transfer.transfersOut, 30000);
  assert.equal(transfer.knownAccountShortfall, 0);
});

test('UX10M20 CT-03/04: fatura parcial, consignado sem novo débito e ausência de conta prevista', () => {
  const ref = '2027-01-12';
  const d = data({ accounts:[account('A', 100000, 0, {isDefault:false})], creditCards:[card], creditCardPurchases:[invoice],
    creditCardPayments:[{id:'p',cardId:'card',dueDate:invoice.consolidatedInvoice.dueDate,accountId:'A',amountInCents:10000,paymentDate:'2027-01-10',createdAt:now}],
    debts:[{id:'payroll',creditor:'Credor',description:'Em folha',kind:'payroll',reportedBalanceInCents:30000,balanceDate:'2027-01-01',nextDueDate:'2027-01-18',remainingInstallments:1,installmentAmountInCents:30000,isPayrollDeducted:true,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now}],
    transactions:[movement('salário líquido','income',500000,'2027-01-25')],
  });
  const p = buildDailyFinancialProjection(d, ref, horizon);
  assert.equal(p.initialBankBalance, 90000);
  assert.equal(byDate(p,'2027-01-18').expenses, 0);
  assert.equal(byDate(p,'2027-01-20').expenses, 20000);
  assert.equal(byDate(p,'2027-01-20').accountRows[0].closing, 90000);
  assert.equal(byDate(p,'2027-01-20').closing, 70000);
  assert.equal(p.unassignedOutstanding, 20000);
  assert.equal(p.finalBalance, 570000);
  assert.equal(buildFinancialDashboard(d,{start:asOf,end:horizon},ref).projectedBank, p.finalBalance);
});

test('UX10M20: pendências anteriores entram uma vez, saldo efetivo não é repetido; ordem intradiária desconhecida', () => {
  const d = data({ accounts:[account('A', 10000)], transactions:[
    movement('recebido','income',500,'2026-12-09','A','paid'),
    movement('atrasado','expense',2500,'2026-12-15'), movement('previsto','income',1000,asOf),
    movement('despesa','expense',200,asOf),
  ] });
  const p = plan(d), first = p.days[0];
  assert.equal(first.opening, 10500); assert.equal(first.closing, 8800);
  assert.equal(first.expenses, 2700); assert.equal(first.income, 1000);
  assert.equal(first.orderUncertain, true); assert.equal(p.days[1].expenses, 0);
  assert.equal(p.finalBalance, 8800); assert.equal(p.days.length,31);
});

test('UX10M20: benefício fora do caixa, conta inativa preservada sem presumir limite ou saldo disponível, abertura e ajuste sem virar receita', () => {
  const d = data({ accounts:[
    account('A', 1000, 1000), account('B', 5000, 9000, {isActive:false}),
    account('benefit', 15000, 0, {type:'benefit'}),
    account('new', 2000, 1000, {initialBalanceDate:'2027-01-10',balanceAdjustments:[{id:'adj',date:'2027-01-12',differenceInCents:500,previousBalanceInCents:2000,targetBalanceInCents:2500,reason:'Correção',createdAt:now}]})
  ], transactions:[
    movement('x','expense',3000,'2027-01-05'),
    movement('beneficio','income',10000,'2027-01-05','benefit'),
  ] });
  const p = plan(d), first=p.days[0], risk=byDate(p,'2027-01-05');
  assert.equal(first.opening,6000); assert.equal(first.eligibleBalance,1000); assert.equal(first.eligibleLimit,1000);
  assert.equal(first.partial,true); assert.equal(risk.knownAccountShortfall,1000);
  assert.equal(risk.pooledShortfallLowerBound,1000); assert.equal(risk.income,0);
  assert.equal(byDate(p,'2027-01-10').openingResources,2000);
  assert.equal(byDate(p,'2027-01-12').balanceAdjustments,500);
  assert.equal(byDate(p,'2027-01-12').income,0);
  assert.equal(p.finalBalance,5500);
  assert.equal(p.finalBalance,buildFinancialDashboard(d,{start:asOf,end:horizon},asOf).projectedBank);
  assert.equal(p.days.at(-1).partial,false);
  assert.throws(()=>buildDailyFinancialProjection(d,asOf,'2028-01-02'));
});

const seriesInput = (more = {}) => ({
  type:'income', description:'Receita mensal fictícia', amountInCents:20000, date:'2026-12-31',
  categoryId:'category-other', accountId:'A', status:'pending', ...more,
});
test('UX10M20: projeção mensal além das 12 ocorrências, data ancorada e totais iguais entre extrato, dashboard e motor', () => {
  // Série legada, sem template (como em uma instalação existente).
  const items = createOpenEndedRecurringTransactions(seriesInput({date:'2026-03-31'}),'monthly')
    .map(t => ({...t,recurring:{...t.recurring,template:undefined}}));
  const d = data({transactions:items}), before=JSON.stringify(d);
  const projected = projectOpenEndedRecurringTransactions(items,'2027-04-30');
  assert.deepEqual(projected.generated.map(t=>t.date),['2027-03-31','2027-04-30']);
  assert.deepEqual(projected,projectOpenEndedRecurringTransactions(items,'2027-04-30'));
  const start='2027-03-01', end='2027-03-31', dashboard=buildFinancialDashboard(d,{start,end},asOf);
  const r=report(d,start,end);
  const analytics=buildFinancialAnalytics(d,{endCycleStart:start,cycles:1,asOf,scope:'bank'});
  const daily=buildDailyFinancialProjection(d,asOf,end);
  assert.equal(dashboard.bank.pendingIncome,20000);
  assert.equal(analytics.total.pendingIncome,20000);
  assert.equal(metric(r,'flow-summary','Receitas bancárias previstas / data futura'),20000);
  assert.equal(metric(r,'position-summary','Saldo bancário previsto no fim do período'),daily.finalBalance);
  assert.equal(dashboard.projectedBank,daily.finalBalance);
  assert.equal(row(r,'movements').length,1);
  assert.match(row(r,'movements')[0][6],/Estimada/);
  assert.ok(row(r,'pending-outside-period').every(r=>!r[6].includes('Estimada')));
  assert.equal(JSON.stringify(d),before);
});

test('UX10M20: receitas mensais e 13º anual não se repetem além da frequência; finita não é estendida', () => {
  const regular = createOpenEndedRecurringTransactions(seriesInput(),'monthly');
  const advance = createOpenEndedRecurringTransactions(seriesInput({date:'2027-01-15',amountInCents:30000,description:'Adiantamento'}),'monthly');
  const annual = createOpenEndedRecurringTransactions(seriesInput({date:'2026-11-30',amountInCents:10000,description:'13º salário'}),'yearly');
  const finite = createRecurringTransactions(seriesInput({date:'2027-01-01'}),'monthly',2);
  const transactions = [...regular,...advance,...annual,...finite], d=data({transactions});
  const r=report(d,'2027-12-01','2027-12-31');
  assert.equal(metric(r,'flow-summary','Receitas bancárias previstas / data futura'),50000);
  assert.equal(row(r,'movements').filter(t=>t[6].includes('Estimada')).length,1);
  assert.equal(projectOpenEndedRecurringTransactions(annual,'2028-12-31').generated.length,0);
  assert.equal(projectOpenEndedRecurringTransactions(finite,'2028-12-31').generated.length,0);
});

test('UX10M20: sem duplicar após materialização, preservar exclusão e encerramento; backup v3 mantém modelo', () => {
  const base=createOpenEndedRecurringTransactions(seriesInput(),'monthly');
  const extra=extendOpenEndedRecurringTransactions(base,'2027-12-31');
  assert.ok(extra.length>0); const all=[...base,...extra];
  const extended=projectOpenEndedRecurringTransactions(all,'2027-12-31');
  assert.equal(extended.generated.length,0);
  assert.equal(new Set(all.map(t=>t.recurring.current)).size,all.length);
  const deleted=planTransactionDeletion(all,all.at(-1).id,'single').items;
  const next=projectOpenEndedRecurringTransactions(deleted,'2029-01-31').generated;
  assert.ok(next.every(t=>t.recurring.current!==all.at(-1).recurring.current));
  const ended=planTransactionDeletion(all,all[0].id,'following').items;
  assert.deepEqual(projectOpenEndedRecurringTransactions(ended,'2029-01-31').generated,[]);
  const snapshot=require('../src/infrastructure/seed/normalizeAppSnapshot').normalizeAppSnapshot({...data({accounts:[account('A')],transactions:base}),settings:seed.settings});
  const restored=validateRecoveryBackup(JSON.parse(JSON.stringify(createRecoveryBackup(snapshot)))).snapshot;
  assert.equal(JSON.stringify(projectOpenEndedRecurringTransactions(restored.transactions,'2028-01-31')),JSON.stringify(projectOpenEndedRecurringTransactions(snapshot.transactions,'2028-01-31')));
});

test('UX10M20: limite de geração sinalizado sem gravar registros; qualidade só sugere revisão', () => {
  const long=createOpenEndedRecurringTransactions(seriesInput({date:'2010-01-01'}),'weekly');
  assert.equal(projectOpenEndedRecurringTransactions(long,'2027-01-01').limitReached,true);
  const annualWrong=createOpenEndedRecurringTransactions(seriesInput({description:'13° Salário - Parte 1'}),'monthly');
  const d=data({creditCards:[card],creditCardPurchases:[invoice],
    transactions:[...annualWrong,movement('manual','expense',30000,'2027-01-20','A','pending',{description:'Fatura cartão A'}),
      movement('terceiro','expense',30000,'2027-01-21','A','pending',{description:'Cartão de terceiro'}),
      movement('mercado','expense',30000,'2027-01-20','A','pending',{description:'Mercado'}),
    ]});
  const before=JSON.stringify(d), issues=findFinancialQualityIssues(d,asOf);
  assert.equal(issues.filter(i=>i.kind==='review-thirteenth-frequency').length,1);
  assert.deepEqual(issues.filter(i=>i.kind==='possible-invoice-duplicate').map(i=>i.transactionId),['manual']);
  assert.equal(buildConsolidatedMovements(d,asOf).pending.length,1);
  assert.equal(JSON.stringify(d),before);
});

test('UX10M20: PDF atualizado informa menor saldo, falta e horizonte sem expor resumo quando não selecionado', () => {
  const d = data({accounts:[account('A',50000,500000)],transactions:[
    movement('despesa','expense',570000,'2027-01-10'),movement('receita','income',200000,'2027-01-15'),
  ]});
  const r = report(d,asOf,'2028-01-31');
  const position = r.tables.find(t=>t.id==='position-summary');
  assert.match(position.scope,/análise diária até 2028-01-01/);
  assert.equal(position.rows.find(t=>t[0].startsWith('Menor saldo diário previsto'))[1],-520000);
  assert.equal(position.rows.find(t=>t[0].startsWith('Maior uso previsto dos limites por conta'))[1],500000);
  assert.equal(position.rows.find(t=>t[0].startsWith('Maior falta nas contas'))[1],20000);
  assert.equal(position.rows.find(t=>t[0].startsWith('Maior falta mesmo somando limites'))[1],20000);
  const { renderStatementPdf } = require('../src/infrastructure/reports/statementPdf');
  const read = (pdf) => [...pdf.matchAll(/<([0-9a-f]*)> Tj/g)].map(m=>new TextDecoder('windows-1252').decode(Buffer.from(m[1],'hex'))).join(' ');
  const summary = read(renderStatementPdf(r,['summary'],'summary'));
  assert.match(summary,/Menor saldo diário previsto/);
  assert.match(summary,/Previsão diária: 01\/01\/2027 a 01\/01\/2028/);
  const cards = read(renderStatementPdf(r,['cards'],'full'));
  assert.doesNotMatch(cards,/Menor saldo diário previsto|Previsão diária:/);
  const historical=report(d,'2026-12-01','2026-12-31');
  assert.ok(!row(historical,'position-summary').some(t=>t[0].startsWith('Menor saldo diário')));
});
