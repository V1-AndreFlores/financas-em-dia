const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,filename);
const {planSalarySchedule,planSalaryConfirmation,salaryRecurringGroups,salaryMonthTransactions,salaryPaymentDate,assertNoDuplicateSalaryReceipts}=require('../src/domain/services/salarySchedule');
const {planTransactionEdit}=require('../src/domain/services/transactionEditing');
const {extendOpenEndedRecurringTransactions,createRecurringTransactions,createOpenEndedRecurringTransactions}=require('../src/shared/utils/transactionSeries');
const {todayIsoDate}=require('../src/shared/utils/date');
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {addMissingSubcategories}=require('../src/domain/services/subcategoryCatalog');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {createRecoveryBackup}=require('../src/domain/services/dataMaintenance');
const {withIncomeTransactions}=require('../src/domain/services/incomeManagement');
const {calculateFinancialBalanceSummary}=require('../src/domain/services/financialBalance');
const clone=v=>JSON.parse(JSON.stringify(v));
const base=createInitialSnapshot(),today='2027-02-01';
const bank={...base.accounts[0],id:'bank',type:'checking',isActive:true,initialBalanceDate:'2026-01-01',initialBalanceInCents:0};
const accounts=[bank],categories=base.categories;
const draft={source:'Empresa A',month:'2027-02',accountId:'bank',payments:[{day:15,amountInCents:300000},{day:31,amountInCents:200000}]};
const create=(d=draft,items=[],records=[],accts=accounts,cats=categories)=>planSalarySchedule(items,accts,cats,records,d,today);
const receipt={id:'r',kind:'salary',description:'Salário',accountId:'bank',date:'2027-02-15',amountInCents:300000,status:'pending'};
const detail={id:'i',source:'Empresa A',month:'2027-02',grossInCents:300000,deductions:{inss:0,irrf:0,payroll:0,other:0},receipts:[receipt],createdAt:'2027-02-01T00:00:00Z',updatedAt:'2027-02-01T00:00:00Z'};

