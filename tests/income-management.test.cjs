const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,filename);
const {incomeNet,validateIncomeRecords,validateIncomeAccounts,planIncomeOperation,copyIncomeMonth,withIncomeTransactions}=require('../src/domain/services/incomeManagement');
const {calculateFinancialBalanceSummary}=require('../src/domain/services/financialBalance');
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {normalizeAppSnapshot}=require('../src/infrastructure/seed/normalizeAppSnapshot');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {createRecoveryBackup,clearFinancialTransactions}=require('../src/domain/services/dataMaintenance');
const {withDebtPaymentTransactions}=require('../src/domain/services/debtPayments');
const clone=v=>JSON.parse(JSON.stringify(v));
const today='2026-03-20',now=`${today}T12:00:00Z`,base=createInitialSnapshot();
const bank={...base.accounts[0],id:'bank',initialBalanceInCents:100000};
const benefit={...bank,id:'benefit',type:'benefit',initialBalanceInCents:0};
const accounts=[bank,benefit];
const salary={id:'income1',source:'Empresa A',month:'2026-03',grossInCents:1000000,deductions:{inss:85000,irrf:65000,payroll:150000,other:10000},receipts:[
  {id:'r1',kind:'salary',description:'Adiantamento',amountInCents:300000,date:'2026-03-15',accountId:'bank',status:'paid'},
  {id:'r2',kind:'salary',description:'Complemento',amountInCents:390000,date:'2026-04-02',accountId:'bank',status:'pending'},
  {id:'r3',kind:'benefit',description:'Alimentação',amountInCents:100000,date:'2026-03-10',accountId:'benefit',status:'paid'},
],createdAt:now,updatedAt:now};
const save=(draft=salary,items=[],accts=accounts)=>planIncomeOperation(items,accts,{type:'save',draft},today);
const sum=items=>items.reduce((s,p)=>s+p.amountInCents,0);

