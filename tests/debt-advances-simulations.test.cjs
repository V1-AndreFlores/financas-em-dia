const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planDebtOperation } = require('../src/domain/services/debtManagement');
const { debtOutstanding, debtInstallments, withDebtPaymentTransactions, summarizeDebtCommitments } = require('../src/domain/services/debtPayments');
const { simulateDebtPrice, simulateDebtPayoff } = require('../src/domain/services/debtSimulations');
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
const debt = {id: 'd1', creditor: 'Credor', description: 'Contrato', kind: 'personal', reportedBalanceInCents: 35000,
  balanceDate: '2026-01-01', nextDueDate: '2026-01-31', remainingInstallments: 4, installmentAmountInCents: 10000,
  isPayrollDeducted: false, isNegativated: false, priority: 'normal', createdAt: now, updatedAt: now};
const draft = {id: 'a1', installments: [4, 3], paymentDate: today, amountInCents: 18001, discountInCents: 1999,
  principalReductionInCents: 15001, mode: 'bank', accountId: 'bank', createdAt: now};
const plan = (items = [debt], changes = {}, accts = accounts) => planDebtOperation(items, {type: 'advance', id: debt.id, draft: {...draft, ...changes}}, today, accts);
const sum = (items, key) => items.reduce((n, p) => n + p[key], 0);

test('antecipação de dívida: lote rateia centavos, preserva vencimentos e distingue desconto e caixa', () => {
  const before = clone(debt);
  const [updated] = plan();
  assert.deepEqual(debt, before);
  assert.deepEqual(updated.payments.map(p => p.installment), [3,4]);
  assert.equal(sum(updated.payments, 'amountInCents'), 18001);
  assert.equal(sum(updated.payments, 'advanceDiscountInCents'), 1999);
  assert.equal(sum(updated.payments, 'principalReductionInCents'), 15001);
  const installments = debtInstallments(updated, today);
  assert.deepEqual(installments.map(p => p.dueDate), ['2026-01-31','2026-02-28','2026-03-31','2026-04-30']);
  assert.deepEqual(installments.map(p => p.outstandingInCents), [10000,10000,0,0]);
  assert.equal(debtOutstanding(updated), 19999);
  assert.equal(debtOutstanding(updated, '2026-03-19'), 35000);
  assert.equal(debtInstallments(updated, '2026-03-19')[3].outstandingInCents, 10000);
  assert.equal(summarizeDebtCommitments([updated], '2026-03-01', '2026-04-30').directDueInCents, 0);
  const movements = withDebtPaymentTransactions([], [updated]);
  assert.equal(sum(movements, 'amountInCents'), 18001);
  assert.equal(calculateFinancialBalanceSummary(accounts, movements, today).consolidatedBalanceInCents, 81999);
});

test('antecipação de dívida: parcial de uma parcela, complemento regular e correção preservam as demais', () => {
  const [partial] = plan([debt], {installments: [3], amountInCents: 3000, discountInCents: 1000, principalReductionInCents: 2500});
  assert.equal(debtInstallments(partial, today)[2].outstandingInCents, 6000);
  const payment = {id:'regular', installment:3, paymentDate:today, amountInCents:6000, principalReductionInCents:5000, mode:'recordOnly', createdAt:now};
  const [completed] = planDebtOperation([partial], {type:'pay',id:debt.id,payment}, today, accounts);
  assert.equal(debtInstallments(completed, today)[2].status, 'paid');
  assert.throws(() => planDebtOperation([partial], {type:'pay',id:debt.id,payment:{...payment,amountInCents:6001}}, today, accounts));
  const [corrected] = planDebtOperation([completed], {type:'reverse',id:debt.id,paymentId:'a1:3'}, today, accounts);
  assert.equal(debtInstallments(corrected,today)[2].outstandingInCents, 4000);
  assert.equal(debtInstallments(corrected,today)[3].outstandingInCents, 10000);
  assert.equal(debtOutstanding(corrected), 30000);
  assert.deepEqual(withDebtPaymentTransactions([], [corrected]), []);
});

