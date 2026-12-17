const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);

const { primaryPaymentAccount, normalizePrimaryAccount, planAccountSave, planAccountDelete, resolvePaymentAccount } = require('../src/domain/services/accountManagement');
const { buildFinancialRiskAlert } = require('../src/domain/services/financialRiskAlert');
const { buildDailyFinancialProjection } = require('../src/domain/services/dailyFinancialProjection');
const { buildConsolidatedMovements } = require('../src/domain/services/financialConsolidation');
const { buildFinancialDashboard } = require('../src/domain/services/financialDashboard');
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { preparePersistedSnapshot } = require('../src/infrastructure/seed/preparePersistedSnapshot');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { encryptPortableBackup, decryptPortableBackup } = require('../src/infrastructure/backup/portableBackup.web');

const seed = createInitialSnapshot(), today = '2026-12-17', due = '2026-12-20', end = '2027-01-16', now = today+'T10:00:00.000Z';
const account = (id, balance=0, limit=0, more={}) => ({...seed.accounts[0], id, name:id, initialBalanceDate:'2026-12-01',
  initialBalanceInCents:balance, isDefault:false, ...(limit ? {overdraftLimitInCents:limit} : {}), ...more});
const tx = (id, accountId, amountInCents, date=due, type='expense', status='pending') => ({
  id, accountId, amountInCents, date, type, status, entryMode:'single', description:id, categoryId:'category-other', createdAt:now, updatedAt:now,
});
const card = {id:'card',name:'Cartão',controlMode:'invoice',limitInCents:300000,closingDay:10,dueDay:20,isActive:true,createdAt:now,updatedAt:now};
const purchase = {id:'purchase',cardId:card.id,description:'Fatura',categoryId:'category-other',amountInCents:115727,purchaseDate:'2026-12-10',installments:1,
  consolidatedInvoice:{dueDate:due,closingDate:'2026-12-10'},createdAt:now,updatedAt:now};
const data = (more={}) => ({...seed,accounts:[account('Itaú'),account('Bradesco',0,200000,{isDefault:true}),account('Inter')],transactions:[],
  creditCards:[],creditCardPurchases:[],creditCardPayments:[],debts:[], ...more});
const risk = d => buildFinancialRiskAlert(d,today);
const plan = d => buildDailyFinancialProjection(d,today,end);
const dashboard = d => buildFinancialDashboard(d,{start:'2026-12-01',end:'2026-12-31'},today);
const row = (p,date,id) => p.days.find(d=>d.date===date).accountRows.find(a=>a.accountId===id);
const gap = tx('Conta a pagar','Itaú',115727);
const clone = x => JSON.parse(JSON.stringify(x));

test('UX10M26: conta principal exclusiva, seleção automática da única elegível, inativação e exclusão',()=>{
  const original = data().accounts;
  const before = clone(original);
  const switched = planAccountSave(original,[],{...original[0],isDefault:true});
  assert.equal(primaryPaymentAccount(switched).id,'Itaú');
  assert.deepEqual(switched.map(a=>a.isDefault),[true,false,false]);
  assert.equal(switched[2],original[2]); assert.deepEqual(original,before);
  const archived = planAccountSave(switched,[],{...switched[0],isActive:false});
  assert.equal(primaryPaymentAccount(archived),undefined);
  assert.equal(primaryPaymentAccount(planAccountDelete(archived,[],'Inter')).id,'Bradesco');
  assert.equal(primaryPaymentAccount(planAccountSave([],[],account('Somente'))).id,'Somente');
  const invalid=account('Vale',100000,0,{type:'benefit',isDefault:true});
  assert.throws(()=>normalizePrimaryAccount([...original,invalid],'Vale'));
  assert.throws(()=>normalizePrimaryAccount([...original,{...invalid,type:'digital',isActive:false}],'Vale'));
  assert.equal(primaryPaymentAccount(normalizePrimaryAccount([invalid])),undefined);
});

