const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const {buildFinancialRiskAlert} = require('../src/domain/services/financialRiskAlert');
const {buildDailyFinancialProjection} = require('../src/domain/services/dailyFinancialProjection');
const {buildFinancialDashboard} = require('../src/domain/services/financialDashboard');
const {buildConsolidatedMovements} = require('../src/domain/services/financialConsolidation');
const {planInvoicePaymentAccount, pruneInvoicePaymentPlans, validateInvoicePaymentAccounts} = require('../src/domain/services/invoicePaymentPlanning');
const {calculateCardInvoices} = require('../src/domain/services/creditCardPurchases');
const {calculateInvoiceBalances} = require('../src/domain/services/creditCardPayments');
const {validateCreditCards, planCreditCardSave} = require('../src/domain/services/creditCardManagement');
const {normalizeAppSnapshot} = require('../src/infrastructure/seed/normalizeAppSnapshot');
const {createInitialSnapshot} = require('../src/infrastructure/seed/createInitialSnapshot');
const {createRecoveryBackup, clearFinancialTransactions} = require('../src/domain/services/dataMaintenance');
const {validateRecoveryBackup} = require('../src/infrastructure/seed/validateRecoveryBackup');
const {todayIsoDate, addDaysToIso} = require('../src/shared/utils/date');

const today = '2027-01-01', horizon = '2027-01-31', now = today + 'T12:00:00.000Z';
const seed = createInitialSnapshot();
const account = (id,balance=0,limit=0,more={}) => ({...seed.accounts[0],id,name:id,type:'checking',initialBalanceDate:'2026-12-01',initialBalanceInCents:balance,
  ...(limit ? {overdraftLimitInCents:limit} : {}),isActive:true,isDefault:false,...more});
const movement = (id,type,amountInCents,date,accountId='A',more={}) => ({id,description:id,type,amountInCents,date,accountId,status:'pending',categoryId:'category-other',createdAt:now,updatedAt:now,...more});
const card = {id:'card',name:'Cartão A',controlMode:'invoice',limitInCents:100000,closingDay:9,dueDay:20,isActive:true,createdAt:now,updatedAt:now};
const invoice = {id:'invoice',cardId:card.id,description:'Fatura janeiro',categoryId:'category-other',amountInCents:30000,purchaseDate:'2027-01-09',installments:1,
  consolidatedInvoice:{closingDate:'2027-01-09',dueDate:'2027-01-20'},createdAt:now,updatedAt:now};
const data = extra => ({...seed,accounts:[account('A',10000,30000)],transactions:[],creditCards:[card],creditCardPurchases:[],creditCardPayments:[],...extra});
const plan = (d, ref=today) => buildDailyFinancialProjection(d,ref,horizon);
const alert = d => buildFinancialRiskAlert(d,today);
const invoicesFor = (d,ref=today) => calculateInvoiceBalances(calculateCardInvoices(d.creditCards,d.creditCardPurchases),d.creditCardPayments,ref);
const assign = (d,accountId='A',ref=today) => planInvoicePaymentAccount(d.creditCards,d.accounts,invoicesFor(d,ref),card.id,invoice.consolidatedInvoice.dueDate,accountId,ref,now);

test('UX10M21: não mostra alerta com saldo suficiente; alerta de limite usa conta, primeira data e compromissos', () => {
  assert.equal(alert(data({})), null);
  const d = data({transactions:[movement('conta','expense',35000,'2027-01-10')]});
  const before = JSON.stringify(d), a = alert(d);
  assert.equal(a.kind,'credit'); assert.equal(a.date,'2027-01-10'); assert.equal(a.amount,25000);
  assert.equal(a.accountName,'A'); assert.deepEqual(a.commitments.map(c=>c.key),['movement:conta']);
  assert.equal(JSON.stringify(d),before);
});

test('UX10M21: insuficiência tem prioridade sobre uso do limite e considera recebimento posterior', () => {
  const d = data({accounts:[account('A',50000,500000)],transactions:[
    movement('primeira','expense',100000,'2027-01-05'), movement('segunda','expense',470000,'2027-01-10'),
    movement('salário','income',200000,'2027-01-15')]});
  const a = alert(d);
  assert.equal(a.kind,'shortfall'); assert.equal(a.date,'2027-01-10'); assert.equal(a.amount,20000);
  assert.deepEqual(a.commitments.map(x=>x.description),['primeira','segunda']);
  assert.equal(plan(d).finalBalance,-320000);
});

