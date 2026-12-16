const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, filename);
const {cardControlMode, invoiceDatesForMonth, planCreditCardSave} = require('../src/domain/services/creditCardManagement');
const {createConsolidatedInvoice, calculateCardInvoices, planCreditCardPurchase, validateCreditCardPurchases, eligibleCardInstallments} = require('../src/domain/services/creditCardPurchases');
const {calculateInvoiceBalances, calculatePaidCardLimit, ensurePaidInvoicesUnchanged, planCardPayment, withCardPaymentTransactions} = require('../src/domain/services/creditCardPayments');
const {createInitialSnapshot} = require('../src/infrastructure/seed/createInitialSnapshot');
const {normalizeAppSnapshot} = require('../src/infrastructure/seed/normalizeAppSnapshot');
const {validateRecoveryBackup} = require('../src/infrastructure/seed/validateRecoveryBackup');
const {createRecoveryBackup} = require('../src/domain/services/dataMaintenance');
const {encryptPortableBackup,decryptPortableBackup} = require('../src/infrastructure/backup/portableBackup.web');
const {buildFinancialDashboard} = require('../src/domain/services/financialDashboard');
const {buildFinancialPlan, BASE_PLANNING_SCENARIO} = require('../src/domain/services/financialPlanning');
const {buildFinancialAnalytics} = require('../src/domain/services/financialAnalytics');
const {buildFinancialStatement} = require('../src/domain/services/financialStatement');
const {categoryShortcuts} = require('../src/domain/services/categoryPreferences');
const {buildHousingCapacityBasis} = require('../src/domain/services/housingCapacity');
const clone = v => JSON.parse(JSON.stringify(v));
const now = '2026-12-14T12:00:00.000Z', today = '2026-12-14';
const seed = createInitialSnapshot();
const bank = {...seed.accounts[0], id:'bank', type:'checking', isActive:true, initialBalanceDate:'2026-01-01', initialBalanceInCents:500000};
const base = {...seed, accounts:[bank], transactions:[]};
const legacy = {id:'card',name:'Principal',limitInCents:1100000,closingDay:9,dueDay:20,isActive:true,createdAt:now,updatedAt:now};
const simple = {...legacy,controlMode:'invoice'};
const detailed = {...legacy,controlMode:'purchase'};
const other = {...simple,id:'other'};
const purchase = {id:'old',cardId:'card',categoryId:'category-food',description:'Compra anterior',amountInCents:243379,purchaseDate:'2026-12-01',installments:1,createdAt:now,updatedAt:now};
const create = (month='2026-12',amount=243379,card=simple,id='manual',existing) => createConsolidatedInvoice(card,month,amount,id,now,today,existing);
const save = (items,draft,cards=[simple]) => planCreditCardPurchase(items,cards,base.categories,{type:'save',draft},today);
const invoice = create();
const payment = {id:'payment',cardId:'card',dueDate:'2026-12-20',accountId:'bank',amountInCents:100000,paymentDate:'2026-12-14',createdAt:now};

test('UX10M2: cartões legados, modalidades e consulta de limite manual preservam identidade e validam os dados',()=>{
  assert.equal(cardControlMode(legacy),'purchase');
  assert.deepEqual(planCreditCardSave([],legacy),[legacy]);
  const reportedUsage = {amountInCents:300000,date:today};
  const saved=planCreditCardSave([legacy],{...simple,reportedUsage});
  assert.equal(cardControlMode(saved[0]),'invoice');
  assert.deepEqual(saved[0].reportedUsage,reportedUsage);
  for(const fields of [{controlMode:'other'},{reportedUsage:null},{reportedUsage:{amountInCents:-1,date:today}},{reportedUsage:{amountInCents:0.5,date:today}},{reportedUsage:{amountInCents:0,date:'2026-02-30'}}]) assert.throws(()=>planCreditCardSave([],{...simple,...fields}));
  assert.equal(planCreditCardSave(saved,detailed)[0].reportedUsage,undefined);
  assert.equal(planCreditCardSave(saved,detailed)[0].createdAt,legacy.createdAt);
});

