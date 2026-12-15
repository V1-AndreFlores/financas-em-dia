const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText, filename);
const {buildHousingHealth}=require('../src/domain/services/housingHealth');
const {isHousingGrossIncome}=require('../src/domain/entities/Settings');
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {normalizeAppSnapshot}=require('../src/infrastructure/seed/normalizeAppSnapshot');
const {createRecoveryBackup,restoreRecoverySnapshot}=require('../src/domain/services/dataMaintenance');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {classifyMcmvIncome}=require('../src/domain/services/mcmvRules');
const {loadBundledMcmvRules}=require('../src/infrastructure/configuration/bundledMcmvRules');
const today='2026-12-15', now=today+'T12:00:00Z', seed=createInitialSnapshot();
const bank={...seed.accounts[0],id:'bank',type:'checking',isActive:true,initialBalanceInCents:-250000,initialBalanceDate:'2026-01-01',overdraftLimitInCents:1500000};
const benefit={...bank,id:'benefit',type:'benefit',initialBalanceInCents:0};
const t=(id,type,amountInCents,date,status='paid',accountId='bank',extra={})=>({id,type,amountInCents,date,status,accountId,categoryId:'category-other',description:id,createdAt:now,updatedAt:now,...extra});
const loan={id:'loan',creditor:'Banco A',description:'Empréstimo',kind:'personal',reportedBalanceInCents:1000000,balanceDate:'2026-12-01',nextDueDate:'2026-12-20',remainingInstallments:10,installmentAmountInCents:100000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now};
const payroll={...loan,id:'payroll',kind:'payroll',isPayrollDeducted:true,reportedBalanceInCents:3000000};
const open={...loan,id:'open',kind:'other',nextDueDate:undefined,remainingInstallments:undefined,installmentAmountInCents:undefined,archived:true,payoffOffer:{amountInCents:200000,balanceInCents:1000000,recordedOn:today,source:'serasa'}};
const card={id:'card',name:'Cartão',limitInCents:1000000,closingDay:5,dueDay:15,isActive:false,createdAt:now,updatedAt:now};
const purchase={id:'purchase',cardId:'card',categoryId:'category-other',description:'Compra',amountInCents:120000,purchaseDate:'2026-11-10',installments:1,createdAt:now,updatedAt:now};
const payment={id:'payment',cardId:'card',dueDate:'2026-12-15',accountId:'bank',amountInCents:40000,paymentDate:'2026-12-15',createdAt:now};
const data=(extra={})=>({accounts:[bank,benefit],categories:seed.categories,transactions:[],...extra});
test('UX10M14: histórico de três ciclos completos, separado do ciclo atual; benefícios e transferências excluídos',()=>{
 const history=['09','10','11'].flatMap((m,i)=>[t('salary'+m,'income',800000,`2026-${m}-15`),t('expense'+m,'expense',400000+i*30000,`2026-${m}-20`)]);
 const input=data({transactions:[...history,t('salary','income',800000,'2026-12-10'),t('ordinary','expense',480000,'2026-12-12'),t('benefit','income',70000,'2026-12-01','paid','benefit'),t('transfer','income',100000,'2026-12-01','paid','bank',{transferId:'transfer'}),t('future','income',999999,'2027-01-01','pending'),t('arrears','expense',20000,'2026-11-25','pending')]});
 const before=JSON.stringify(input), result=buildHousingHealth(input,today,1);
 assert.equal(result.observedMonths,3); assert.deepEqual(result.average,{income:800000,expenses:430000});
 assert.equal(result.current.income,800000);assert.equal(result.current.ordinary,480000);assert.equal(result.priorPending,20000);assert.equal(result.expense,500000);assert.equal(result.remaining,300000);assert.equal(JSON.stringify(input),before);
 const custom=buildHousingHealth(input,today,15);assert.equal(custom.period.start,'2026-12-15');assert.equal(custom.history[0].start,'2026-09-15');
});
test('UX10M14: fatura parcial não duplica compra; consignado não repete desconto; arquivados, propostas e parcelas diretas permanecem',()=>{
 const input=data({transactions:[t('salary','income',800000,'2026-12-10'),t('ordinary','expense',300000,'2026-12-12')],debts:[loan,payroll,open],creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[payment]});
 const h=buildHousingHealth(input,today,1);
 assert.equal(h.current.card,40000); assert.equal(h.cardDue,80000);assert.equal(h.cardOutstanding,80000);assert.equal(h.directDebtDue,100000);assert.equal(h.expense,520000);assert.equal(h.remaining,280000);assert.equal(h.ratio,.65);
 assert.equal(h.totalInCents,5000000);assert.equal(h.estimatedInCents,4200000);assert.equal(h.savingsInCents,800000);assert.equal(h.unscheduledDebts,1);assert.equal(h.possibleOverlap,true);assert.equal(h.observedMonths,0);assert.equal(h.average,null);
});
test('UX10M14: dados insuficientes não produzem percentual; limites não são saldo e conta negativa não é ocultada por outra positiva',()=>{
 const positive={...bank,id:'positive',initialBalanceInCents:500000};
 const future={...bank,id:'future',initialBalanceDate:'2027-01-01'};
 const h=buildHousingHealth(data({accounts:[bank,positive,future,benefit],debts:[payroll]}),today,1);
 assert.equal(h.ratio,null);assert.equal(h.average,null);assert.equal(h.bankBalance,250000);assert.equal(h.negativeBalances,250000);assert.equal(h.incompleteAccounts,1);assert.equal(h.expense,0);assert.equal(h.totalInCents,3000000);
});
test('UX10M14: renda bruta opcional, limites exatos de faixa, backup compatível e rejeição de valores inválidos',()=>{
 const rules=loadBundledMcmvRules();
 for(const [v,id] of [[320000,1],[320001,2],[500001,3],[960001,4],[1300000,4]])assert.equal(classifyMcmvIncome(rules,v,today).band.id,id);
 assert.equal(classifyMcmvIncome(rules,1300001,today).status,'aboveLimit');
 assert.equal(classifyMcmvIncome(rules,1000000,'2027-03-14').status,'rulesUnavailable');
 const legacy=validateRecoveryBackup(createRecoveryBackup(seed));assert.equal(legacy.snapshot.settings.housingGrossIncomeInCents,undefined);
 const valid={...seed,settings:{...seed.settings,housingGrossIncomeInCents:969000}};
 const backed=validateRecoveryBackup(createRecoveryBackup(valid));assert.equal(restoreRecoverySnapshot(backed,seed).settings.housingGrossIncomeInCents,969000);assert.deepEqual(backed.snapshot.transactions,seed.transactions);
 for(const v of [null,0,-1,1.2,NaN,Infinity,'969000',100000000001]){assert.equal(isHousingGrossIncome(v),false);const invalid={...seed,settings:{...seed.settings,housingGrossIncomeInCents:v}};assert.equal(normalizeAppSnapshot(invalid).settings.housingGrossIncomeInCents,undefined);assert.throws(()=>validateRecoveryBackup(createRecoveryBackup(invalid)));}
});
test('UX10M14: Redux salva renda automaticamente após debounce, preserva última válida e restaura sem lançar receita',async()=>{
 let active=null;const saves=[];
 const repository={async save(s){active=structuredClone(s);saves.push(active);},async resetToFactory(s){active=structuredClone(s);}};
 const original=Module._load;Module._load=function(request,...args){if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:repository};if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};return original.call(this,request,...args);};
 let api;try{api=require('../src/application/store/index');}finally{Module._load=original;}
 const {store}=api;const {settingsReplaced,housingGrossIncomeChanged}=require('../src/features/settings/settingsSlice');
 const {accountsReplaced}=require('../src/features/accounts/accountsSlice');const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');const {transactionsReplaced}=require('../src/features/transactions/transactionsSlice');const {appHydrated}=require('../src/features/app/appSlice');
 store.dispatch(accountsReplaced(seed.accounts));store.dispatch(categoriesReplaced(seed.categories));store.dispatch(transactionsReplaced(seed.transactions));store.dispatch(settingsReplaced(seed.settings));store.dispatch(appHydrated());
 store.dispatch(housingGrossIncomeChanged(900));store.dispatch(housingGrossIncomeChanged(969000));store.dispatch(housingGrossIncomeChanged(-1));store.dispatch(housingGrossIncomeChanged(0));
 assert.equal(store.getState().settings.housingGrossIncomeInCents,969000);assert.equal(active,null);
 await new Promise(resolve=>setTimeout(resolve,400));assert.equal(saves.length,1);assert.equal(active.settings.housingGrossIncomeInCents,969000);assert.deepEqual(active.transactions,seed.transactions);
 const backup=api.captureRecoveryBackup();await api.replaceLocalData('factory');assert.equal(store.getState().settings.housingGrossIncomeInCents,undefined);
 await api.restoreExternalRecoveryBackup(backup);assert.equal(store.getState().settings.housingGrossIncomeInCents,969000);assert.equal(active.settings.housingGrossIncomeInCents,969000);
});