test('UX10M21: risco por conta independente de saldo positivo em outra; horizonte de 30 dias', () => {
  const d = data({accounts:[account('A',10000),account('B',100000)],transactions:[
    movement('A débito','expense',40000,'2027-01-05'),movement('B débito','expense',20000,'2027-01-03','B'),
    movement('fora','expense',950000,'2027-02-01','B')]});
  const a = alert(d);
  assert.equal(a.kind,'shortfall'); assert.equal(a.amount,30000); assert.equal(a.accountName,'A');
  assert.deepEqual(a.commitments.map(c=>c.description),['A débito']);
  assert.equal(alert({...d,transactions:[movement('fora','expense',950000,'2027-02-01')]}),null);
});

test('UX10M21: vincular por vencimento muda a conta da projeção, não o total nem o saldo efetivo', () => {
  const original = data({creditCardPurchases:[invoice]});
  const assigned = {...original,creditCards:assign(original)};
  const before = plan(original), after = plan(assigned);
  assert.equal(before.finalBalance,after.finalBalance);
  assert.equal(before.unassignedOutstanding,30000); assert.equal(after.unassignedOutstanding,0);
  assert.equal(after.initialBankBalance,10000); assert.equal(after.days.at(-1).accountRows[0].closing,-20000);
  assert.equal(after.days.at(-1).knownUsedCredit,20000);
  const consolidated = buildConsolidatedMovements(assigned,today,horizon);
  assert.equal(consolidated.cash.length,0); assert.equal(consolidated.pending.length,1);
  assert.equal(consolidated.pending[0].accountId,'A');
  assert.equal(buildFinancialDashboard(assigned,{start:today,end:horizon},today).projectedBank,after.finalBalance);
  const a = alert(assigned);
  assert.equal(a.kind,'credit'); assert.equal(a.amount,20000); assert.equal(a.commitments[0].accountName,'A');
});

test('UX10M21: fatura sem conta pode exigir limite sem presumir o banco de pagamento', () => {
  const d = data({creditCardPurchases:[invoice]});
  const a = alert(d);
  assert.equal(a.kind,'credit'); assert.equal(a.date,'2027-01-20'); assert.equal(a.amount,20000);
  assert.equal(a.accountId,undefined); assert.equal(a.unassigned,true);
  assert.equal(a.commitments.length,1); assert.equal(a.commitments[0].accountName,undefined);
});

test('UX10M21: pagamento parcial, integral e estorno mantêm residual uma única vez', () => {
  const d = data({accounts:[account('A',100000),account('B',100000)],creditCardPurchases:[invoice]});
  const assigned = {...d,creditCards:assign(d)};
  const ref='2027-01-12', paid = {id:'p',cardId:card.id,dueDate:invoice.consolidatedInvoice.dueDate,accountId:'B',amountInCents:10000,paymentDate:'2027-01-10',createdAt:now};
  const partial = {...assigned,creditCardPayments:[paid]};
  const p = plan(partial,ref);
  assert.equal(p.initialBankBalance,190000); assert.equal(p.finalBalance,170000);
  assert.equal(p.days.at(-1).accountRows.find(a=>a.accountId==='A').closing,80000);
  assert.equal(p.days.at(-1).accountRows.find(a=>a.accountId==='B').closing,90000);
  const full = {...assigned,creditCardPayments:[{...paid,amountInCents:30000}]};
  assert.equal(plan(full,ref).days.at(-1).accountRows[0].closing,100000);
  assert.equal(plan(full,ref).finalBalance,170000);
  assert.equal(plan(assigned,ref).finalBalance,170000);
  assert.equal(plan(assigned,ref).days.at(-1).accountRows[0].closing,70000);
  assert.throws(()=>assign(full,'A',ref),/paga/);
});

test('UX10M21: ausência de conta, conta inativa e abertura futura não atribuem recursos fictícios', () => {
  const d = data({creditCardPurchases:[invoice]});
  const assigned = {...d,creditCards:assign(d)};
  const inactive = {...assigned,accounts:[account('A',10000,30000,{isActive:false})]};
  assert.equal(plan(inactive).unassignedOutstanding,30000);
  assert.equal(plan(inactive).days.at(-1).knownUsedCredit,0);
  assert.equal(alert(inactive).kind,'shortfall'); assert.equal(alert(inactive).unassigned,true);
  assert.throws(()=>assign(inactive,'A'),/conta ativa/);
  assert.throws(()=>assign({...d,accounts:[account('A',0,0,{type:'benefit'})]},'A'),/conta ativa/);
  assert.throws(()=>assign({...d,accounts:[account('A',0,0,{initialBalanceDate:'2027-01-25'})]},'A'),/conta ativa/);
  const cleared={...assigned,creditCards:assign(assigned,null)};
  assert.equal(plan(cleared).unassignedOutstanding,30000);
});