test('UX10M2: competência por vencimento, meses curtos, virada do ano e edição preservam datas e identidade',()=>{
  assert.deepEqual(invoiceDatesForMonth({closingDay:30,dueDay:31},'2028-02'),{closingDate:'2028-02-29',dueDate:'2028-02-29'});
  assert.deepEqual(invoiceDatesForMonth({closingDay:31,dueDay:5},'2027-01'),{closingDate:'2026-12-31',dueDate:'2027-01-05'});
  assert.deepEqual(invoiceDatesForMonth({closingDay:31,dueDay:5},'2028-03'),{closingDate:'2028-02-29',dueDate:'2028-03-05'});
  assert.throws(()=>invoiceDatesForMonth(simple,'2026-13'));
  assert.throws(()=>create('2026-12',0));
  const initial=save([],invoice);
  const updatedCard={...simple,closingDay:10,dueDay:21};
  const edited=save(initial,create('2026-12',250000,updatedCard,'new',initial[0]),[updatedCard]);
  assert.equal(edited[0].id,invoice.id);assert.equal(edited[0].createdAt,invoice.createdAt);
  assert.equal(edited[0].purchaseDate,invoice.purchaseDate);
  assert.equal(calculateCardInvoices([updatedCard],edited)[0].dueDate,'2026-12-20');
  assert.equal(calculateCardInvoices([updatedCard],edited)[0].closingDate,'2026-12-09');
  assert.equal(calculateCardInvoices([updatedCard],edited)[0].totalInCents,250000);
  assert.throws(()=>create('2027-01',1,updatedCard,'x',initial[0]));
  const future=create('2027-02',123,updatedCard,'future');
  assert.equal(future.purchaseDate,today);assert.equal(future.consolidatedInvoice.dueDate,'2027-02-21');
});

test('UX10M2: impede total duplicado, compras e parcelas no mesmo mês, inclusive após troca de modalidade',()=>{
  const initial=save([],invoice);
  assert.throws(()=>save(initial,create('2026-12',100,simple,'dup')),/Já existe/);
  assert.throws(()=>save([],purchase),/modalidade/);
  assert.throws(()=>save([],invoice,[detailed]),/modalidade/);
  assert.throws(()=>save(initial,purchase,[detailed]),/já possui compras/);
  assert.throws(()=>save([purchase],invoice),/já possui compras/);
  const future={...purchase,id:'future',purchaseDate:'2026-12-10',installments:3};
  assert.throws(()=>save([future],create('2027-02')),/compras ou parcelas/);
  const moved={...purchase,id:'parcelas',purchaseDate:'2026-10-01',installments:3,anticipations:[{id:'a',date:'2026-10-02',installments:[3],discountInCents:0}]};
  assert.throws(()=>save([moved],invoice),/compras ou parcelas/);
  const allowed=save(initial,{...purchase,purchaseDate:'2026-12-10'},[detailed]);
  assert.deepEqual(calculateCardInvoices([detailed],allowed).map(i=>i.dueDate),['2026-12-20','2027-01-20']);
  const two=save(initial,create('2026-12',100,other,'other-manual'),[simple,other]);
  assert.equal(calculateCardInvoices([simple,other],two).length,2);
  assert.throws(()=>save(initial,{...invoice,consolidatedInvoice:{dueDate:'2027-01-20',closingDate:'2027-01-09'}}));
});

test('UX10M2: conversão explícita de item único mantém fatura, pagamento e identidade; bloqueia múltiplos itens',()=>{
  const before=calculateCardInvoices([simple],[purchase]);
  const after=planCreditCardPurchase([purchase],[simple],base.categories,{type:'consolidate',id:purchase.id},today);
  assert.equal(after[0].id,purchase.id);assert.equal(after[0].description,purchase.description);assert.equal(after[0].categoryId,purchase.categoryId);
  assert.deepEqual(after[0].consolidatedInvoice,{closingDate:'2026-12-09',dueDate:'2026-12-20'});
  assert.deepEqual(calculateCardInvoices([simple],after),before);
  assert.doesNotThrow(()=>ensurePaidInvoicesUnchanged(before,calculateCardInvoices([simple],after),[payment]));
  assert.throws(()=>planCreditCardPurchase([purchase,{...purchase,id:'second'}],[simple],base.categories,{type:'consolidate',id:purchase.id}));
  assert.throws(()=>planCreditCardPurchase([{...purchase,installments:2}],[simple],base.categories,{type:'consolidate',id:purchase.id}));
  assert.throws(()=>planCreditCardPurchase([purchase],[detailed],base.categories,{type:'consolidate',id:purchase.id}));
  assert.deepEqual(eligibleCardInstallments(simple,after[0],today),[]);
  assert.throws(()=>planCreditCardPurchase(after,[simple],base.categories,{type:'anticipate',id:purchase.id,anticipation:{id:'a',date:today,installments:[1],discountInCents:0}}));
});

