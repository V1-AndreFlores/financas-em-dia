const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { dashboardAll, dashboardChartGap, dashboardChoice, dashboardExpenseView, dashboardRingHit, dashboardRingLayout } = require('../src/presentation/models/dashboardExpenses');
const { buildFinancialAnalytics } = require('../src/domain/services/financialAnalytics');
const { buildFinancialDashboard } = require('../src/domain/services/financialDashboard');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const now = '2026-12-15T12:00:00Z', today = '2026-12-15';
const row = (id, amount) => Object.freeze({ id, name: id, amount, ratio: 0 });
const categories = Object.freeze([
  {id:'h',name:'Moradia'}, {id:'rent',name:'Aluguel',parentId:'h'}, {id:'energy',name:'Energia elétrica',parentId:'h',isActive:false},
  {id:'s',name:'Assinaturas'}, {id:'software',name:'Software',parentId:'s'}, {id:'other',name:'Outros'},
].map(Object.freeze));
const paid = Object.freeze([row('rent',100001),row('energy',20001),row('h',100),row('software',5000)]);
const pending = Object.freeze([row('energy',9900),row('software',1000),row('other',100)]);
const build = (mode='forecast', detail=false, group=dashboardAll, leaf=dashboardAll) => dashboardExpenseView(categories, paid, pending, mode, detail, group, leaf);

test('UX10M11: gráfico agrega categorias e subcategorias por ID, preserva centavos, inativas e registros sem subcategoria', () => {
  const view = build();
  assert.equal(view.chart.total,136102);
  assert.deepEqual(view.rows.map(r=>[r.id,r.amount]),[['h',130002],['s',6000],['other',100]]);
  assert.equal(build('realized').chart.total,125102);
  const drill=build('forecast',true,dashboardChoice('h'));
  assert.equal(drill.chart.total,130002);
  assert.deepEqual(drill.rows.map(r=>[r.name,r.amount]),[['Aluguel',100001],['Energia elétrica',29901],['Sem subcategoria',100]]);
  const focused=build('forecast',true,dashboardChoice('h'),dashboardChoice('energy'));
  assert.equal(focused.selected.amount,29901);assert.equal(focused.selected.ratio,29901/130002);assert.equal(focused.chart.total,130002);
  assert.equal(build('forecast',true,dashboardChoice('s'),dashboardChoice('energy')).selected,undefined);
  assert.equal(build('forecast',true,dashboardChoice('missing')).root.id,'h');
  assert.equal(build('forecast',false,dashboardChoice('h')).root,undefined);
  assert.equal(paid[0].amount,100001);
});

test('UX10M11: grupo restante conserva total e todas as categorias continuam disponíveis, inclusive vazio',()=>{
  const all=Array.from({length:9},(_,i)=>({id:`g${i}`,name:`Grupo ${i}`}));
  const rows=all.map((r,i)=>row(r.id,i+1));
  const view=dashboardExpenseView(all,rows,[],'realized',false,dashboardAll,dashboardAll);
  assert.equal(view.chart.total,45);assert.equal(view.chart.rows.length,6);assert.equal(view.rows.length,9);
  assert.equal(view.chart.rows.at(-1).amount,10);
  const detail=dashboardExpenseView(all,rows,[],'realized',true,dashboardChoice('g0'),dashboardAll);
  assert.equal(detail.rows[0].name,'Sem subcategoria');assert.equal(detail.chart.total,1);
  assert.deepEqual(dashboardExpenseView(all,[],[],'realized',true,dashboardChoice('g0'),dashboardAll).chart,{total:0,rows:[]});
});

test('UX10M11: seleção angular funciona nas fatias, ignora centro e exterior; layout empilha com fonte ampliada',()=>{
  const amounts=[50,25,25];
  assert.equal(dashboardRingHit(90,10,100,60,amounts),null); // fora da circunferência
  assert.equal(dashboardRingHit(90,50,100,60,amounts),0);
  assert.equal(dashboardRingHit(20,80,100,60,amounts),1);
  assert.equal(dashboardRingHit(20,20,100,60,amounts),2);
  assert.equal(dashboardRingHit(50,50,100,60,amounts),null);
  assert.equal(dashboardRingHit(90,50,100,60,[0,1]),null);
  assert.equal(dashboardRingHit(90,50,100,60,[10]),0);
  assert.equal(dashboardRingHit(90,50,100,60,[]),null);
  assert.equal(dashboardRingLayout(330,1,'R$ 2.250,00').sideBySide,true);
  assert.equal(dashboardRingLayout(330,1,'R$ 2.250,00').centerAmount,true);
  assert.equal(dashboardRingLayout(280,1,'R$ 2.250,00').sideBySide,false);
  assert.equal(dashboardRingLayout(340,1.5,'R$ 2.250,00').sideBySide,false);
  assert.equal(dashboardRingLayout(340,1,'R$ 90.000.000.000,00').centerAmount,false);
});