test('UX10M21: plano isolado por vencimento, edição do cadastro preserva previsão e exclusão da fatura remove vínculo', () => {
  const d=data({creditCardPurchases:[invoice]});
  const cards=assign(d);
  assert.deepEqual(cards[0].plannedPayments,[{dueDate:'2027-01-20',accountId:'A'}]);
  assert.equal(planCreditCardSave(cards,{...card,name:'Editado'})[0].plannedPayments[0].accountId,'A');
  assert.equal(pruneInvoicePaymentPlans(cards,calculateCardInvoices(cards,[invoice])),cards);
  assert.equal(pruneInvoicePaymentPlans(cards,[])[0].plannedPayments,undefined);
  assert.throws(()=>validateCreditCards([{...cards[0],plannedPayments:[...cards[0].plannedPayments,...cards[0].plannedPayments]}]));
  assert.throws(()=>validateInvoicePaymentAccounts(cards,[]));
  assert.equal(clearFinancialTransactions({...d,creditCards:cards}).creditCards[0].plannedPayments,undefined);
});

test('UX10M21: backup legado e novo mantêm integridade e não persistem movimento estimado', () => {
  const d = data({creditCardPurchases:[invoice]});
  const legacy=normalizeAppSnapshot(d);
  assert.deepEqual(validateRecoveryBackup(createRecoveryBackup(legacy)).snapshot.creditCards,[card]);
  const assigned=normalizeAppSnapshot({...d,creditCards:assign(d)});
  const backup=validateRecoveryBackup(createRecoveryBackup(assigned));
  assert.deepEqual(backup.snapshot.creditCards,assigned.creditCards);
  assert.equal(backup.snapshot.transactions.length,0);
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...assigned,accounts:[account('B')]})));
});

test('UX10M21: persistência de previsão confirma Redux somente após gravar, rejeita revisão obsoleta e protege conta', async () => {
  let persisted, fail=false;
  const originalLoad=Module._load;
  Module._load=function(request,...args) {
    if(request.endsWith('/persistence/appDataRepository')) return {appDataRepository:{async save(value) {
      if(fail && value.creditCards?.some(c=>c.plannedPayments?.length)) throw new Error('falha simulada');
      persisted=JSON.parse(JSON.stringify(value));
    }}};
    if(request.endsWith('/notifications/notificationService')) return {notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService')) return {securityService:{clearPin:async()=>{}}};
    return originalLoad.call(this,request,...args);
  };
  let api; try{api=require('../src/application/store');}finally{Module._load=originalLoad;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {creditCardsReplaced}=require('../src/features/creditCards/creditCardsSlice');
  const {creditCardPurchasesReplaced}=require('../src/features/creditCards/creditCardPurchasesSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitInvoicePaymentAccount,deleteAccount,commitCreditCardPurchase}=api;
  const actualToday=todayIsoDate(), due=addDaysToIso(actualToday,10), closing=addDaysToIso(actualToday,5);
  const fixture={...invoice,purchaseDate:closing,consolidatedInvoice:{dueDate:due,closingDate:closing}};
  const actualAccount=account('A',10000,0,{initialBalanceDate:addDaysToIso(actualToday,-30)});
  store.dispatch(accountsReplaced([actualAccount])); store.dispatch(categoriesReplaced(seed.categories));
  store.dispatch(settingsReplaced(seed.settings)); store.dispatch(creditCardsReplaced([card]));
  store.dispatch(creditCardPurchasesReplaced([fixture])); store.dispatch(appHydrated());
  const expected=store.getState();
  await assert.rejects(commitInvoicePaymentAccount(card.id,due,'A',{...expected,accounts:{items:[actualAccount]}}));
  fail=true; await assert.rejects(commitInvoicePaymentAccount(card.id,due,'A',expected),/falha simulada/);
  assert.equal(store.getState().creditCards,expected.creditCards);
  fail=false; await commitInvoicePaymentAccount(card.id,due,'A',expected);
  assert.equal(persisted.creditCards[0].plannedPayments[0].accountId,'A');
  assert.deepEqual(store.getState().creditCards.items,persisted.creditCards);
  const state=store.getState();
  await assert.rejects(deleteAccount('A',state.accounts.items,state.transactions.items),/conta prevista/);
  await commitCreditCardPurchase({type:'delete',id:fixture.id},state.creditCardPurchases.items,state.creditCards.items,state.categories.items,state.creditCardPayments.items);
  assert.equal(persisted.creditCards[0].plannedPayments,undefined);
  assert.equal(store.getState().creditCards.items[0].plannedPayments,undefined);
});