test('UX10M26: migração de preferência antiga ambígua é idempotente e altera somente flags',async()=>{
  const old=data({accounts:[account('Itaú',123,500,{isDefault:true}),account('Bradesco',456,2000,{isDefault:true}),
    account('Vale',500,0,{isDefault:true,type:'benefit'}),account('Inter',0,0,{isDefault:true,isActive:false})],
    transactions:[tx('Histórico','Itaú',100,'2026-12-10','expense','paid')]});
  const before=clone(old);
  const migrated=preparePersistedSnapshot(old);
  assert.deepEqual(migrated.accounts,old.accounts.map(a=>({...a,isDefault:false})));
  assert.deepEqual(clone(migrated.transactions),old.transactions);
  assert.deepEqual(preparePersistedSnapshot(migrated),migrated);
  assert.deepEqual(old,before);
  const encrypted=await encryptPortableBackup(createRecoveryBackup(old));
  const restored=await decryptPortableBackup(encrypted.content,encrypted.recoveryKey);
  assert.deepEqual(restored.snapshot.accounts,migrated.accounts);
  assert.deepEqual(clone(restored.snapshot.transactions),old.transactions);
  const selected=planAccountSave(migrated.accounts,[],{...migrated.accounts[1],isDefault:true});
  const newBackup=validateRecoveryBackup(createRecoveryBackup({...migrated,accounts:selected}));
  assert.deepEqual(newBackup.snapshot.accounts,selected);
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...old,accounts:[{...old.accounts[0],isDefault:'true'},...old.accounts.slice(1)]})));
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...old,accounts:[{...old.accounts[0],secret:'unexpected'},...old.accounts.slice(1)]})));
  assert.throws(()=>preparePersistedSnapshot({...old,accounts:[{...old.accounts[0],isDefault:'true'},...old.accounts.slice(1)]}));
});

test('UX10M26: fatura sem vínculo acompanha principal, vínculo explícito prevalece, sem mudar totais ou histórico',()=>{
  const d=data({creditCards:[card],creditCardPurchases:[purchase],transactions:[tx('Histórico','Itaú',10,'2026-12-15','expense','paid')]});
  const original=clone(d), first=buildConsolidatedMovements(d,today,end);
  assert.equal(first.commitments[0].accountId,'Bradesco');
  assert.equal(first.commitments[0].accountSource,'primary');
  const other={...d,accounts:planAccountSave(d.accounts,d.transactions,{...d.accounts[0],isDefault:true})};
  const second=buildConsolidatedMovements(other,today,end);
  assert.equal(second.commitments[0].accountId,'Itaú');
  assert.equal(plan(d).finalBalance,plan(other).finalBalance);
  assert.equal(dashboard(d).projectedBank,dashboard(other).projectedBank);
  assert.equal(dashboard(d).position.bankBalanceInCents,dashboard(other).position.bankBalanceInCents);
  assert.equal(dashboard(d).bank.expenses,dashboard(other).bank.expenses);
  assert.deepEqual(first.cash,second.cash);
  const specific={...other,creditCards:[{...card,plannedPayments:[{dueDate:due,accountId:'Inter'}]}]};
  const item=dashboard(specific).upcomingItems.find(x=>x.kind==='card');
  assert.equal(item.accountName,'Inter'); assert.equal(item.accountSource,'explicit');
  assert.equal(dashboard(d).upcomingItems.find(x=>x.kind==='card').accountName,'Bradesco');
  assert.equal(row(plan(specific),due,'Inter').closing,-purchase.amountInCents);
  assert.deepEqual(d,original);
});

test('UX10M26: conta explícita indisponível não muda silenciosamente para principal; abertura futura e ambiguidade',()=>{
  const d=data({creditCards:[{...card,plannedPayments:[{dueDate:due,accountId:'Inter'}]}],creditCardPurchases:[purchase]});
  const inactive={...d,accounts:d.accounts.map(a=>a.id==='Inter'?{...a,isActive:false}:a)};
  assert.equal(plan(inactive).unassignedOutstanding,115727);
  assert.equal(dashboard(inactive).upcomingItems[0].accountName,undefined);
  const future={...d,creditCards:[card],accounts:d.accounts.map(a=>a.isDefault?{...a,initialBalanceDate:'2026-12-21'}:a)};
  assert.equal(plan(future).unassignedOutstanding,115727);
  const ambiguous={...d,creditCards:[card],accounts:d.accounts.map(a=>({...a,isDefault:true}))};
  assert.equal(plan(ambiguous).unassignedOutstanding,115727);
  assert.equal(resolvePaymentAccount(d.accounts,due,'Inexistente'),undefined);
});

