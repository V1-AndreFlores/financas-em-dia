const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planDebtOperation, summarizeReportedDebts, validateDebts } = require('../src/domain/services/debtManagement');
const { debtOutstanding, debtInstallments, withDebtPaymentTransactions, summarizeDebtCommitments } = require('../src/domain/services/debtPayments');
const { calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const clone = value => JSON.parse(JSON.stringify(value));
const today = '2026-03-20', now = `${today}T12:00:00Z`;
const base = createInitialSnapshot();
const account = {...base.accounts[0], id: 'bank', type: 'checking', isActive: true, initialBalanceDate: '2026-01-01', initialBalanceInCents: 100000};
const accounts = [account];
const debt = {id: 'd1', creditor: 'Credor', description: 'Contrato', kind: 'personal', reportedBalanceInCents: 25000,
  balanceDate: '2026-01-01', nextDueDate: '2026-01-31', remainingInstallments: 3, installmentAmountInCents: 10000,
  isPayrollDeducted: false, isNegativated: true, priority: 'normal', createdAt: now, updatedAt: now};
const payment = {id: 'p1', installment: 1, amountInCents: 4000, principalReductionInCents: 3000,
  mode: 'bank', accountId: account.id, paymentDate: '2026-02-01', createdAt: now};
const paid = planDebtOperation([debt], {type:'pay', id:debt.id, payment}, today, accounts)[0];
const event = {id:'s1', kind:'amortization', date:'2026-03-15', amountInCents:5000, discountInCents:1000, chargesInCents:0,
  balanceAfterInCents:16000, mode:'bank', accountId:account.id, successorId:'d2', createdAt:now};
const successor = {...debt, id:'d2', reportedBalanceInCents:16000, balanceDate:event.date, nextDueDate:'2026-04-15', remainingInstallments:2, installmentAmountInCents:8500};
const op = {type:'settle', id:debt.id, settlement:event, successor};
const plan = (debts = [paid], operation = op, accts = accounts) => planDebtOperation(debts, operation, today, accts);
const reverse = {type:'reverseSettlement', id:debt.id};

test('contratos: amortização preserva histórico, encerra cronograma e calcula novo saldo e projeção', () => {
  const items = plan();
  assert.deepEqual(items[0].payments, [payment]);
  assert.equal(debtOutstanding(items[0], '2026-03-14'), 22000);
  assert.equal(debtOutstanding(items[1], '2026-03-14'), 0);
  assert.equal(debtOutstanding(items[0], '2026-03-15'), 0);
  assert.equal(debtOutstanding(items[1], '2026-03-15'), 16000);
  assert.equal(summarizeReportedDebts(items).totalInCents, 16000);
  assert.equal(debtInstallments(items[0], '2026-03-14').length, 3);
  assert.deepEqual(debtInstallments(items[0], today), []);
  assert.deepEqual(debtInstallments(items[1], today).map(p=>p.dueDate), ['2026-04-15','2026-05-15']);
  assert.equal(summarizeDebtCommitments(items,'2026-04-01','2026-04-30').directDueInCents, 8500);
  assert.equal(summarizeDebtCommitments(items,'2026-04-01','2026-04-30').directOverdueInCents, 0);
  assert.equal(summarizeDebtCommitments(items,'2026-02-01','2026-02-28').directDueInCents, 10000);
  assert.equal(calculateFinancialBalanceSummary(accounts, withDebtPaymentTransactions([],items), today).consolidatedBalanceInCents, 91000);
  assert.deepEqual(plan(items,reverse),[paid]);
});

test('contratos: quitação com desconto não gera parcelas futuras e saída bancária ocorre uma vez', () => {
  const payoff = {...event,kind:'payoff',amountInCents:17000,discountInCents:5000,balanceAfterInCents:0,successorId:undefined};
  const items = plan([paid],{type:'settle',id:debt.id,settlement:payoff});
  assert.equal(items.length,1);
  assert.equal(summarizeReportedDebts(items).totalInCents,0);
  assert.deepEqual(debtInstallments(items[0],today),[]);
  assert.equal(withDebtPaymentTransactions([],items).reduce((sum,p)=>sum+p.amountInCents,0),21000);
  assert.equal(summarizeDebtCommitments(items,'2026-04-01','2026-04-30').directOverdueInCents,0);
  assert.deepEqual(plan(items,reverse),[paid]);
});

test('contratos: renegociação com encargos, sem pagamento, mantém histórico e permite novo cronograma', () => {
  const reneg = {...event,kind:'renegotiation',amountInCents:0,discountInCents:0,chargesInCents:3000,balanceAfterInCents:25000,mode:'recordOnly',accountId:undefined};
  const next = {...successor,kind:'agreement',reportedBalanceInCents:25000,remainingInstallments:5,installmentAmountInCents:5500};
  const items = plan([paid],{type:'settle',id:debt.id,settlement:reneg,successor:next});
  assert.equal(summarizeReportedDebts(items).totalInCents,25000);
  assert.equal(withDebtPaymentTransactions([],items).length,1);
  assert.equal(summarizeDebtCommitments(items,'2026-04-01','2026-04-30').directDueInCents,5500);
  assert.equal(items[1].remainingInstallments,5);
});

test('contratos: consignado já descontado não duplica caixa; amortização bancária extraordinária é explícita', () => {
  const payroll = {...debt,kind:'payroll',isPayrollDeducted:true};
  const next = {...successor,kind:'payroll',isPayrollDeducted:true,reportedBalanceInCents:19000};
  const record = {...event,balanceAfterInCents:19000,mode:'recordOnly',accountId:undefined};
  const recorded = plan([payroll],{...op,settlement:record,successor:next});
  assert.equal(withDebtPaymentTransactions([],recorded).length,0);
  assert.equal(summarizeDebtCommitments(recorded,'2026-04-01','2026-04-30').payrollDueInCents,8500);
  const bank = plan([payroll],{...op,settlement:{...record,mode:'bank',accountId:account.id},successor:next});
  assert.equal(withDebtPaymentTransactions([],bank)[0].amountInCents,5000);
});

test('contratos: rejeita inconsistências de saldo, datas, conta, modalidade e cronograma', () => {
  for(const changes of [{amountInCents:5001},{discountInCents:-1},{chargesInCents:1},{date:'2026-01-31'},{date:'2026-03-21'},
    {date:'2026-02-30'},{kind:'payoff'},{accountId:'missing'},{mode:'recordOnly'},{successorId:undefined},{successorId:'d1'}]) {
    assert.throws(()=>plan([paid],{...op,settlement:{...event,...changes}}));
  }
  for(const changes of [{reportedBalanceInCents:1},{balanceDate:'2026-03-16'},{creditor:'Outro'},{nextDueDate:'2026-03-14'},
    {isPayrollDeducted:true},{remainingInstallments:undefined},{nextDueDate:undefined,remainingInstallments:undefined,installmentAmountInCents:undefined},
    {payments:[]}]) assert.throws(()=>plan([paid],{...op,successor:{...successor,...changes}}));
  for(const changes of [{isActive:false},{type:'benefit'},{initialBalanceDate:'2026-03-16'}]) {
    assert.throws(()=>plan([paid],op,[{...account,...changes}]));
  }
});

test('contratos: bloqueia correções fora da ordem e alteração unilateral de contratos vinculados', () => {
  const items=plan();
  assert.throws(()=>plan(items,op));
  assert.throws(()=>plan(items,{type:'reverse',id:debt.id,paymentId:payment.id}));
  assert.throws(()=>plan(items,{type:'delete',id:successor.id}));
  assert.throws(()=>plan(items,{type:'save',draft:{...successor,reportedBalanceInCents:1}}));
  const nextPayment = {...payment,id:'p2',paymentDate:'2026-03-18',amountInCents:3000,principalReductionInCents:1000};
  const updated = plan(items,{type:'pay',id:successor.id,payment:nextPayment});
  assert.throws(()=>plan(updated,reverse));
  const corrected=plan(updated,{type:'reverse',id:successor.id,paymentId:nextPayment.id});
  assert.deepEqual(plan(corrected,reverse),[paid]);
  const s2={...event,id:'s2',kind:'payoff',amountInCents:16000,discountInCents:0,balanceAfterInCents:0,successorId:undefined,date:'2026-03-19'};
  const chain=plan(items,{type:'settle',id:successor.id,settlement:s2});
  assert.equal(summarizeReportedDebts(chain).totalInCents,0);
  assert.throws(()=>plan(chain,reverse));
  assert.deepEqual(plan(plan(chain,{type:'reverseSettlement',id:successor.id}),reverse),[paid]);
});

test('contratos: backup mantém vínculos, rejeita órfãos, ciclos, conta inválida e campos extras', () => {
  const items=plan();
  const snapshot={...base,accounts,debts:items};
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(snapshot))).snapshot,snapshot);
  assert.throws(()=>normalizeAppSnapshot({...snapshot,debts:[items[0]]}));
  assert.throws(()=>normalizeAppSnapshot({...snapshot,accounts:[]}));
  assert.throws(()=>validateRecoveryBackup(clone(createRecoveryBackup({...snapshot,debts:[{...items[0],settlement:{...event,extra:'x'}},items[1]]}))));
  const cyclicA={...debt,reportedBalanceInCents:10000,balanceDate:today,nextDueDate:today,settlement:{...event,kind:'renegotiation',date:today,amountInCents:0,discountInCents:0,balanceAfterInCents:10000,mode:'recordOnly',accountId:undefined}};
  const cyclicB={...cyclicA,id:'d2',kind:'agreement',settlement:{...cyclicA.settlement,id:'s2',successorId:'d1'}};
  assert.throws(()=>validateDebts([{...cyclicA,kind:'agreement'},cyclicB]),/Ciclo/);
  assert.equal(clearFinancialTransactions(snapshot).debts,undefined);
});

