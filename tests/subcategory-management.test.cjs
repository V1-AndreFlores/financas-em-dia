const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {normalizeAppSnapshot}=require('../src/infrastructure/seed/normalizeAppSnapshot');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {createRecoveryBackup}=require('../src/domain/services/dataMaintenance');
const {upgradeSubcategoryCatalog,addMissingSubcategories}=require('../src/domain/services/subcategoryCatalog');
const {planCategoryOperation,planSubcategoryReclassification,categoryUsage}=require('../src/domain/services/categoryManagement');
const {categoryPath,categoryMatches,hierarchicalChoices,validateCategoryHierarchy}=require('../src/domain/services/categoryHierarchy');
const {buildFinancialAnalytics}=require('../src/domain/services/financialAnalytics');
const {buildBudgetProgress}=require('../src/domain/services/budgetManagement');
const {buildFinancialStatement}=require('../src/domain/services/financialStatement');
const {calculateCardInvoices}=require('../src/domain/services/creditCardPurchases');
const {createSingleTransaction,createOpenEndedRecurringTransactions}=require('../src/shared/utils/transactionSeries');
const now='2026-12-14T00:00:00.000Z', today='2026-12-14';
const clone=x=>JSON.parse(JSON.stringify(x));
const base=()=>upgradeSubcategoryCatalog(createInitialSnapshot());
const pharmacy='subcategory-health-pharmacy', health='category-health', bank='category-banking';
const draft=(id,name,parentId,type='expense')=>({id,name,parentId,type,isDefault:false,isActive:true,createdAt:now});
const t=(id,categoryId,amountInCents=1000,status='paid')=>({id,categoryId,amountInCents,status,type:'expense',description:id,date:'2026-12-10',accountId:'account-main',entryMode:'single',createdAt:now,updatedAt:now});
const b=(id,categoryId)=>({id,categoryId,cycleStart:'2026-12-01',limitInCents:10000});
const card={id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
const purchase={id:'purchase',cardId:'card',categoryId:pharmacy,description:'Compra',amountInCents:5000,purchaseDate:'2026-12-10',installments:2,createdAt:now,updatedAt:now};
const filter={endCycleStart:'2026-12-01',cycles:1,asOf:today,scope:'bank'};

test('UX10K2 catálogo: 29 grupos e 177 subcategorias, exemplos essenciais, migração idempotente e preservação de exclusões',()=>{
 const s=createInitialSnapshot();s.transactions=[t('legacy',health)];s.categories=s.categories.filter(c=>c.id!=='category-pets').map(c=>c.id===health?{...c,name:'Saúde da família',isActive:false}:c);
 const before=clone(s), next=upgradeSubcategoryCatalog(s);
 assert.deepEqual(clone(s),before);assert.deepEqual(next.transactions,s.transactions);
 assert.equal(base().categories.filter(c=>!c.parentId).length,29);assert.equal(base().categories.filter(c=>c.parentId).length,177);
 assert.equal(next.categories.find(c=>c.id===pharmacy).isActive,false);assert.equal(categoryPath(next.categories,pharmacy),'Saúde da família › Farmácia');
 assert.ok(!next.categories.some(c=>c.parentId==='category-pets'));
 for(const id of ['subcategory-banking-packages','subcategory-banking-overdraft-interest','subcategory-banking-iof','subcategory-salary-monthly'])assert.ok(next.categories.some(c=>c.id===id));
 const deleted={...next,categories:next.categories.filter(c=>c.id!==pharmacy)};
 assert.strictEqual(upgradeSubcategoryCatalog(deleted),deleted);assert.ok(addMissingSubcategories(deleted.categories).some(c=>c.id===pharmacy));
 assert.strictEqual(addMissingSubcategories(next.categories),next.categories);
});

test('UX10K2 migração: grupo equivalente personalizado, nomes por grupo e ausência de duplicação de filhos',()=>{
 const s=createInitialSnapshot();s.categories=s.categories.filter(c=>c.id!==bank);s.categories.push({...draft('my-bank',' despesas bancárias e financeiras ',undefined),isActive:true},draft('my-iof','ÍOF','my-bank'));
 const next=upgradeSubcategoryCatalog(s);
 assert.equal(next.categories.find(c=>c.id==='subcategory-banking-packages').parentId,'my-bank');
 assert.equal(next.categories.filter(c=>c.parentId==='my-bank'&&c.name.toLowerCase().includes('of')).length,1);
 assert.ok(!next.categories.some(c=>c.id==='subcategory-banking-iof'));
});

test('UX10K2 hierarquia: CRUD, nomes equivalentes por pai, rejeita terceiro nível, mudança vinculada e exclusão do pai',()=>{
 const s=base();const op=operation=>s.categories=planCategoryOperation(s,operation);
 op({kind:'save',draft:draft('custom','Medicamentos especiais',health)});
 assert.throws(()=>op({kind:'save',draft:draft('dup',' farmácia ',health)}));
 assert.throws(()=>op({kind:'save',draft:draft('nested','Inválida',pharmacy)}));
 assert.throws(()=>op({kind:'save',draft:draft('bad-type','Inválida',health,'income')}));
 assert.throws(()=>op({kind:'delete',id:health}));
 const current=s.categories.find(c=>c.id==='custom');op({kind:'save',draft:{...current,parentId:bank,name:'Especial'}});
 assert.equal(categoryPath(s.categories,'custom'),'Despesas bancárias e financeiras › Especial');
 s.transactions=[t('linked','custom')];assert.throws(()=>op({kind:'save',draft:{...current,parentId:health}}));assert.throws(()=>op({kind:'delete',id:'custom'}));
 op({kind:'toggle',id:bank,active:false});assert.equal(s.categories.find(c=>c.id==='custom').isActive,false);
 assert.throws(()=>op({kind:'toggle',id:'custom',active:true}));op({kind:'toggle',id:bank,active:true});assert.equal(s.categories.find(c=>c.id==='custom').isActive,false);
 op({kind:'toggle',id:'custom',active:true});assert.equal(s.categories.find(c=>c.id==='custom').isActive,true);
});

test('UX10K2 backup: preserva hierarquia e revisão, rejeita órfãos, ciclo, tipo incompatível e filho ativo sob pai inativo',()=>{
 const s=base();s.transactions=[t('test',pharmacy)];const backup=createRecoveryBackup(s);
 assert.deepEqual(clone(validateRecoveryBackup(clone(backup))),clone(backup));assert.deepEqual(clone(normalizeAppSnapshot(s)),clone(s));
 const legacy=createRecoveryBackup(createInitialSnapshot());assert.deepEqual(validateRecoveryBackup(clone(legacy)),legacy);
 for(const mutate of [x=>x.parentId='missing',x=>x.parentId=pharmacy,x=>x.parentId='subcategory-health-dentist',x=>x.type='income']){
  const broken=clone(backup);mutate(broken.snapshot.categories.find(c=>c.id===pharmacy));assert.throws(()=>validateRecoveryBackup(broken));
 }
 const inactive=clone(backup);inactive.snapshot.categories.find(c=>c.id===health).isActive=false;assert.throws(()=>validateRecoveryBackup(inactive));
});

test('UX10K2 seleção: pai inclui filhos, filho não inclui irmãos, caminho preservado quando pai não pode ser selecionado',()=>{
 const s=base();assert.equal(categoryMatches(s.categories,pharmacy,health),true);assert.equal(categoryMatches(s.categories,health,pharmacy),false);
 assert.equal(categoryMatches(s.categories,'subcategory-health-dentist',pharmacy),false);
 assert.equal(hierarchicalChoices(s.categories,s.categories.filter(c=>c.id===pharmacy))[0].name,'Saúde › Farmácia');
 validateCategoryHierarchy(s.categories);
});

test('UX10K2 relatórios e orçamentos: total do pai sem duplicação, filtro por filho, limite independente e extrato com caminho',()=>{
 const s=base();s.transactions=[t('parent',health,1000),t('child',pharmacy,2000),t('child2','subcategory-health-dentist',3000),t('future',pharmacy,4000,'pending')];
 s.creditCards=[card];s.creditCardPurchases=[purchase];s.budgets=[b('parent',health),b('child',pharmacy)];
 const all=buildFinancialAnalytics(s,filter);assert.equal(all.total.paidExpenses,6000);assert.equal(all.paidCategories.length,1);assert.equal(all.paidCategories[0].amount,6000);assert.equal(all.cardPurchaseCategories[0].id,health);assert.equal(all.cardPurchasesTotal,5000);
 const parent=buildFinancialAnalytics(s,{...filter,categoryId:health});assert.equal(parent.total.expenses,10000);assert.equal(parent.paidCategories.length,3);
 const child=buildFinancialAnalytics(s,{...filter,categoryId:pharmacy});assert.equal(child.total.paidExpenses,2000);assert.equal(child.total.pendingExpenses,4000);
 const progress=buildBudgetProgress(s,s.budgets,today);assert.equal(progress.find(x=>x.id==='parent').projected,10000);assert.equal(progress.find(x=>x.id==='child').projected,6000);
 const stmt=buildFinancialStatement(s,{start:'2026-12-01',end:today,asOf:today,financialMonthStartDay:1,projectionCycles:3});assert.ok(JSON.stringify(stmt).includes('Saúde › Farmácia'));assert.ok(!JSON.stringify(stmt).includes(pharmacy));
});

test('UX10K2 reclassificação: ocorrências, modelo futuro, compras e orçamentos; valores e faturas preservados, conflito bloqueado',()=>{
 const s=base();s.transactions=[t('direct',pharmacy),...createOpenEndedRecurringTransactions({type:'expense',description:'Futuro',amountInCents:500,date:today,accountId:'account-main',categoryId:pharmacy,status:'pending'},'monthly').map(x=>({...x,recurring:{...x.recurring,template:{anchorOccurrence:1,date:today,type:'expense',description:'Futuro',amountInCents:500,categoryId:pharmacy,accountId:'account-main'}}}))];
 s.creditCards=[card];s.creditCardPurchases=[purchase];s.budgets=[b('child',pharmacy)];
 const before=clone(s);const next=planSubcategoryReclassification(s,pharmacy,health);
 assert.deepEqual(clone(s),before);assert.equal(categoryUsage(next,pharmacy).linked,false);assert.equal(next.transactions[1].recurring.template.categoryId,health);assert.equal(next.budgets[0].categoryId,health);assert.equal(next.creditCardPurchases[0].categoryId,health);
 assert.deepEqual(next.transactions.map(x=>[x.id,x.amountInCents,x.date,x.status]),s.transactions.map(x=>[x.id,x.amountInCents,x.date,x.status]));
 assert.deepEqual(calculateCardInvoices(s.creditCards,s.creditCardPurchases).map(x=>[x.cardId,x.dueDate,x.totalInCents]),calculateCardInvoices(next.creditCards,next.creditCardPurchases).map(x=>[x.cardId,x.dueDate,x.totalInCents]));
 assert.throws(()=>planSubcategoryReclassification({...s,budgets:[...s.budgets,b('conflict',health)]},pharmacy,health));
 assert.throws(()=>planSubcategoryReclassification(s,pharmacy,'category-salary'));
 assert.ok(!planCategoryOperation(next,{kind:'delete',id:pharmacy}).some(c=>c.id===pharmacy));
});

test('UX10K2 persistência: reclassificação atômica, falha de gravação e revisão obsoleta',async()=>{
 let persisted,fail=false;const load=Module._load;
 Module._load=function(request,...args){if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(value){if(fail&&value.transactions[0]?.categoryId===health)throw Error('storage failure');persisted=clone(value);}}};if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};return load.call(this,request,...args);};
 let api;try{api=require('../src/application/store');}finally{Module._load=load;}
 const {accountsReplaced}=require('../src/features/accounts/accountsSlice');const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');const {transactionsReplaced}=require('../src/features/transactions/transactionsSlice');const {settingsReplaced}=require('../src/features/settings/settingsSlice');const {appHydrated}=require('../src/features/app/appSlice');
 const s=base();s.transactions=[t('entry',pharmacy)];const {store,commitSubcategoryReclassification}=api;
 store.dispatch(accountsReplaced(s.accounts));store.dispatch(categoriesReplaced(s.categories));store.dispatch(transactionsReplaced(s.transactions));store.dispatch(settingsReplaced(s.settings));store.dispatch(appHydrated());
 const expected=store.getState();fail=true;await assert.rejects(commitSubcategoryReclassification(pharmacy,health,expected));assert.strictEqual(store.getState().transactions.items,expected.transactions.items);assert.equal(persisted.transactions[0].categoryId,pharmacy);
 fail=false;await commitSubcategoryReclassification(pharmacy,health,expected);assert.equal(store.getState().transactions.items[0].categoryId,health);assert.equal(persisted.transactions[0].categoryId,health);assert.strictEqual(store.getState().financialPeriod,expected.financialPeriod);await assert.rejects(commitSubcategoryReclassification(pharmacy,health,expected));
});