test('UX salário: duas recorrências mensais, fim do mês, previsões sem crédito efetivado e sem composição artificial',()=>{
  const items=create();assert.equal(items.length,24);assert.ok(items.every(t=>t.status==='pending'&&t.type==='income'));
  assert.equal(salaryRecurringGroups(items).length,2);
  assert.deepEqual(salaryMonthTransactions(items,'2027-02').map(t=>t.date),['2027-02-15','2027-02-28']);
  assert.deepEqual(salaryMonthTransactions(items,'2027-03').map(t=>t.date),['2027-03-15','2027-03-31']);
  assert.equal(salaryPaymentDate('2028-02',31),'2028-02-29');
  const next=extendOpenEndedRecurringTransactions(items,'2028-03-31');
  assert.deepEqual(salaryMonthTransactions(next,'2028-03').map(t=>t.date),['2028-03-15','2028-03-31']);
  const cash=withIncomeTransactions(items,[]);assert.equal(cash.length,24);
  const balance=calculateFinancialBalanceSummary(accounts,cash,'2027-02-28');
  assert.equal(balance.bankBalanceInCents,0);assert.equal(balance.pendingIncomeThroughPeriodEndInCents,500000);
});
test('UX salário: valida conta, categoria, dias coincidentes, valores e data de início',()=>{
  for(const d of [{source:' '},{month:'2027-13'},{month:'2026-12'},{month:'2028-03'},{payments:[]},{payments:[{day:0,amountInCents:1}]},{payments:[{day:31,amountInCents:0}]},{payments:[{day:29,amountInCents:1},{day:31,amountInCents:2}]}]) assert.throws(()=>create({...draft,...d}));
  assert.throws(()=>create(draft,[],[],[{...bank,type:'benefit'}]));
  assert.throws(()=>create(draft,[],[],[{...bank,isActive:false}]));
  assert.throws(()=>create(draft,[],[],[{...bank,initialBalanceDate:'2027-03-01'}]));
  assert.throws(()=>create(draft,[],[],accounts,categories.filter(c=>c.id!=='category-salary')));
});
test('UX salário: reutiliza séries anteriores sem criar duplicatas e bloqueia sobreposição identificável',()=>{
  const items=create();const before=clone(items);assert.throws(()=>create(draft,items));assert.deepEqual(clone(items),before);
  assert.throws(()=>create(draft,[],[detail]));
  assert.doesNotThrow(()=>create(draft,[],[{...detail,receipts:[{...receipt,status:'recordOnly'}]}]));
  const otherCategory={...items[0],categoryId:'category-other',recurring:undefined};
  assert.throws(()=>create(draft,[otherCategory]));
  const later={...draft,month:'2028-02'};assert.throws(()=>create(later,items));
});
test('UX salário: confirmação individual, ajuste do recebido e manutenção do modelo original',()=>{
  const items=create();const id=items[0].id;const before=clone(items);
  assert.throws(()=>planSalaryConfirmation(items,accounts,categories,id,'2027-02-21',320000,'2027-02-20'));
  const confirmed=planSalaryConfirmation(items,accounts,categories,id,'2027-02-14',320000,'2027-02-20');
  assert.deepEqual(clone(items),before);assert.equal(confirmed[0].status,'paid');assert.equal(confirmed[0].date,'2027-02-14');assert.equal(confirmed[0].amountInCents,320000);
  assert.ok(confirmed.slice(1).every(t=>t.status==='pending'));assert.equal(confirmed[0].recurring.template.amountInCents,300000);
  assert.throws(()=>planSalaryConfirmation(confirmed,accounts,categories,id,'2027-02-14',320000,'2027-02-20'));
  const next=confirmed[1];const adjusted=planTransactionEdit(confirmed,{...next,amountInCents:350000},'following',accounts,categories).items;
  assert.equal(adjusted[0].amountInCents,320000);assert.equal(adjusted[1].amountInCents,350000);
  assert.equal(adjusted[0].recurring.template.amountInCents,350000);
  assert.ok(adjusted.slice(12).every(t=>t.amountInCents===200000));
});
test('UX salário: holerite informativo não gera novo crédito, coincidência exata é bloqueada e legado permanece editável',()=>{
  const items=create();assert.throws(()=>assertNoDuplicateSalaryReceipts(items,[],detail));
  const informational={...detail,receipts:[{...receipt,status:'recordOnly'}]};
  assert.doesNotThrow(()=>assertNoDuplicateSalaryReceipts(items,[],informational));
  assert.equal(withIncomeTransactions(items,[informational]).length,items.length);
  assert.doesNotThrow(()=>assertNoDuplicateSalaryReceipts(items,[detail],detail));
  assert.throws(()=>assertNoDuplicateSalaryReceipts(items,[informational],detail));
  const alreadyPaid={...detail,receipts:[{...receipt,status:'paid'}]};
  assert.throws(()=>planSalaryConfirmation(items,accounts,categories,items[0].id,'2027-02-15',300000,'2027-02-20',[alreadyPaid]));
});
test('UX salário: backup v3 conserva âncora mensal e restaura as recorrências sem mudança de esquema',()=>{
  const items=create();const backup=validateRecoveryBackup(createRecoveryBackup({...base,accounts,transactions:items}));
  assert.deepEqual(clone(backup.snapshot.transactions),clone(items));
  const extended=extendOpenEndedRecurringTransactions(backup.snapshot.transactions,'2028-03-31');
  assert.deepEqual(salaryMonthTransactions(extended,'2028-02').map(t=>t.date),['2028-02-15','2028-02-29']);
});
test('UX salário: persistência atômica, revisão obsoleta e falha de gravação',async()=>{
  let persisted,fail=false;const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(v){if(fail&&v.transactions.length)throw Error('storage failure');persisted=clone(v);}}};
    if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitSalarySchedule}=api;
  store.dispatch(accountsReplaced(accounts));store.dispatch(categoriesReplaced(categories));store.dispatch(settingsReplaced(base.settings));store.dispatch(appHydrated());
  const s=store.getState();const op={type:'create',draft:{...draft,month:todayIsoDate().slice(0,7)}};
  const commit=state=>commitSalarySchedule(op,state.transactions.items,state.accounts.items,state.categories.items,state.income.items);
  await assert.rejects(commit({...s,transactions:{items:[]}}));
  fail=true;await assert.rejects(commit(s));assert.equal(store.getState().transactions.items,s.transactions.items);assert.equal(persisted.transactions.length,0);
  fail=false;await commit(s);assert.equal(persisted.transactions.length,24);assert.equal(store.getState().transactions.items.length,24);assert.equal(persisted.incomeRecords,undefined);
  await assert.rejects(commit(s));
});