test('UX10M2: total informado integra compromissos, limite e pagamento único, sem falsa compra ou categoria',()=>{
  const records=save([],invoice);
  const invoices=calculateCardInvoices([simple],records);
  const pending={...base,creditCards:[simple],creditCardPurchases:records};
  const period={start:'2026-12-01',end:'2026-12-31'};
  let dashboard=buildFinancialDashboard(pending,period,today);
  assert.equal(dashboard.position.bankBalanceInCents,500000);assert.equal(dashboard.commitments.card,243379);assert.equal(dashboard.bank.expenses,243379);assert.equal(dashboard.projectedBank,256621);
  assert.equal(calculatePaidCardLimit(simple,records,[],today).availableInCents,856621);
  assert.equal(calculatePaidCardLimit({...simple,reportedUsage:{amountInCents:800000,date:today}},records,[],today).availableInCents,856621);
  const payments=planCardPayment([],base.accounts,invoices,{type:'pay',payment},today);
  const partial={...pending,creditCardPayments:payments};
  dashboard=buildFinancialDashboard(partial,period,today);
  assert.equal(dashboard.position.bankBalanceInCents,400000);assert.equal(dashboard.commitments.card,143379);assert.equal(dashboard.bank.expenses,243379);assert.equal(dashboard.bank.paidExpenses,100000);assert.equal(dashboard.bank.pendingExpenses,143379);assert.equal(dashboard.projectedBank,256621);
  assert.equal(calculatePaidCardLimit(simple,records,payments,today).usedInCents,143379);
  const plan=buildFinancialPlan(partial,today,1,2,{...BASE_PLANNING_SCENARIO,includeCardCommitments:true});
  assert.equal(plan.rows[0].scenarioExpenses,243379);assert.equal(plan.rows[0].card,143379);
  const analytics=buildFinancialAnalytics(partial,{endCycleStart:'2026-12-01',cycles:1,asOf:today,scope:'bank'});
  assert.equal(analytics.cardPurchasesTotal,0);assert.equal(analytics.consolidatedInvoicesTotal,243379);assert.deepEqual(analytics.cardPurchaseCategories,[]);
  assert.equal(analytics.cardOutstanding,143379);
  assert.deepEqual(categoryShortcuts(base.categories,[],records,5,today).used,[]);
  const statement=buildFinancialStatement(partial,{...period,asOf:today,financialMonthStartDay:1,projectionCycles:2});
  const table=id=>statement.tables.find(t=>t.id===id).rows;
  assert.equal(table('purchases').length,0);assert.equal(table('invoice-items').length,0);assert.equal(table('invoices')[0][4],243379);
  assert.match(table('invoices')[0][3],/Total informado/);
  assert.equal(table('card-payments')[0][4],100000);
  const capacity=buildHousingCapacityBasis(partial,today,1,null);
  assert.equal(capacity.cardOutstanding,143379);
  const paid=planCardPayment(payments,base.accounts,invoices,{type:'pay',payment:{...payment,id:'last',amountInCents:143379}},today);
  assert.equal(calculateInvoiceBalances(invoices,paid,today)[0].status,'paid');
  assert.equal(withCardPaymentTransactions([],paid,[simple]).reduce((s,p)=>s+p.amountInCents,0),243379);
  assert.throws(()=>planCardPayment(paid,base.accounts,invoices,{type:'pay',payment:{...payment,id:'extra',amountInCents:1}},today));
  assert.throws(()=>ensurePaidInvoicesUnchanged(invoices,calculateCardInvoices([simple],save(records,create('2026-12',200000,simple,'unused',records[0]))),payments));
});