test('antecipação de dívida: rejeita seleção, datas, valores, desconto, conta e duplicidade incoerentes', () => {
  for (const changes of [{installments:[]},{installments:[3,3]},{installments:[2,3]},{installments:[3,5]},
    {paymentDate:'2026-03-21'},{paymentDate:'2025-12-31'},{paymentDate:'2026-02-30'},
    {amountInCents:18000},{discountInCents:2000},{discountInCents:-1},{amountInCents:1,discountInCents:19999},
    {principalReductionInCents:20001},{principalReductionInCents:-1},{accountId:'invalid'},{mode:'recordOnly'}, {mode:'bad'}]) {
    assert.throws(() => plan([debt], changes), JSON.stringify(changes));
  }
  assert.throws(() => plan(plan()));
  for (const changes of [{type:'benefit'},{isActive:false},{initialBalanceDate:'2026-03-21'}]) assert.throws(() => plan([debt],{},[{...account,...changes}]));
  const tiny = {...debt, installmentAmountInCents:1, reportedBalanceInCents:4};
  const [result] = plan([tiny], {amountInCents:2,discountInCents:0,principalReductionInCents:2});
  assert.deepEqual(result.payments.map(p => p.amountInCents), [1,1]);
  const [existing] = plan([debt],{installments:[3],amountInCents:1000,discountInCents:0,principalReductionInCents:0});
  assert.throws(() => plan([existing],{paymentDate:'2026-03-19'}));
});

test('antecipação de dívida: consignado permite saída extraordinária explícita ou registro sem duplicação', () => {
  const payroll = {...debt, kind:'payroll', isPayrollDeducted:true};
  const [bank] = plan([payroll]);
  assert.equal(sum(withDebtPaymentTransactions([], [bank]),'amountInCents'),18001);
  const [recorded] = plan([payroll],{mode:'recordOnly',accountId:undefined});
  assert.deepEqual(withDebtPaymentTransactions([], [recorded]),[]);
  assert.equal(debtOutstanding(recorded),debtOutstanding(bank));
  assert.throws(() => planDebtOperation([payroll],{type:'pay',id:debt.id,payment:bank.payments[0]},today,accounts));
});

test('antecipação de dívida: backup preserva desconto, rejeita campos extras, parcelas vencidas e excesso', () => {
  const items = plan();
  const snapshot = {...base,accounts,debts:items};
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(snapshot))).snapshot,snapshot);
  assert.throws(() => normalizeAppSnapshot({...snapshot,accounts:[]}));
  for (const changes of [{advanceDiscountInCents:-1},{advanceDiscountInCents:99999},{installment:1},{secret:'x'}]) {
    const invalid = {...snapshot,debts:[{...items[0],payments:[{...items[0].payments[0],...changes},items[0].payments[1]]}]};
    assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup(invalid))));
  }
  assert.equal(clearFinancialTransactions(snapshot).debts,undefined);
});

test('simulação de dívida: Price compara prazo e parcela com juros arredondados e sem alterar o cadastro', () => {
  const before = clone(debt);
  const result = simulateDebtPrice(1000000, 100, 24, 200000);
  const expected = 1000000 * 0.01 / (1 - Math.pow(1.01, -24));
  assert.ok(Math.abs(result.baseline.installmentInCents - expected) <= 2);
  assert.equal(result.baseline.months,24);
  assert.equal(result.reducePayment.months,24);
  assert.ok(result.reducePayment.installmentInCents < result.baseline.installmentInCents);
  assert.equal(result.reduceTerm.installmentInCents,result.baseline.installmentInCents);
  assert.ok(result.reduceTerm.months < 24);
  assert.ok(result.interestSavedReducingTermInCents > result.interestSavedReducingPaymentInCents);
  for (const p of [result.reducePayment,result.reduceTerm]) assert.equal(p.futureTotalInCents - p.interestInCents,800000);
  assert.deepEqual(debt,before);
  assert.deepEqual(simulateDebtPrice(100,0,3,0).baseline,{installmentInCents:34,lastInstallmentInCents:32,months:3,futureTotalInCents:100,interestInCents:0});
  const full = simulateDebtPrice(100,100,12,100);
  assert.equal(full.reduceTerm.futureTotalInCents,0);
  assert.equal(full.reducePayment.months,0);
});

