const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {budgetCycleEnd,validateBudgets,planBudgetOperation,buildBudgetProgress}=require('../src/domain/services/budgetManagement');
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {createRecoveryBackup,clearFinancialTransactions}=require('../src/domain/services/dataMaintenance');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {buildFinancialStatement}=require('../src/domain/services/financialStatement');
const {selectStatementTables}=require('../src/domain/services/statementExport');
const {renderStatementPdf}=require('../src/infrastructure/reports/statementPdf');
const base=createInitialSnapshot(), now='2026-12-13T12:00:00Z', today='2026-12-13';
const clone=x=>JSON.parse(JSON.stringify(x));
const b=(id,categoryId='category-food',cycleStart='2026-12-01',limitInCents=10000)=>({id,categoryId,cycleStart,limitInCents});
const bank=base.accounts[0];
const benefit={...bank,id:'benefit',type:'benefit'};
const t=(id,amountInCents,date,status='paid',extra={})=>({id,type:'expense',description:id,amountInCents,date,status,accountId:bank.id,categoryId:'category-food',entryMode:'single',createdAt:now,updatedAt:now,...extra});
const data=extra=>({...base,accounts:[...base.accounts,benefit],...extra});
const progress=(extra,budgets=[b('food')])=>buildBudgetProgress(data(extra),budgets,today);
test('orçamentos: ciclo explícito, ano bissexto, virada anual, criação e edição em centavos',()=>{
  assert.equal(budgetCycleEnd('2024-02-01'),'2024-02-29');assert.equal(budgetCycleEnd('2026-12-20'),'2027-01-19');
  const records=planBudgetOperation([],base.categories,{type:'save',draft:b('food')});
  const next=planBudgetOperation(records,base.categories,{type:'save',draft:b('food','category-food','2026-12-01',11001)});
  assert.equal(records[0].limitInCents,10000);assert.equal(next[0].limitInCents,11001);
  assert.deepEqual(planBudgetOperation(next,base.categories,{type:'delete',id:'food'}),[]);
});
test('orçamentos: rejeita limites inválidos, campos extras, datas, categoria de renda e ciclos sobrepostos',()=>{
  const bad=[b('a','missing'),b('a','category-food','2026-02-29'),b('a','category-food','2026-12-29'),b('a','category-food','2026-12-01',0),b('a','category-food','2026-12-01',1.5),b('a','category-food','2026-12-01',Number.MAX_SAFE_INTEGER),{...b('a'),note:'extra'}];
  for(const x of bad) assert.throws(()=>validateBudgets([x],base.categories));
  const categories=[...base.categories,{...base.categories[0],id:'income',type:'income'}];
  assert.throws(()=>validateBudgets([b('a','income')],categories));
  assert.throws(()=>validateBudgets([b('a'),b('b','category-food','2026-12-20')],categories));
  assert.throws(()=>validateBudgets([b('a'),b('a','category-home')],categories));
  assert.throws(()=>planBudgetOperation([b('a')],categories,{type:'save',draft:b('a','category-home')}));
});
test('orçamentos: cópia não sobrescreve, preserva categoria inativa e rejeita conflito atomicamente',()=>{
  const cats=base.categories.map(c=>c.id==='category-health'?{...c,isActive:false}:c);
  const records=[b('food'),b('home','category-home'),b('health','category-health'),b('future-home','category-home','2027-01-01',123)];
  const next=planBudgetOperation(records,cats,{type:'copy',from:'2026-12-01',ids:['food2']});
  assert.equal(next.length,5);assert.deepEqual(next.at(-1),b('food2','category-food','2027-01-01'));assert.equal(next[3].limitInCents,123);
  assert.throws(()=>planBudgetOperation(next,cats,{type:'copy',from:'2026-12-01',ids:[]}));
  assert.throws(()=>planBudgetOperation([...records,b('overlap','category-food','2027-01-15')],cats,{type:'copy',from:'2026-12-01',ids:['food2']}));
  assert.throws(()=>planBudgetOperation([],cats,{type:'save',draft:b('new','category-health')}));
});
test('orçamentos: efetivados, pendentes e datas futuras, benefício, transferência e fronteiras',()=>{
  const input=data({transactions:[t('paid',6000,'2026-12-01'),t('pending',3001,'2026-12-12','pending'),t('future',2000,'2026-12-20'),t('income',5000,'2026-12-12','paid',{type:'income'}),t('benefit',4000,'2026-12-12','paid',{accountId:benefit.id}),t('transfer',1000,'2026-12-12','paid',{transferId:'pair'}),t('other',4000,'2026-12-12','paid',{categoryId:'category-home'}),t('old',2000,'2026-11-30'),t('next',9000,'2027-01-01')]});
  const before=clone(input),r=buildBudgetProgress(input,[b('food')],today)[0];
  assert.equal(r.paid,6000);assert.equal(r.pending,5001);assert.equal(r.projected,11001);assert.equal(r.remaining,4000);assert.equal(r.projectedRemaining,-1001);assert.equal(r.ratio,.6);assert.equal(r.status,'risk');assert.deepEqual(input,before);
  assert.equal(progress({transactions:[t('a',10001,today)]})[0].status,'exceeded');assert.equal(progress({transactions:[t('a',10000,today)]})[0].status,'within');
});
test('orçamentos: faturas e dívidas só integram caixa por pagamento; compras e consignados não duplicam',()=>{
  const card={id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
  const purchase={id:'p',cardId:'card',categoryId:'category-food',description:'Compra',amountInCents:30000,purchaseDate:'2026-11-10',installments:1,createdAt:now,updatedAt:now};
  const payment={id:'pay',cardId:'card',dueDate:'2026-12-15',accountId:bank.id,amountInCents:7000,paymentDate:'2026-12-10',createdAt:now};
  const debt={id:'d',creditor:'Credor',description:'Dívida',kind:'payroll',reportedBalanceInCents:50000,balanceDate:'2026-11-01',isPayrollDeducted:true,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,payments:[{id:'payroll',mode:'recordOnly',amountInCents:4000,principalReductionInCents:2000,paymentDate:'2026-12-10',createdAt:now},{id:'bankpay',mode:'bank',amountInCents:1000,principalReductionInCents:1000,paymentDate:'2026-12-12',accountId:bank.id,createdAt:now}]};
  const rows=progress({creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[payment],debts:[debt]},[b('food'),b('other','category-other')]);
  assert.equal(rows.find(x=>x.id==='food').paid,0);assert.equal(rows.find(x=>x.id==='other').paid,8000);
});
test('orçamentos: backup mantém ciclos, aceita formato anterior e limpeza remove apenas dados financeiros',()=>{
  const snapshot={...base,budgets:[b('food')]};assert.deepEqual(validateRecoveryBackup(createRecoveryBackup(snapshot)).snapshot.budgets,snapshot.budgets);
  assert.equal(validateRecoveryBackup(createRecoveryBackup(base)).snapshot.budgets,undefined);
  const cleared=clearFinancialTransactions(snapshot);assert.equal(cleared.budgets,undefined);assert.deepEqual(cleared.categories,base.categories);
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...snapshot,budgets:[b('orphan','missing')]})));
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...snapshot,budgets:[{...b('food'),extra:1}]})));
});
test('orçamentos: modelo histórico preserva ciclos inteiros, mas não é exportável pela interface atual',()=>{
  const snapshot=data({budgets:[b('internal-id','category-food','2026-11-20'),b('other-id','category-home','2027-01-01')],transactions:[t('past',1000,'2026-11-25'),t('current',2000,'2026-12-10')]});
  const r=buildFinancialStatement(snapshot,{start:'2026-12-01',end:'2026-12-13',asOf:today,financialMonthStartDay:1,projectionCycles:3});
  const table=r.tables.find(t=>t.id==='budgets');assert.equal(table.rows.length,1);assert.deepEqual(table.rows[0].slice(1,5),['2026-11-20','2026-12-19',10000,3000]);assert.ok(!JSON.stringify(table).includes('internal-id'));
  assert.ok(!selectStatementTables(r,['summary'],'full').some(t=>t.section==='budgets'));assert.throws(()=>renderStatementPdf(r,['budgets'],'full'),/Selecione informações válidas/);
});
test('orçamentos: persistência atômica, revisão obsoleta, proteção das categorias, restauração e limpeza',async()=>{
  let persisted,fail=false;const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(value){if(fail&&value.budgets?.length)throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced,categoryDeleted,categoryUpdated}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {budgetsReplaced}=require('../src/features/budgets/budgetsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitBudget,captureRecoveryBackup,restoreExternalRecoveryBackup,replaceLocalData}=api;
  store.dispatch(accountsReplaced(base.accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));store.dispatch(appHydrated());
  const state=store.getState(),op={type:'save',draft:b('food')};
  fail=true;await assert.rejects(commitBudget(op,state.budgets.items,state.categories.items));assert.equal(store.getState().budgets.items,state.budgets.items);assert.equal(persisted.budgets,undefined);
  fail=false;await commitBudget(op,state.budgets.items,state.categories.items);assert.deepEqual(persisted.budgets,[b('food')]);assert.deepEqual(persisted.transactions,[]);
  await assert.rejects(commitBudget(op,state.budgets.items,state.categories.items));
  const current=store.getState();store.dispatch(budgetsReplaced([]));assert.equal(store.getState().budgets.items,current.budgets.items);
  store.dispatch(categoryDeleted('category-food'));store.dispatch(categoryUpdated({...base.categories[0],type:'income'}));assert.equal(store.getState().categories.items,current.categories.items);
  const backup=captureRecoveryBackup();await replaceLocalData('transactions');assert.equal(persisted.budgets,undefined);
  await restoreExternalRecoveryBackup(backup);assert.deepEqual(persisted.budgets,[b('food')]);await replaceLocalData('factory');assert.equal(store.getState().budgets.items.length,0);
});

test('orçamentos: recorrência aberta futura entra na previsão sem gravar ou regenerar exclusões',()=>{
  const {createOpenEndedRecurringTransactions}=require('../src/shared/utils/transactionSeries');
  const series=createOpenEndedRecurringTransactions({type:'expense',description:'Mensalidade',amountInCents:3500,date:'2026-01-15',categoryId:'category-food',accountId:bank.id,status:'pending'},'monthly');
  const input=data({transactions:series});
  const before=clone(input);
  const end=series.at(-1).date;
  assert.equal(end,'2026-12-15');
  const jan=b('jan','category-food','2027-01-01');
  const projected=buildBudgetProgress(input,[jan],today)[0];
  assert.equal(projected.paid,0);assert.equal(projected.pending,3500);
  assert.deepEqual(clone(input),before);
  const excluded=series.map(t=>({...t,recurring:{...t.recurring,excludedOccurrences:[13]}}));
  assert.equal(buildBudgetProgress(data({transactions:excluded}),[jan],today)[0].pending,0);
  assert.throws(()=>budgetCycleEnd('9999-12-01'));
});