test('UX10M26: parcelas de dívida sem conta usam principal; consignado não entra no caixa',()=>{
  const debt=(id,kind,isPayrollDeducted)=>({id,creditor:'Banco',description:id,kind,isPayrollDeducted,reportedBalanceInCents:30000,
    balanceDate:today,nextDueDate:due,remainingInstallments:1,installmentAmountInCents:30000,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now});
  const d=data({debts:[debt('direta','personal',false),debt('folha','payroll',true)]});
  const items=buildConsolidatedMovements(d,today,end).commitments;
  assert.equal(items.find(c=>c.kind==='debt').accountId,'Bradesco');
  assert.equal(items.find(c=>c.kind==='payroll').accountId,undefined);
  assert.equal(plan(d).finalBalance,-30000);
  assert.equal(dashboard(d).position.bankBalanceInCents,0);
});

test('UX10M26: alerta do Itaú informa limite próprio e Bradesco como cobertura hipotética de crédito',()=>{
  const d=data({transactions:[gap]});
  const before=clone(d), a=risk(d);
  assert.equal(a.kind,'shortfall'); assert.equal(a.accountName,'Itaú'); assert.equal(a.date,due); assert.equal(a.amount,115727);
  assert.equal(a.accountPosition.ownFunds,0); assert.equal(a.accountPosition.availableCredit,0);
  assert.equal(a.accountPositions.find(p=>p.accountName==='Bradesco').availableCredit,200000);
  assert.equal(a.alternative.accountName,'Bradesco'); assert.equal(a.alternative.ownFunds,0);
  assert.equal(a.alternative.availableCredit,200000); assert.equal(a.alternative.creditUseOnDate,115727);
  assert.equal(a.alternative.peakAdditionalCredit,115727);
  assert.equal(row(plan(d),due,'Bradesco').closing,0);
  assert.equal(plan(d).finalBalance,-115727); assert.deepEqual(d,before);
});

test('UX10M26: saldo próprio vem antes do crédito; crédito já utilizado reduz o limite disponível',()=>{
  const own=data({accounts:[account('Itaú'),account('Bradesco',0,200000),account('Inter',160000,0,{isDefault:true})],transactions:[gap]});
  const a=risk(own);
  assert.equal(a.alternative.accountName,'Inter'); assert.equal(a.alternative.peakAdditionalCredit,0);
  const used=data({accounts:[account('Itaú'),account('Bradesco',-50000,200000,{isDefault:true}),account('Inter')],transactions:[gap]});
  assert.equal(risk(used).alternative.availableCredit,150000);
  assert.equal(risk(used).alternative.peakAdditionalCredit,115727);
  const noLoan=data({accounts:[account('Itaú',0,200000,{isDefault:true}),account('Bradesco',100000,200000)],transactions:[gap]});
  assert.equal(risk(noLoan).kind,'credit'); assert.equal(risk(noLoan).alternative,undefined);
  const avoidsCredit={...noLoan,accounts:[noLoan.accounts[0],account('Bradesco',150000)]};
  assert.equal(risk(avoidsCredit).alternative.peakAdditionalCredit,0);
});

test('UX10M26: alternativa reserva compromissos futuros, distingue uso posterior e não soma limites de contas',()=>{
  const blocked=data({transactions:[gap,tx('Outra obrigação','Bradesco',100000,'2026-12-23')]});
  assert.equal(risk(blocked).alternative,undefined);
  const later=data({accounts:[account('Itaú'),account('Bradesco',130000,150000,{isDefault:true})],
    transactions:[gap,tx('Outra obrigação','Bradesco',60000,'2026-12-23')]});
  const a=risk(later);
  assert.equal(a.alternative.creditUseOnDate,0);
  assert.equal(a.alternative.peakAdditionalCredit,45727);
  const pooled=data({accounts:[account('Itaú'),account('Bradesco',0,70000,{isDefault:true}),account('Inter',0,70000)],transactions:[gap]});
  assert.equal(risk(pooled).alternative,undefined);
});