test('UX10M: receita comum recorrente no último dia, inclusive fevereiro, backup e confirmação individual',()=>{
  const migratedCategories=addMissingSubcategories(categories);
  const input={type:'income',description:'Pagamento final',amountInCents:200000,date:'2027-02-28',categoryId:'subcategory-salary-monthly',accountId:'bank',status:'pending'};
  const items=createOpenEndedRecurringTransactions(input,'monthly',true);
  assert.deepEqual(items.slice(0,4).map(t=>t.date),['2027-02-28','2027-03-31','2027-04-30','2027-05-31']);
  assert.equal(items[0].recurring.template.date,'2027-03-31');
  const confirmed=planTransactionEdit(items,{...items[0],amountInCents:210000,date:'2027-02-26',status:'paid'},'single',accounts,migratedCategories).items;
  assert.equal(confirmed[0].amountInCents,210000); assert.ok(confirmed.slice(1).every(t=>t.amountInCents===200000&&t.status==='pending'));
  const restored=validateRecoveryBackup(createRecoveryBackup({...base,accounts,categories:migratedCategories,transactions:confirmed})).snapshot.transactions;
  assert.deepEqual(clone(restored),clone(confirmed));
  const extended=extendOpenEndedRecurringTransactions(restored,'2028-03-31');
  assert.equal(extended.find(t=>t.date.startsWith('2028-02')).date,'2028-02-29');
  assert.equal(extended.find(t=>t.date.startsWith('2028-03')).date,'2028-03-31');
  assert.ok(extended.every(t=>t.amountInCents===200000&&t.status==='pending'));
  assert.deepEqual(createRecurringTransactions(input,'monthly',3,true).map(t=>t.date),['2027-02-28','2027-03-31','2027-04-30']);
  assert.deepEqual(createRecurringTransactions(input,'monthly',3).map(t=>t.date),['2027-02-28','2027-03-28','2027-04-28']);
  assert.throws(()=>createOpenEndedRecurringTransactions({...input,date:'2027-02-15'},'monthly',true));
  assert.throws(()=>createOpenEndedRecurringTransactions(input,'weekly',true));
});
test('UX10M: cadastro convencional alerta coincidência sem converter ou duplicar créditos detalhados antigos',()=>{
  const {hasMatchingIncomeCredit}=require('../src/domain/services/incomeReview');
  const existing=create(), before=clone(existing), historical=clone(detail);
  const candidate={...existing[0],id:'new'};
  assert.equal(hasMatchingIncomeCredit([candidate],existing,[]),true);
  assert.equal(hasMatchingIncomeCredit([candidate],[],[detail]),true);
  assert.equal(hasMatchingIncomeCredit([candidate],[],[{...detail,receipts:[{...receipt,status:'recordOnly'}]}]),false);
  assert.equal(hasMatchingIncomeCredit([{...candidate,amountInCents:1}],existing,[detail]),false);
  assert.equal(hasMatchingIncomeCredit([candidate],[{...existing[0],transferId:'x'}],[]),false);
  assert.deepEqual(clone(existing),before);assert.deepEqual(clone(detail),historical);
});