test('UX10M25: legenda ocupa somente a largura disponível ao lado do gráfico',()=>{
  for (const width of [304, 320, 326, 330, 360, 400, 600]) {
    for (const scale of [1, 1.15]) {
      const layout=dashboardRingLayout(width,scale,'R$ 5.203,32');
      assert.equal(layout.sideBySide,true);
      assert.equal(layout.diameter+dashboardChartGap+layout.legendWidth,width);
      assert.ok(layout.legendWidth>0);
    }
  }
  for (const [width,scale] of [[0,1],[280,1],[303,1],[340,1.5]]) {
    const layout=dashboardRingLayout(width,scale,'R$ 2.433,79');
    assert.equal(layout.sideBySide,false);
    assert.equal(layout.legendWidth,'100%');
  }
});

test('UX10M11: gráfico do ciclo personalizado concilia fluxo bancário, sem somar benefícios, transferências ou compras de cartão',()=>{
  const seed=createInitialSnapshot();
  const bank={...seed.accounts[0],id:'bank',type:'checking',initialBalanceInCents:100000,initialBalanceDate:'2026-01-01'};
  const benefit={...bank,id:'benefit',type:'benefit'};
  const tx=(id,amountInCents,date,status='paid',accountId='bank',extra={})=>({id,type:'expense',amountInCents,date,status,accountId,categoryId:'category-other',description:id,createdAt:now,updatedAt:now,...extra});
  const card={id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
  const purchase={id:'p',cardId:'card',categoryId:'category-food',description:'Compra',amountInCents:30000,purchaseDate:'2026-11-01',installments:1,createdAt:now,updatedAt:now};
  const pay={id:'pay',cardId:'card',dueDate:'2026-11-15',accountId:'bank',amountInCents:4000,paymentDate:'2026-12-11',createdAt:now};
  const data={accounts:[bank,benefit],categories:seed.categories,transactions:[tx('paid',10001,'2026-12-02'),tx('pending',20002,'2026-12-20','pending'),tx('before',999,'2026-11-30'),tx('benefit',1234,'2026-12-01','paid','benefit'),tx('transfer',9876,'2026-12-03','paid','bank',{transferId:'x'}),tx('future',3456,'2027-01-02','paid')],creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[pay]};
  const before=JSON.stringify(data),period={start:'2026-12-01',end:'2026-12-31'};
  for (const cycle of [period,{start:'2026-12-10',end:'2027-01-09'}]) {
    const report=buildFinancialAnalytics(data,{endCycleStart:cycle.start,cycles:1,asOf:today,scope:'bank'});
    const d=buildFinancialDashboard(data,cycle,today);
    const get=mode=>dashboardExpenseView(data.categories,report.paidCategoryDetails,report.pendingCategoryDetails,mode,false,dashboardAll,dashboardAll).chart.total;
    assert.equal(get('forecast'),d.bank.expenses);assert.equal(get('realized'),d.bank.paidExpenses);
  }
  const first=buildFinancialDashboard(data,period,today);assert.equal(first.bank.expenses,34003);assert.equal(first.bank.paidExpenses,14001);assert.equal(JSON.stringify(data),before);
});

test('UX10M11: expansão de vencimentos permite consultar todos sem alterar totais ou chaves de navegação',()=>{
  const seed=createInitialSnapshot();
  const bank={...seed.accounts[0],id:'bank',type:'checking',initialBalanceDate:'2026-01-01'};
  const transactions=Array.from({length:23},(_,i)=>({id:`t${i}`,type:'expense',amountInCents:100+i,date:i<12?'2026-12-01':'2026-12-20',status:'pending',accountId:'bank',categoryId:'category-other',description:`Conta ${i}`,createdAt:now,updatedAt:now}));
  const data={accounts:[bank],categories:seed.categories,transactions}, period={start:'2026-12-01',end:'2026-12-31'};
  const small=buildFinancialDashboard(data,period,today),large=buildFinancialDashboard(data,period,today,30);
  assert.equal(small.overdueItems.length,5);assert.equal(small.upcomingItems.length,5);
  assert.equal(large.overdueItems.length,12);assert.equal(large.upcomingItems.length,11);
  assert.deepEqual(large.overdue,small.overdue);assert.deepEqual(large.upcoming,small.upcoming);
  assert.equal(new Set([...large.overdueItems,...large.upcomingItems].map(x=>x.key)).size,23);
  assert.deepEqual(large.overdueItems.slice(0,5),small.overdueItems);
  assert.throws(()=>buildFinancialDashboard(data,period,today,0));
});