test('UX10M26: não promete cobertura com contas inativas, benefícios, outra falta ou previsão sem conta',()=>{
  const invalid=data({accounts:[account('Itaú'), account('Bradesco',200000,0,{isActive:false}),account('Vale',200000,0,{type:'benefit'})],transactions:[gap]});
  assert.equal(risk(invalid).alternative,undefined); assert.equal(risk(invalid).kind,'shortfall');
  assert.deepEqual(risk(invalid).accountPositions.map(p=>p.accountId),['Itaú']);
  const two=data({accounts:[account('Itaú'),account('Bradesco',0,300000,{isDefault:true}),account('Inter')],transactions:[gap,tx('Outra','Inter',50000)]});
  assert.equal(risk(two).alternative,undefined);
  const unassigned=data({accounts:[account('Itaú'),account('Bradesco',0,300000)],transactions:[gap],creditCards:[card],creditCardPurchases:[purchase]});
  assert.equal(risk(unassigned).alternative,undefined);
  const global=data({accounts:[account('Itaú',0,10000,{isDefault:true}),account('Bradesco',0,20000)],transactions:[gap]});
  assert.equal(risk(global).alternative,undefined);
  const sole=data({accounts:[account('Itaú',0,10000,{isDefault:true})],transactions:[gap]});
  assert.equal(risk(sole).accountName,'Itaú');
  assert.equal(risk(sole).accountPosition.availableCredit,0);
  assert.equal(risk(sole).amount,105727);
});

test('UX10M26: pagamento real em outra conta mantém histórico, baixa residual e projeção principal',()=>{
  const d=data({creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[{id:'paid',cardId:card.id,dueDate:due,
    accountId:'Inter',amountInCents:20000,paymentDate:today,createdAt:now}]});
  const consolidated=buildConsolidatedMovements(d,today,end);
  assert.equal(consolidated.cash.find(t=>t.cardPaymentId==='paid').accountId,'Inter');
  assert.equal(consolidated.commitments[0].accountId,'Bradesco');
  assert.equal(consolidated.commitments[0].amount,95727);
  assert.equal(plan(d).initialBankBalance,-20000);
  assert.equal(plan(d).finalBalance,-115727);
});

test('UX10M26: relatório de acompanhamento reflete a alternativa do alerta sem simular um lançamento',()=>{
  const d=data({transactions:[gap]});
  const report=buildFinancialStatement(d,{start:'2026-12-01',end:'2026-12-31',asOf:today,financialMonthStartDay:1,projectionCycles:3,
    followup:{days:30,generatedAt:now,appVersion:'1.1.6'}});
  const get=(table,label)=>report.tables.find(t=>t.id===table).rows.find(r=>r[0]===label)[1];
  const a=risk(d);
  assert.equal(get('followup-overview','Alerta do horizonte'),'Atenção aos próximos pagamentos');
  assert.equal(get('followup-risk-amounts','Valor do alerta'),a.amount);
  assert.equal(get('followup-risk-amounts','Possível uso adicional do limite da alternativa no horizonte'),a.alternative.peakAdditionalCredit);
  assert.equal(get('followup-risk-amounts','Saldo previsto em 16/01/2027'),plan(d).finalBalance);
});

test('UX10M26: persistência da seleção é atômica; falha preserva estado e concorrência obsoleta é bloqueada', async()=>{
  let persisted, fail=false;
  const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository'))return {appDataRepository:{async save(value){
      if(fail && value.accounts.find(a=>a.isDefault)?.id==='Itaú') throw Error('falha simulada');
      persisted=clone(value);
    }}};
    if(request.endsWith('/notifications/notificationService'))return {notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return {securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitAccount}=api;
  store.dispatch(accountsReplaced(data().accounts));store.dispatch(categoriesReplaced(seed.categories));
  store.dispatch(settingsReplaced(seed.settings));store.dispatch(appHydrated());
  const state=store.getState(), draft={...state.accounts.items[0],isDefault:true};
  fail=true; await assert.rejects(commitAccount(draft,state.accounts.items,state.transactions.items),/falha simulada/);
  assert.equal(store.getState().accounts,state.accounts);
  fail=false; await commitAccount(draft,state.accounts.items,state.transactions.items);
  assert.deepEqual(persisted.accounts.map(a=>a.isDefault),[true,false,false]);
  assert.deepEqual(store.getState().accounts.items,persisted.accounts);
  await assert.rejects(commitAccount(draft,state.accounts.items,state.transactions.items));
});