test('UX10M2: backup conserva campos opcionais, faturas e pagamentos; rejeita colisão e dados inválidos',async()=>{
  const records=save([],invoice);
  const snapshot={...base,creditCards:[{...simple,reportedUsage:{date:today,amountInCents:300000}}],creditCardPurchases:records,creditCardPayments:[payment]};
  assert.deepEqual(normalizeAppSnapshot(snapshot),snapshot);
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(snapshot))).snapshot,snapshot);
  const encrypted=await encryptPortableBackup(createRecoveryBackup(snapshot));
  const recovered=await decryptPortableBackup(encrypted.content,encrypted.recoveryKey);
  assert.deepEqual(clone(recovered.snapshot),clone(snapshot));
  const old={...base,creditCards:[legacy],creditCardPurchases:[purchase],creditCardPayments:[payment]};
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(old))).snapshot,old);
  for(const malformed of [{...records[0],installments:2},{...records[0],consolidatedInvoice:{closingDate:'2026-12-21',dueDate:'2026-12-20'}},{...records[0],consolidatedInvoice:{closingDate:'2026-12-09',dueDate:'2026-12-20',extra:1}},{...records[0],consolidatedInvoice:null}]) assert.throws(()=>validateRecoveryBackup(clone(createRecoveryBackup({...snapshot,creditCardPurchases:[malformed]}))));
  assert.throws(()=>validateCreditCardPurchases([...records,purchase],[simple],base.categories));
  assert.throws(()=>validateRecoveryBackup(clone(createRecoveryBackup({...snapshot,creditCards:[{...simple,reportedUsage:{amountInCents:1,date:today,extra:true}}]}))));
});

test('UX10M2: gravação atômica, revisões obsoletas, ciclo histórico, proteção de pagamento e exclusão sem vínculos',async()=>{
  let persisted,fail=false;
  const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository')) return {appDataRepository:{async save(value){if(fail && value.creditCardPurchases?.length) throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService')) return {notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService')) return {securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {creditCardsReplaced}=require('../src/features/creditCards/creditCardsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitCreditCard,commitCreditCardPurchase,commitCardPayment,deleteCreditCard}=api;
  store.dispatch(accountsReplaced(base.accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));store.dispatch(creditCardsReplaced([simple,other]));store.dispatch(appHydrated());
  let s=store.getState();const op={type:'save',draft:invoice};
  const commit=(operation,state=s)=>commitCreditCardPurchase(operation,state.creditCardPurchases.items,state.creditCards.items,state.categories.items,state.creditCardPayments.items);
  fail=true;await assert.rejects(commit(op));assert.equal(store.getState().creditCardPurchases.items.length,0);
  fail=false;await commit(op);assert.equal(persisted.creditCardPurchases[0].id,invoice.id);
  await assert.rejects(commit(op));
  s=store.getState();await assert.rejects(deleteCreditCard(simple.id,s.creditCards.items));
  await assert.rejects(deleteCreditCard(other.id,[...s.creditCards.items]));
  await deleteCreditCard(other.id,s.creditCards.items);s=store.getState();assert.equal(s.creditCards.items.length,1);
  await commitCreditCard({...simple,closingDay:10,dueDay:21,controlMode:'purchase'},s.creditCards.items);
  s=store.getState();assert.equal(calculateCardInvoices(s.creditCards.items,s.creditCardPurchases.items)[0].dueDate,'2026-12-20');
  await commitCardPayment({type:'pay',payment},s);s=store.getState();
  await assert.rejects(commit({type:'delete',id:invoice.id}));
  await assert.rejects(commit({type:'save',draft:create('2026-12',200000,s.creditCards.items[0],'unused',s.creditCardPurchases.items[0])}));
  assert.equal(persisted.creditCardPurchases[0].amountInCents,243379);assert.equal(persisted.creditCardPayments[0].amountInCents,100000);
  await assert.rejects(deleteCreditCard(simple.id,s.creditCards.items));
});


test('UX10M9: resumo de cartão por fatura ignora consulta manual e recalcula centavos após pagamento e correção', () => {
  const {cardLimitDetails} = require('../src/presentation/models/accountCardPresentation');
  const card = {...simple, limitInCents:444900, reportedUsage:{amountInCents:1,date:today}};
  const registered = save([],create('2026-12',235555,card),[card]);
  const before = cardLimitDetails(card,registered,[],today);
  assert.equal(before.total,444900); assert.equal(before.used,235555); assert.equal(before.available,209345);
  assert.equal(before.percent,235555/444900*100);
  const paid = planCardPayment([], [bank], calculateCardInvoices([card],registered), {type:'pay',payment},today);
  assert.equal(cardLimitDetails(card,registered,paid,today).used,135555);
  assert.equal(cardLimitDetails(card,registered,paid,today).available,309345);
  const reversed = planCardPayment(paid, [bank], calculateCardInvoices([card],registered), {type:'reverse',id:payment.id},today);
  assert.deepEqual(cardLimitDetails(card,registered,reversed,today),before);
  assert.deepEqual(planCreditCardSave([card],{...card,name:'Editado'})[0].reportedUsage,card.reportedUsage);
});