test('simulação de dívida: desconto e encargos hipotéticos, sem juros e validação de limites', () => {
  assert.deepEqual(simulateDebtPayoff(35000,7000,1000),{balanceInCents:35000,discountInCents:7000,chargesInCents:1000,payoffInCents:29000,netDiscountInCents:6000});
  assert.equal(simulateDebtPayoff(100,100,0).payoffInCents,0);
  for (const args of [[0,0,12,0],[100,-1,12,0],[100,10001,12,0],[100,0,0,0],[100,0,1201,0],[100,0,12,101],[1.5,0,12,0]]) assert.throws(() => simulateDebtPrice(...args));
  for (const args of [[100,101,0],[0,0,0],[100,-1,0],[100,0,-1],[Number.MAX_SAFE_INTEGER,0,1]]) assert.throws(() => simulateDebtPayoff(...args));
  const tiny = simulateDebtPrice(1,10000,1200,0);
  assert.equal(tiny.baseline.futureTotalInCents,2);
});

test('antecipação de dívida: grava lote atomicamente, rejeita revisão obsoleta, simulação não persiste e restaura backup', async () => {
  let persisted, fail = false, writes = 0;
  const load = Module._load;
  Module._load = function(request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return {appDataRepository:{async save(value){if(fail&&value.debts?.[0]?.payments?.length)throw Error('storage failure');persisted=clone(value);writes++;},async resetToFactory(value){persisted=clone(value);writes++;}}};
    if (request.endsWith('/notifications/notificationService')) return {notificationService:{sync:async()=>{}}};
    if (request.endsWith('/security/securityService')) return {securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced,accountDeleted}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {debtsReplaced}=require('../src/features/debts/debtsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitDebt,captureRecoveryBackup,restoreExternalRecoveryBackup,replaceLocalData}=api;
  store.dispatch(accountsReplaced(accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));
  store.dispatch(debtsReplaced([debt]));store.dispatch(appHydrated());
  const state=store.getState(); const op={type:'advance',id:debt.id,draft};
  await assert.rejects(commitDebt(op,state.debts.items,[...state.accounts.items]));
  fail=true;await assert.rejects(commitDebt(op,state.debts.items,state.accounts.items));
  assert.equal(store.getState().debts.items,state.debts.items);assert.equal(persisted.debts[0].payments,undefined);
  fail=false;await commitDebt(op,state.debts.items,state.accounts.items);
  assert.equal(persisted.debts[0].payments.length,2);assert.deepEqual(persisted.transactions,[]);
  await assert.rejects(commitDebt(op,state.debts.items,state.accounts.items));
  const current=store.getState();store.dispatch(accountDeleted(account.id));assert.equal(store.getState().accounts.items,current.accounts.items);
  const count=writes;simulateDebtPrice(19999,100,12,1000);simulateDebtPayoff(19999,999,0);
  assert.equal(writes,count);assert.equal(store.getState().debts.items,current.debts.items);
  const backup=captureRecoveryBackup();await replaceLocalData('transactions');assert.equal(persisted.debts,undefined);
  await restoreExternalRecoveryBackup(backup);assert.equal(persisted.debts[0].payments.length,2);
  const restored=store.getState();await commitDebt({type:'reverse',id:debt.id,paymentId:'a1:3'},restored.debts.items,restored.accounts.items);
  assert.equal(persisted.debts[0].payments.length,1);
});