test('renda: bruto menos descontos corresponde exatamente aos créditos líquidos e separa benefícios',()=>{
  assert.equal(incomeNet(salary),690000);
  const records=save();const movements=withIncomeTransactions([],records);
  assert.equal(sum(movements.filter(p=>p.categoryId==='category-salary')),690000);
  assert.equal(sum(movements.filter(p=>p.accountId==='benefit')),100000);
  assert.ok(withIncomeTransactions([],records,[]).every(p=>p.categoryId==='category-other'));
  assert.equal(movements.length,3);assert.ok(movements.every(p=>p.type==='income'&&p.incomeReceiptId));
  assert.equal(calculateFinancialBalanceSummary(accounts,movements,'2026-03-31').bankBalanceInCents,400000);
  assert.equal(calculateFinancialBalanceSummary(accounts,movements,'2026-03-31').benefitBalanceInCents,100000);
  const april=calculateFinancialBalanceSummary(accounts,movements,'2026-04-30');
  assert.equal(april.bankBalanceInCents,400000);assert.equal(april.pendingIncomeThroughPeriodEndInCents,390000);assert.equal(april.projectedBalanceInCents,890000);
});
test('renda: adiantamento e complemento atravessam competências sem duplicar saldo ou descontos de consignado',()=>{
  const debt={id:'debt',creditor:'Banco',description:'Consignado',isPayrollDeducted:true,payments:[{id:'p',paymentDate:'2026-03-15',amountInCents:150000,principalReductionInCents:100000,mode:'recordOnly',createdAt:now}]};
  const before=clone(salary);
  const old=save();const draft={...salary,receipts:salary.receipts.map(p=>p.id==='r2'?{...p,status:'paid',date:'2026-03-20'}:p)};
  const updated=save(draft,old);const movements=withIncomeTransactions(withDebtPaymentTransactions([], [debt]),updated);
  assert.equal(sum(movements),790000);assert.deepEqual(salary,before);
  assert.equal(calculateFinancialBalanceSummary(accounts,movements,today).bankBalanceInCents,790000);
  assert.equal(calculateFinancialBalanceSummary(accounts,movements,today).pendingIncomeThroughPeriodEndInCents,0);
});
test('renda: créditos já contabilizados não geram lançamento adicional e exclusão preserva registros manuais',()=>{
  const ordinary={id:'ordinary',type:'income',status:'paid',amountInCents:300000,date:'2026-03-15',accountId:'bank',categoryId:'category-salary',description:'Salário',createdAt:now,updatedAt:now};
  const draft={...salary,receipts:salary.receipts.map(p=>p.id==='r1'?{...p,status:'recordOnly'}:p)};
  assert.doesNotThrow(()=>save({...draft,receipts:draft.receipts.map(p=>p.id==='r2'?{...p,status:'recordOnly'}:p)}));
  const items=save(draft);const cash=withIncomeTransactions([ordinary],items);
  assert.equal(cash.length,3);assert.equal(sum(cash.filter(p=>p.accountId==='bank')),690000);
  assert.deepEqual(withIncomeTransactions([ordinary],planIncomeOperation(items,accounts,{type:'delete',id:salary.id},today)),[ordinary]);
});
test('renda: múltiplas fontes, cópia de competência, reajuste e datas em mês curto preservam histórico',()=>{
  const january={...salary,month:'2026-01',receipts:salary.receipts.map((p,i)=>({...p,date:i===0?'2026-01-31':i===1?'2026-02-28':'2026-01-15'}))};
  let n=0;const feb=copyIncomeMonth(january,'income2',()=>`copy${++n}`,now);
  assert.equal(feb.month,'2026-02');assert.equal(feb.receipts[0].date,'2026-02-28');assert.ok(feb.receipts.every(p=>p.status==='pending'));
  const adjusted={...feb,grossInCents:feb.grossInCents+10000,receipts:feb.receipts.map((p,i)=>i===0?{...p,amountInCents:p.amountInCents+10000}:p)};
  const other={...salary,id:'income3',source:'Empresa B',receipts:salary.receipts.map(p=>({...p,id:`other-${p.id}`}))};
  const items=save(other,save(adjusted,save(january)));
  assert.equal(items.length,3);assert.equal(incomeNet(items[0]),690000);assert.equal(incomeNet(items[1]),700000);
  assert.throws(()=>save({...salary,id:'dup',source:'empresa b',receipts:salary.receipts.map(p=>({...p,id:`dup-${p.id}`}))},items));
});
test('renda: rejeita soma divergente, datas inválidas, valor fracionário, conta incorreta, duplicidade e recebimento futuro',()=>{
  for(const changes of [{month:'2026-13'},{source:' '},{grossInCents:1},{grossInCents:1.5},{deductions:{...salary.deductions,inss:-1}},{deductions:{...salary.deductions,inss:1000001}}])assert.throws(()=>save({...salary,...changes}));
  for(const changes of [{amountInCents:0},{amountInCents:300001},{date:'2026-02-30'},{date:'2026-03-21'},{accountId:'benefit'},{accountId:'invalid'},{status:'unknown'},{id:'r2'}])assert.throws(()=>save({...salary,receipts:salary.receipts.map((p,i)=>i===0?{...p,...changes}:p)}));
  assert.throws(()=>save(salary,[],[{...bank,isActive:false},benefit]));
  assert.throws(()=>validateIncomeAccounts([salary],[{...bank,initialBalanceDate:'2026-03-16'},benefit]));
  assert.throws(()=>validateIncomeAccounts([salary],[bank,{...benefit,type:'checking'}]));
  const benefitsOnly={...salary,grossInCents:0,deductions:{inss:0,irrf:0,payroll:0,other:0},receipts:[salary.receipts[2]]};
  assert.equal(incomeNet(save(benefitsOnly)[0]),0);
});
test('renda: backup preserva composição e contas, rejeita campos extras e mantém versões anteriores',()=>{
  const snapshot={...base,accounts,incomeRecords:[salary]};
  const copy=validateRecoveryBackup(createRecoveryBackup(snapshot));assert.deepEqual(copy.snapshot.incomeRecords,[salary]);
  assert.deepEqual(normalizeAppSnapshot(snapshot).incomeRecords,[salary]);
  assert.equal(validateRecoveryBackup(createRecoveryBackup(base)).snapshot.incomeRecords,undefined);
  const bad=clone(snapshot);bad.incomeRecords[0].receipts[0].extra='invalid';assert.throws(()=>validateRecoveryBackup(createRecoveryBackup(bad)));
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...snapshot,accounts:[bank]})));
  assert.equal(clearFinancialTransactions(snapshot).incomeRecords,undefined);
  const paid={...salary,receipts:[{...salary.receipts[0],amountInCents:690000},salary.receipts[2]]};
  assert.doesNotThrow(()=>validateIncomeRecords([paid],[{...bank,isActive:false},benefit]));
});
test('renda: persistência atômica, revisão obsoleta, proteção de contas, restauração e limpeza',async()=>{
  let persisted,fail=false;const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(value){if(fail&&value.incomeRecords?.length)throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced,accountDeleted,accountArchived,accountUpdated}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {incomeReplaced}=require('../src/features/income/incomeSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitIncome,commitAccount,captureRecoveryBackup,restoreExternalRecoveryBackup,replaceLocalData}=api;
  store.dispatch(accountsReplaced(accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));store.dispatch(appHydrated());
  const state=store.getState(),op={type:'save',draft:salary};
  await assert.rejects(commitIncome(op,state.income.items,[...state.accounts.items]));
  fail=true;await assert.rejects(commitIncome(op,state.income.items,state.accounts.items));assert.equal(store.getState().income.items,state.income.items);assert.equal(persisted.incomeRecords,undefined);
  fail=false;await commitIncome(op,state.income.items,state.accounts.items);assert.deepEqual(persisted.incomeRecords,[salary]);assert.deepEqual(persisted.transactions,[]);
  await assert.rejects(commitIncome(op,state.income.items,state.accounts.items));
  const current=store.getState();store.dispatch(incomeReplaced([]));assert.equal(store.getState().income.items,current.income.items);
  store.dispatch(accountDeleted(bank.id));store.dispatch(accountArchived(bank.id));store.dispatch(accountUpdated({...bank,type:'benefit'}));assert.equal(store.getState().accounts.items,current.accounts.items);
  await assert.rejects(commitAccount({...bank,isActive:false},current.accounts.items,current.transactions.items));
  const backup=captureRecoveryBackup();await replaceLocalData('transactions');assert.equal(persisted.incomeRecords,undefined);
  await restoreExternalRecoveryBackup(backup);assert.deepEqual(persisted.incomeRecords,[salary]);
  const restored=store.getState();await commitIncome({type:'delete',id:salary.id},restored.income.items,restored.accounts.items);assert.equal(persisted.incomeRecords,undefined);
  await replaceLocalData('factory');assert.equal(store.getState().income.items.length,0);
});
