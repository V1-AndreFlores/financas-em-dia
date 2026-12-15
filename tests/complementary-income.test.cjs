const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { COMPLEMENTARY_INCOME_LABELS, incomeNet, planIncomeOperation, copyIncomeMonth, withIncomeTransactions } = require('../src/domain/services/incomeManagement');
const { calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const clone = v => JSON.parse(JSON.stringify(v));
const today = '2026-12-13', now = `${today}T12:00:00Z`, base = createInitialSnapshot();
const bank = { ...base.accounts[0], id: 'bank', initialBalanceInCents: 100000, initialBalanceDate: '2026-01-01' };
const benefit = { ...bank, id: 'benefit', type: 'benefit', initialBalanceInCents: 0 };
const accounts = [bank, benefit];
const receipt = (id, amountInCents, date, status = 'pending') => ({ id, kind: 'salary', description: id, amountInCents, date, status, accountId: bank.id });
const zeros = { inss: 0, irrf: 0, payroll: 0, other: 0 };
const salary = { id: 'salary', source: 'Empresa A', month: '2026-12', grossInCents: 1000000, deductions: { ...zeros, other: 200000 }, receipts: [receipt('salario',800000,'2026-12-10','paid')], createdAt: now, updatedAt: now };
const thirteenth = { ...salary, id: '13', complement: { kind: 'thirteenth', reference: '13º 2026' }, deductions: { ...zeros, inss: 85000, irrf: 65000 }, receipts: [receipt('primeira',500000,'2026-11-30','paid'), receipt('segunda',350000,'2026-12-20')] };
const extra = (kind, id = kind) => ({ ...salary, id, complement: { kind, reference: id, ...(kind === 'vacation' ? { vacationThirdInCents: 25000 } : {}) }, grossInCents: 100000, deductions: zeros, receipts: [receipt(`r-${id}`,100000,'2026-12-10','paid')] });
const save = (draft, items = [], accts = accounts) => planIncomeOperation(items, accts, { type: 'save', draft }, today);

test('receitas complementares: décimo terceiro em duas datas e salário da mesma competência, descontos sem duplicar caixa', () => {
  const items = save(thirteenth, save(salary));
  assert.equal(incomeNet(items[1]),850000);
  const movements = withIncomeTransactions([], items, base.categories);
  assert.equal(movements.length,3);
  assert.equal(movements.filter(p=>p.categoryId==='category-extra-income').reduce((s,p)=>s+p.amountInCents,0),850000);
  const nov = calculateFinancialBalanceSummary(accounts,movements,'2026-11-30');
  const dec = calculateFinancialBalanceSummary(accounts,movements,'2026-12-31');
  assert.equal(nov.bankBalanceInCents,600000);
  assert.equal(dec.bankBalanceInCents,1400000);
  assert.equal(dec.pendingIncomeThroughPeriodEndInCents,350000);
  assert.equal(dec.projectedBalanceInCents,1750000);
});

test('receitas complementares: adicional de férias é parte do bruto, não um crédito adicional', () => {
  const vacation = { ...extra('vacation'), grossInCents: 400000, complement: { kind:'vacation', reference:'Férias dezembro', vacationThirdInCents:100000 }, deductions: {...zeros,other:30000}, receipts:[receipt('ferias',370000,'2026-12-10','paid')] };
  const items = save(vacation);
  assert.equal(incomeNet(items[0]),370000);
  assert.equal(items[0].grossInCents-items[0].complement.vacationThirdInCents,300000);
  assert.equal(withIncomeTransactions([],items).length,1);
  assert.equal(withIncomeTransactions([],items)[0].amountInCents,370000);
  for (const amount of [-1,400001,1.5,undefined]) assert.throws(()=>save({...vacation,complement:{...vacation.complement,vacationThirdInCents:amount}}));
});

test('receitas complementares: todos os tipos, múltiplas referências e categorias de renda extra e reembolso', () => {
  let items=save(salary);
  for (const kind of Object.keys(COMPLEMENTARY_INCOME_LABELS)) items=save(extra(kind),items);
  items=save(extra('reimbursement','outro-reembolso'),items);
  assert.equal(items.length,10);
  const movements=withIncomeTransactions([],items,base.categories);
  assert.equal(movements.filter(p=>p.categoryId==='category-refund').length,2);
  assert.equal(movements.filter(p=>p.categoryId==='category-extra-income').length,7);
  assert.ok(withIncomeTransactions([],items,[]).every(p=>p.categoryId==='category-other'));
  assert.throws(()=>save({...extra('reimbursement','new'),source:'empresa a',complement:{kind:'reimbursement',reference:'OUTRO-REEMBOLSO'}},items));
});

test('receitas complementares: valores já incluídos no salário ou lançados manualmente não movimentam caixa novamente', () => {
  const recordOnly={...thirteenth,receipts:thirteenth.receipts.map(p=>({...p,status:'recordOnly'}))};
  const ordinary={...receipt('ordinary',350000,'2026-12-20'),type:'income',categoryId:'category-extra-income',createdAt:now,updatedAt:now};
  const items=save(recordOnly,save(salary));
  const movements=withIncomeTransactions([ordinary],items);
  assert.equal(movements.length,2);
  assert.deepEqual(movements[0],ordinary);
  assert.deepEqual(withIncomeTransactions([ordinary],planIncomeOperation(items,accounts,{type:'delete',id:recordOnly.id},today)),movements);
  assert.throws(()=>copyIncomeMonth(recordOnly,'copy',()=> 'r-copy',now));
  assert.equal(copyIncomeMonth(salary,'copy',()=> 'r-copy',now).month,'2027-01');
});

test('receitas complementares: rejeita tipos inválidos, referência ausente, benefícios, descontos e datas inconsistentes', () => {
  for (const complement of [null,{}, {kind:'salary',reference:'x'}, {kind:'__proto__',reference:'x'}, {kind:'bonus',reference:' '}, {kind:'bonus',reference:'x',vacationThirdInCents:0}]) assert.throws(()=>save({...thirteenth,complement}));
  assert.throws(()=>save({...thirteenth,grossInCents:0,deductions:zeros,receipts:[]}));
  assert.throws(()=>save({...thirteenth,deductions:{...zeros,other:1000001}}));
  assert.throws(()=>save({...thirteenth,receipts:[...thirteenth.receipts,{...receipt('beneficio',1000,today),kind:'benefit',accountId:'benefit'}]}));
  assert.throws(()=>save({...thirteenth,receipts:thirteenth.receipts.map(p=>({...p,status:'paid'}))}));
  assert.throws(()=>save({...thirteenth,receipts:thirteenth.receipts.map(p=>({...p,accountId:'benefit'}))}));
});

test('receitas complementares: backups anteriores e novos preservam composição, rejeitam campos extras e referências inválidas', () => {
  const items=save(extra('vacation'),save(thirteenth,save(salary)));
  const snapshot={...base,accounts,incomeRecords:items};
  assert.deepEqual(normalizeAppSnapshot(snapshot).incomeRecords,items);
  assert.deepEqual(validateRecoveryBackup(createRecoveryBackup(snapshot)).snapshot.incomeRecords,items);
  assert.deepEqual(validateRecoveryBackup(createRecoveryBackup({...snapshot,incomeRecords:[salary]})).snapshot.incomeRecords,[salary]);
  assert.equal(clearFinancialTransactions(snapshot).incomeRecords,undefined);
  const bad=clone(snapshot);bad.incomeRecords[1].complement.unknown=1;
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup(bad)));
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...snapshot,accounts:[benefit]})));
});

