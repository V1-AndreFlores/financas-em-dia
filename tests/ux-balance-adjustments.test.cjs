const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module,filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {planBalanceAdjustment,validateBalanceAdjustments}=require('../src/domain/services/balanceAdjustments');
const {calculateAccountBalances}=require('../src/domain/services/financialBalance');
const {planAccountSave,planAccountDelete}=require('../src/domain/services/accountManagement');
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {createRecoveryBackup,clearFinancialTransactions}=require('../src/domain/services/dataMaintenance');
const {buildFinancialStatement}=require('../src/domain/services/financialStatement');
const {buildFinancialPlan}=require('../src/domain/services/financialPlanning');
const {withCardPaymentTransactions}=require('../src/domain/services/creditCardPayments');
const {withDebtPaymentTransactions}=require('../src/domain/services/debtPayments');
const {withIncomeTransactions}=require('../src/domain/services/incomeManagement');
const {encryptPortableBackup,decryptPortableBackup}=require('../src/infrastructure/backup/portableBackup.web');
const clone=x=>JSON.parse(JSON.stringify(x));
const seed=createInitialSnapshot(), today='2026-12-14', now=today+'T12:00:00Z';
const bank={...seed.accounts[0],id:'bank',initialBalanceInCents:100000,initialBalanceDate:'2026-01-01',type:'checking'};
const tx=(id,type,amountInCents,date,status='paid')=>({id,description:id,accountId:bank.id,categoryId:'category-other',entryMode:'single',notes:undefined,recurring:undefined,installment:undefined,type,amountInCents,date,status,createdAt:now,updatedAt:now});
const base={...seed,accounts:[bank],transactions:[tx('expense','expense',30000,'2026-12-13'),tx('income','income',50000,today),tx('future','expense',10000,'2026-12-20','pending')]};
const draft=(changes={})=>({id:'adjust-1',date:today,targetBalanceInCents:-10000,reason:'Diferença conferida',createdAt:now,...changes});
const apply=(data=base,d=draft(),date=today)=>({...data,accounts:planBalanceAdjustment(data,bank.id,d,date)});
const balance=(s,date=today)=>calculateAccountBalances(s.accounts,withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions(s.transactions,s.creditCardPayments??[],s.creditCards??[]),s.debts??[]),s.incomeRecords??[],s.categories),date)[0];
test('UX10M4: ajuste em centavos, saldo negativo e zero, histórico anterior preservado e projeção mantém pendências',()=>{
 const before=JSON.stringify(base), adjusted=apply();
 assert.equal(balance(base).balanceInCents,120000);assert.equal(balance(adjusted).balanceInCents,-10000);
 assert.equal(balance(adjusted,'2026-12-13').balanceInCents,70000);assert.equal(balance(adjusted,'2026-12-31').projectedBalanceInCents,-20000);
 assert.equal(adjusted.accounts[0].initialBalanceInCents,100000);assert.equal(adjusted.transactions,base.transactions);
 assert.equal(adjusted.accounts[0].balanceAdjustments[0].differenceInCents,-130000);
 const second=apply(adjusted,draft({id:'second',targetBalanceInCents:0}));
 assert.equal(balance(second).balanceInCents,0);assert.equal(second.accounts[0].balanceAdjustments.length,2);
 assert.equal(JSON.stringify(base),before);
});
test('UX10M4: ajuste considera salário detalhado, pagamento de fatura, dívida e consignado sem duplicação',()=>{
 const paid={id:'card-payment',cardId:'card',dueDate:today,accountId:bank.id,paymentDate:today,amountInCents:15000,createdAt:now};
 const d={id:'debt',creditor:'Credor',description:'Empréstimo',kind:'personal',reportedBalanceInCents:50000,balanceDate:'2026-01-01',isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,payments:[{id:'payment',paymentDate:today,amountInCents:5000,principalReductionInCents:3000,mode:'bank',accountId:bank.id,createdAt:now}]};
 const payroll={...d,id:'payroll',kind:'payroll',isPayrollDeducted:true,payments:[{...d.payments[0],id:'payroll-payment',mode:'recordOnly',accountId:undefined}]};
 const income={id:'salary',source:'Empresa',month:'2026-12',grossInCents:20000,deductions:{inss:0,irrf:0,payroll:0,other:0},receipts:[{id:'receipt',kind:'salary',description:'Salário',date:today,status:'paid',amountInCents:20000,accountId:bank.id}],createdAt:now,updatedAt:now};
 const data={...base,creditCardPayments:[paid],debts:[d,payroll],incomeRecords:[income]};
 assert.equal(balance(data).balanceInCents,120000);const result=apply(data,draft({targetBalanceInCents:125000}));
 assert.equal(result.accounts[0].balanceAdjustments[0].differenceInCents,5000);assert.equal(balance(result).balanceInCents,125000);
});
test('UX10M4: ajustes não são receitas/despesas; PDF detalhado registra diferença sem notas, planejamento usa saldo correto',()=>{
 const adjusted=apply();const report=buildFinancialStatement(adjusted,{start:'2026-12-01',end:'2026-12-31',asOf:today,financialMonthStartDay:1,projectionCycles:1});
 const before=buildFinancialStatement(base,{start:'2026-12-01',end:'2026-12-31',asOf:today,financialMonthStartDay:1,projectionCycles:1});
 assert.deepEqual(report.tables.find(t=>t.id==='flow-summary'),before.tables.find(t=>t.id==='flow-summary'));
 assert.deepEqual(report.tables.find(t=>t.id==='category-totals'),before.tables.find(t=>t.id==='category-totals'));
 const event=report.tables.find(t=>t.id==='account-adjustments');assert.deepEqual(event.rows[0].slice(1),[today,120000,-10000,-130000]);
 assert.ok(!JSON.stringify(report).includes('Diferença conferida'));assert.ok(!JSON.stringify(report).includes('adjust-1'));
 const plan=buildFinancialPlan(adjusted,today,1,2), original=buildFinancialPlan(base,today,1,2);
 assert.equal(plan.rows[0].baseline,-20000);assert.equal(plan.income,original.income);assert.equal(plan.expenses,original.expenses);
});
test('UX10M4: bloqueia ajuste inválido, conta inativa, data anterior/futura, revisão de abertura e exclusão do histórico',()=>{
 for(const changes of [{date:'2026-12-13'},{date:'2026-12-15'},{targetBalanceInCents:120000},{targetBalanceInCents:1.5},{reason:' '},{id:''}])assert.throws(()=>apply(base,draft(changes)));
 assert.throws(()=>apply({...base,accounts:[{...bank,isActive:false}]}));assert.throws(()=>apply({...base,accounts:[{...bank,initialBalanceDate:'2026-12-15'}]}));
 const adjusted=apply(), a=adjusted.accounts[0];assert.throws(()=>apply(adjusted,draft({targetBalanceInCents:0})));
 assert.throws(()=>planAccountDelete([a],[],bank.id));assert.throws(()=>planAccountSave([a],[],{...a,balanceAdjustments:undefined}));
 assert.throws(()=>planAccountSave([a],[],{...a,initialBalanceInCents:10}));assert.throws(()=>planAccountSave([a],[],{...a,type:'benefit'}));
 assert.deepEqual(planAccountSave([a],[],{...a,name:'Renomeada'})[0].balanceAdjustments,a.balanceAdjustments);
});
test('UX10M4: backup anterior e novo, criptografia, validação estrita e limpeza conservam a abertura',async()=>{
 const adjusted=apply();const backup=createRecoveryBackup(adjusted);assert.deepEqual(validateRecoveryBackup(clone(backup)).snapshot,adjusted);
 assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(base))).snapshot,base);
 const encrypted=await encryptPortableBackup(backup);const restored=await decryptPortableBackup(encrypted.content,encrypted.recoveryKey);assert.deepEqual(restored.snapshot,adjusted);
 for(const changes of [{differenceInCents:1},{date:'2026-02-31'},{reason:''},{privateField:'x'}]){const invalid=clone(backup);Object.assign(invalid.snapshot.accounts[0].balanceAdjustments[0],changes);assert.throws(()=>validateRecoveryBackup(invalid));}
 const cleared=clearFinancialTransactions(adjusted);assert.equal(cleared.accounts[0].balanceAdjustments,undefined);assert.equal(cleared.accounts[0].initialBalanceInCents,bank.initialBalanceInCents);
 assert.equal(cleared.transactions.length,0);
});
test('UX10M4: gravação antes do Redux e proteção de revisão obsoleta',async()=>{
 let saved,fail=false;const load=Module._load;
 Module._load=function(request,...args){if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(value){if(fail&&value.accounts.some(a=>a.balanceAdjustments))throw Error('storage failure');saved=clone(value);}}};if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};if(request.endsWith('/security/securityService'))return{securityService:{}};return load.call(this,request,...args);};
 let api;try{api=require('../src/application/store');}finally{Module._load=load;}
 const {accountsReplaced,accountDeleted,accountUpdated}=require('../src/features/accounts/accountsSlice');const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');const {transactionsReplaced}=require('../src/features/transactions/transactionsSlice');const {settingsReplaced}=require('../src/features/settings/settingsSlice');const {appHydrated}=require('../src/features/app/appSlice');
 const {store,commitBalanceAdjustment}=api;store.dispatch(accountsReplaced([bank]));store.dispatch(categoriesReplaced(seed.categories));store.dispatch(transactionsReplaced([]));store.dispatch(settingsReplaced(seed.settings));store.dispatch(appHydrated());
 const date=require('../src/shared/utils/date').todayIsoDate(), session=store.getState(), d=draft({date,targetBalanceInCents:50000});
 await assert.rejects(commitBalanceAdjustment(bank.id,d,session,99999),/saldo mudou/i);
 fail=true;await assert.rejects(commitBalanceAdjustment(bank.id,d,session,100000),/storage failure/);assert.equal(store.getState().accounts.items,session.accounts.items);assert.deepEqual(saved.accounts,clone(session.accounts.items));
 fail=false;await commitBalanceAdjustment(bank.id,d,session,100000);const current=store.getState();assert.equal(current.accounts.items[0].balanceAdjustments[0].differenceInCents,-50000);assert.deepEqual(saved.accounts,clone(current.accounts.items));
 await assert.rejects(commitBalanceAdjustment(bank.id,{...d,id:'stale',targetBalanceInCents:1},session,100000),/mudou/);
 store.dispatch(accountDeleted(bank.id));store.dispatch(accountUpdated({...bank,name:'Alterada'}));assert.equal(store.getState().accounts.items,current.accounts.items);
});