test('contratos: persistência atômica, revisão obsoleta, proteção de conta e restauração', async () => {
  let persisted, fail=false;
  const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository')) return {appDataRepository:{async save(value){if(fail&&value.debts?.[0]?.settlement)throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService'))return {notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return {securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced,accountDeleted,accountUpdated}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {debtsReplaced}=require('../src/features/debts/debtsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitDebt,commitAccount,captureRecoveryBackup,restoreExternalRecoveryBackup,replaceLocalData}=api;
  store.dispatch(accountsReplaced(accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));
  // Sem pagamento regular: comprova que a própria operação contratual protege a conta.
  store.dispatch(debtsReplaced([debt]));store.dispatch(appHydrated());
  const state=store.getState();
  const operation={...op,settlement:{...event,balanceAfterInCents:19000},successor:{...successor,reportedBalanceInCents:19000}};
  await assert.rejects(commitDebt(operation,state.debts.items,[...state.accounts.items]));
  fail=true;await assert.rejects(commitDebt(operation,state.debts.items,state.accounts.items));
  assert.equal(store.getState().debts.items,state.debts.items);assert.equal(persisted.debts[0].settlement,undefined);
  fail=false;await commitDebt(operation,state.debts.items,state.accounts.items);
  assert.equal(persisted.debts.length,2);assert.deepEqual(persisted.transactions,[]);
  await assert.rejects(commitDebt(operation,state.debts.items,state.accounts.items));
  const current=store.getState();store.dispatch(accountDeleted(account.id));store.dispatch(accountUpdated({...account,type:'benefit'}));
  assert.equal(store.getState().accounts.items,current.accounts.items);
  await assert.rejects(commitAccount({...account,initialBalanceDate:'2026-03-16'},current.accounts.items,current.transactions.items));
  const backup=captureRecoveryBackup();await replaceLocalData('transactions');assert.equal(persisted.debts,undefined);
  await restoreExternalRecoveryBackup(backup);assert.equal(persisted.debts.length,2);
  const restored=store.getState();await commitDebt(reverse,restored.debts.items,restored.accounts.items);
  assert.deepEqual(persisted.debts,[debt]);
});