test('receitas complementares: persistência atômica, revisão obsoleta, proteção de contas e restauração', async () => {
  let persisted, fail=false; const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(value){if(fail&&value.incomeRecords?.some(r=>r.complement))throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced,accountDeleted,accountArchived}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitIncome,captureRecoveryBackup,restoreExternalRecoveryBackup,replaceLocalData}=api;
  store.dispatch(accountsReplaced(accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));store.dispatch(appHydrated());
  let state=store.getState();await commitIncome({type:'save',draft:salary},state.income.items,state.accounts.items);
  state=store.getState();const op={type:'save',draft:thirteenth};
  await assert.rejects(commitIncome(op,state.income.items,state.accounts.items,[...state.transactions.items]), /Os dados mudaram/);
  fail=true;await assert.rejects(commitIncome(op,state.income.items,state.accounts.items));assert.equal(store.getState().income.items,state.income.items);assert.deepEqual(persisted.incomeRecords,[salary]);
  fail=false;await commitIncome(op,state.income.items,state.accounts.items);assert.deepEqual(persisted.incomeRecords,[salary,thirteenth]);assert.deepEqual(persisted.transactions,[]);
  await assert.rejects(commitIncome(op,state.income.items,state.accounts.items));
  state=store.getState();store.dispatch(accountDeleted(bank.id));store.dispatch(accountArchived(bank.id));assert.equal(store.getState().accounts.items,state.accounts.items);
  const backup=captureRecoveryBackup();await replaceLocalData('transactions');assert.equal(persisted.incomeRecords,undefined);
  await restoreExternalRecoveryBackup(backup);assert.deepEqual(persisted.incomeRecords,[salary,thirteenth]);
  await replaceLocalData('factory');assert.equal(store.getState().income.items.length,0);
});