test('UX10M9: resumo de compras parceladas inclui compromissos futuros, isola cartão e mantém limites especiais', () => {
  const {cardLimitDetails} = require('../src/presentation/models/accountCardPresentation');
  const card = {...detailed,limitInCents:100000};
  const items = [{...purchase,amountInCents:120000,installments:3},{...purchase,id:'other-purchase',cardId:other.id}];
  const before = cardLimitDetails(card,items,[],today);
  assert.deepEqual(before,{total:100000,used:120000,available:0,percent:100,exceeded:20000});
  const paid = planCardPayment([], [bank], calculateCardInvoices([card,other],items), {type:'pay',payment:{...payment,amountInCents:40000}},today);
  assert.deepEqual(cardLimitDetails(card,items,paid,today),{total:100000,used:80000,available:20000,percent:80,exceeded:0});
  assert.equal(cardLimitDetails({...card,isActive:false},items,paid,today).available,0);
  assert.deepEqual(cardLimitDetails({...card,limitInCents:0},[],[],today),{total:0,used:0,available:0,percent:null,exceeded:0});
});

test('UX10M12: soma limites disponíveis individuais de cartões ativos, sem compensar excesso ou consulta manual', () => {
  const {summarizeCardAvailability} = require('../src/presentation/models/accountCardPresentation');
  const a = {...simple,limitInCents:444900,reportedUsage:{amountInCents:1,date:today}};
  const b = {...other,limitInCents:300000};
  const c = {...other,id:'inactive',limitInCents:200000,isActive:false};
  const items = [create('2026-12',235555,a,'a-invoice'),create('2026-12',78910,b,'b-invoice')];
  const cards = [a,b,c];
  assert.equal(summarizeCardAvailability(cards,items,[],today),430435);
  const paid = planCardPayment([], [bank], calculateCardInvoices(cards,items), {type:'pay',payment},today);
  assert.equal(summarizeCardAvailability(cards,items,paid,today),530435);
  assert.equal(summarizeCardAvailability([{...a,isActive:false},b,c],items,paid,today),221090);
  assert.equal(summarizeCardAvailability([{...a,limitInCents:1000},b,c],items,[],today),221090);
  assert.equal(summarizeCardAvailability([],[],[],today),0);
});

test('UX10M12: desativar cartão preserva vencimentos e planejamento, permite pagamento e reativação sem perder histórico', () => {
  const {summarizeCardAvailability} = require('../src/presentation/models/accountCardPresentation');
  const cards = planCreditCardSave([simple],{...simple,isActive:false});
  const data = {...base,creditCards:cards,creditCardPurchases:[invoice],creditCardPayments:[]};
  const period = {start:'2026-12-01',end:'2026-12-31'};
  assert.equal(summarizeCardAvailability(cards,[invoice],[],today),0);
  const d=buildFinancialDashboard(data,period,today);
  assert.equal(d.upcoming.card,invoice.amountInCents);
  assert.equal(d.cardAvailable,0);
  const p=buildFinancialPlan(data,today,1,3,BASE_PLANNING_SCENARIO);
  assert.equal(p.rows[0].card,invoice.amountInCents);
  const paid=planCardPayment([], [bank], calculateCardInvoices(cards,[invoice]), {type:'pay',payment},today);
  assert.equal(buildFinancialDashboard({...data,creditCardPayments:paid},period,today).upcoming.card,invoice.amountInCents-payment.amountInCents);
  const restored=planCreditCardSave(cards,{...cards[0],isActive:true});
  assert.equal(summarizeCardAvailability(restored,[invoice],paid,today),simple.limitInCents-invoice.amountInCents+payment.amountInCents);
  assert.equal(cards[0].id,restored[0].id);
});
