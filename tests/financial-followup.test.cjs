const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { buildDailyFinancialProjection } = require('../src/domain/services/dailyFinancialProjection');
const { buildFinancialRiskAlert } = require('../src/domain/services/financialRiskAlert');
const { selectStatementTables, STATEMENT_SECTIONS } = require('../src/domain/services/statementExport');
const { statementPreset } = require('../src/presentation/models/reportPresentation');
const { renderStatementPdf } = require('../src/infrastructure/reports/statementPdf');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');

const seed = createInitialSnapshot(), asOf = '2027-01-01', now = asOf+'T12:00:00.000Z';
const all = STATEMENT_SECTIONS.map(s=>s.id);
const account = (id, balance=0, limit=0, more={}) => ({
  ...seed.accounts[0], id, name:id, initialBalanceDate:'2026-11-01', initialBalanceInCents:balance,
  overdraftLimitInCents:limit, type:'checking', isActive:true, ...more,
});
const movement = (id,type,amountInCents,date,more={}) => ({
  id, description:id, type, amountInCents, date, accountId:'A', status:'pending', createdAt:now, updatedAt:now, categoryId:'category-other', ...more,
});
const debt = (id, more={}) => ({
  id, creditor:id, description:'Dívida', kind:'overdue', reportedBalanceInCents:100000, balanceDate:asOf,
  isPayrollDeducted:false, isNegativated:false, priority:'normal', createdAt:now, updatedAt:now, ...more,
});
const offer = (more={}) => ({amountInCents:20000,balanceInCents:100000,recordedOn:asOf,source:'serasa',...more});
const data = (more={}) => ({ ...seed, accounts:[account('A',50000,500000)], transactions:[], creditCards:[], creditCardPurchases:[], creditCardPayments:[], debts:[], incomeRecords:[], ...more });
const options = {start:'2026-12-01',end:'2026-12-31',asOf,financialMonthStartDay:15,projectionCycles:12,publicOnly:true};
const report = (d,days=30,more={}) => buildFinancialStatement(d,{...options,followup:{days,generatedAt:now,appVersion:'1.1.6'},...more});
const rows = (s,id) => s.tables.find(t=>t.id===id).rows;
const metric = (s,id,label) => rows(s,id).find(r=>r[0]===label)[1];
const scenario = () => data({transactions:[
  movement('receita anterior','income',10000,'2026-12-15',{status:'paid'}),
  movement('despesa anterior','expense',10000,'2026-12-16',{status:'paid'}),
  movement('despesa futura','expense',570000,'2027-01-10'),
  movement('receita futura','income',200000,'2027-01-15'),
]});
test('UX10M23: períodos independentes, saldo crítico e alerta iguais ao motor do Dashboard; base imutável',()=>{
  const d=scenario(), before=JSON.stringify(d), s=report(d), p=buildDailyFinancialProjection(d,asOf,'2027-01-31'), risk=buildFinancialRiskAlert(d,asOf);
  assert.equal(metric(s,'flow-summary','Receitas bancárias efetivadas'),10000);
  assert.equal(metric(s,'flow-summary','Despesas bancárias efetivadas'),10000);
  assert.equal(metric(s,'flow-summary','Despesas bancárias previstas / data futura'),0);
  assert.equal(metric(s,'followup-risk-amounts','Valor do alerta'),risk.amount);
  assert.equal(metric(s,'followup-overview','Data do alerta'),'10/01/2027');
  assert.equal(metric(s,'followup-risk-amounts','Menor saldo previsto em 10/01/2027'),-520000);
  assert.equal(metric(s,'followup-risk-amounts','Saldo previsto em 31/01/2027'),p.finalBalance);
  for(const [i,r] of rows(s,'followup-daily').entries()){
    assert.equal(r[0],p.days[i].date);
    assert.equal(r[5],r[1]+r[2]-r[3]+r[4]);
    assert.equal(r[5],p.days[i].closing);
  }
  assert.equal(JSON.stringify(d),before);
});
test('UX10M23: 30/60/90 dias, totais por ciclo, limites do horizonte e opções inválidas',()=>{
  for(const days of [30,60,90]){
    const s=report(scenario(),days), daily=rows(s,'followup-daily'), cycles=rows(s,'followup-cycles');
    assert.equal(daily.length,days+1);
    for(const [ci,di] of [[1,2],[2,3],[4,4]]) assert.equal(cycles.reduce((n,r)=>n+r[ci],0),daily.reduce((n,r)=>n+r[di],0));
    assert.equal(cycles.at(-1)[5],daily.at(-1)[5]);
    assert.match(cycles[0][0],/01\/01\/2027 a 14\/01\/2027/);
  }
  assert.throws(()=>report(data(),31),/horizonte/);
  assert.throws(()=>report(data(),30,{followup:{days:30,generatedAt:'bad',appVersion:'1.1.6'}}),/horizonte/);
});
test('UX10M23: insuficiência localizada e conta sem abertura não viram saldo confirmado',()=>{
  const s=report(data({accounts:[account('A',10000),account('B',100000),account('C',20000,0,{initialBalanceDate:'2027-03-01'})],transactions:[movement('despesa','expense',40000,'2027-01-05')]}));
  const risk=rows(s,'followup-account-risk');
  assert.equal(risk[0][4],30000);
  assert.equal(risk[2][2],null);
  assert.equal(risk[2][5],null);
  assert.equal(metric(s,'followup-overview','Previsão'),'Parcial');
  assert.ok(rows(s,'followup-quality').some(r=>r[0]==='Saldo sem abertura na referência'));
});
test('UX10M23: vencimento original, data planejada, estimativas e recebimentos no horizonte',()=>{
  const s=report(data({transactions:[
    movement('Internet','expense',15000,'2027-01-15',{originalDueDate:'2026-12-20',plannedPaymentDate:'2027-01-15',estimatedAmount:true}),
    movement('Salário','income',300000,'2027-01-15'),
  ]}));
  const pending=rows(s,'followup-pending'), bill=pending.find(r=>r[2].includes('Internet'));
  assert.equal(bill[0],'2026-12-20');
  assert.equal(bill[1],'2027-01-15');
  assert.match(bill[3],/Vencido.*Estimado/);
  assert.equal(rows(s,'followup-daily').find(r=>r[0]==='2027-01-15')[3],15000);
  assert.equal(pending.find(r=>r[2].includes('Salário'))[4],300000);
});
test('UX10M23: fatura parcial e consignado não são contados duas vezes',()=>{
  const card={id:'card',name:'Cartão A',controlMode:'invoice',limitInCents:100000,closingDay:9,dueDay:20,isActive:true,createdAt:now,updatedAt:now};
  const invoice={id:'invoice',cardId:card.id,categoryId:'category-other',description:'Fatura janeiro',amountInCents:30000,purchaseDate:'2026-12-20',installments:1,consolidatedInvoice:{closingDate:'2027-01-09',dueDate:'2027-01-20'},createdAt:now,updatedAt:now};
  const s=report(data({creditCards:[card],creditCardPurchases:[invoice],
    creditCardPayments:[{id:'payment',cardId:'card',dueDate:'2027-01-20',accountId:'A',amountInCents:10000,paymentDate:'2026-12-29',createdAt:now}],
    debts:[debt('Folha',{kind:'payroll',isPayrollDeducted:true,nextDueDate:'2027-01-18',remainingInstallments:1,installmentAmountInCents:30000}),debt('Sem cronograma',{kind:'payroll',isPayrollDeducted:true})],
  }));
  assert.equal(rows(s,'followup-card-commitments')[0][4],20000);
  assert.equal(rows(s,'followup-debt-commitments')[0][1],null);
  assert.equal(rows(s,'followup-daily').find(r=>r[0]==='2027-01-18')[3],0);
  assert.equal(rows(s,'followup-daily').find(r=>r[0]==='2027-01-20')[3],20000);
  assert.equal(rows(s,'followup-pending').length,0);
  assert.ok(!rows(s,'followup-quality').some(r=>r[0]==='Dívida sem cronograma'));
});
test('UX10M23: propostas vigentes, vencidas, desatualizadas e saldo futuro sem falsa economia',()=>{
  const d=data({debts:[
    debt('Vigente',{payoffOffer:offer({validUntil:'2027-01-15'})}),
    debt('Vencida',{payoffOffer:offer({recordedOn:'2026-12-01',validUntil:'2026-12-31'})}),
    debt('Desatualizada',{reportedBalanceInCents:90000,payoffOffer:offer()}),
    debt('Sem validade',{payoffOffer:offer()}),
    debt('Futura',{balanceDate:'2027-02-01'}),
  ]});
  const s=report(d);
  assert.equal(metric(s,'debt-payoff-summary','Saldo devedor conhecido'),390000);
  assert.equal(metric(s,'debt-payoff-summary','Estimativa para quitar (com propostas aplicáveis)'),230000);
  assert.equal(metric(s,'debt-payoff-summary','Economia possível'),160000);
  const r=rows(s,'debt-offers');
  assert.deepEqual(r.map(x=>x[6]),[80000,null,null,80000]);
  assert.match(r[3][1],/validade não informada/);
  assert.equal(rows(s,'followup-debts').at(-1)[3],null);
  assert.equal(rows(s,'followup-daily').reduce((n,r)=>n+r[3],0),0);
});
test('UX10M23: três modalidades, somente as cinco seções públicas e seleção coerente',()=>{
  const d=data(), s=report(d);
  assert.deepEqual(statementPreset('followup').sections,all);
  assert.deepEqual([...new Set(selectStatementTables(s,all,'followup').map(t=>t.section))],all);
  assert.throws(()=>selectStatementTables(s,['summary'],'followup'),/cinco seções/);
  assert.throws(()=>selectStatementTables(s,all,'full'),/modalidade/);
  const ordinary=buildFinancialStatement(d,options);
  assert.ok(ordinary.tables.every(t=>all.includes(t.section)));
  assert.ok(!selectStatementTables(ordinary,all,'summary').some(t=>t.id.startsWith('followup-')));
  assert.ok(selectStatementTables(ordinary,['debts'],'full').some(t=>t.id==='debt-offers'));
});
test('UX10M23: PDF textual com sumário, cabeçalhos repetidos, 90 dias e versão',()=>{
  const s=report(scenario(),90), pdf=renderStatementPdf(s,all,'followup');
  const extracted=[...pdf.matchAll(/<([0-9a-f]*)> Tj/g)].map(m=>new TextDecoder('windows-1252').decode(Buffer.from(m[1],'hex'))).join('\n');
  assert.match(extracted,/Acompanhamento financeiro \| BRL/);
  assert.match(extracted,/Sumário/);
  assert.match(extracted,/Aplicativo 1\.1\.6/);
  assert.match(extracted,/Esquema do relatório 1/);
  assert.match(extracted,/01\/04\/2027/);
  assert.ok((extracted.match(/Abertura/g)||[]).length>2);
  assert.match(extracted,/Evolução diária do saldo bancário - continuação/);
  assert.doesNotMatch(extracted,/Orçamentos por categoria|Metas financeiras|Planejamento e projeções/);
  assert.match(pdf,/%%EOF\n$/);
  if(process.env.M23_PDF_PATH) fs.writeFileSync(process.env.M23_PDF_PATH,pdf);
});
