const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {upgradeSubcategoryCatalog}=require('../src/domain/services/subcategoryCatalog');
const {planCategoryOperation,categoryUsage,planSubcategoryReclassification}=require('../src/domain/services/categoryManagement');
const {categoryPreferences,compareCategoryOrder,categoryShortcuts}=require('../src/domain/services/categoryPreferences');
const {categoryParentId,hierarchicalChoices}=require('../src/domain/services/categoryHierarchy');
const {createRecoveryBackup}=require('../src/domain/services/dataMaintenance');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {planIncomeOperation,withIncomeTransactions,COMPLEMENTARY_INCOME_LABELS}=require('../src/domain/services/incomeManagement');
const {planSalarySchedule,planSalaryConfirmation,salaryRecurringGroups,salaryMonthTransactions,assertNoDuplicateSalaryReceipts}=require('../src/domain/services/salarySchedule');
const {buildFinancialAnalytics}=require('../src/domain/services/financialAnalytics');
const now='2026-12-14T12:00:00Z',today='2026-12-14',base=()=>upgradeSubcategoryCatalog(createInitialSnapshot()),clone=x=>JSON.parse(JSON.stringify(x));
const pharmacy='subcategory-health-pharmacy',health='category-health';
const extraIds=['subcategory-extra-income-overtime','subcategory-extra-income-bonus','subcategory-extra-income-commission'];
const prefs={color:'#17628F',icon:'medkit-outline',favorite:true,sortOrder:1};
const entry=(id,categoryId,amountInCents=1000,status='paid')=>({id,categoryId,amountInCents,status,type:'expense',description:id,date:today,accountId:'account-main',entryMode:'single',createdAt:now,updatedAt:now});
const record=(id,kind)=>({id,source:id,month:'2026-12',grossInCents:10000,deductions:{inss:0,irrf:0,payroll:0,other:0},receipts:[{id:`r-${id}`,kind:'salary',description:'Crédito',amountInCents:10000,date:today,accountId:'account-main',status:'paid'}],createdAt:now,updatedAt:now,...(kind?{complement:{kind,reference:id,...(kind==='vacation'?{vacationThirdInCents:2000}:{})}}:{})});

test('UX10K3 preferências: grava cor, ícone, favorito e ordem, permite limpar, rejeita entradas inválidas e preserva referências',()=>{
 const s=base();s.transactions=[entry('p',pharmacy)];const old=s.categories.find(c=>c.id===pharmacy),before=clone(s);
 s.categories=planCategoryOperation(s,{kind:'save',draft:{...old,...prefs}});
 const saved=s.categories.find(c=>c.id===pharmacy);assert.deepEqual(categoryPreferences(saved),prefs);assert.equal(saved.parentId,health);assert.deepEqual(s.transactions,before.transactions);
 assert.deepEqual(validateRecoveryBackup(createRecoveryBackup(s)).snapshot.categories,s.categories);
 for(const bad of [{color:'red'},{color:'#12345678'},{icon:'unknown'},{favorite:'true'},{sortOrder:-1},{sortOrder:1.2},{sortOrder:10000}]){
  assert.throws(()=>planCategoryOperation(s,{kind:'save',draft:{...saved,...bad}}));const backup=createRecoveryBackup(clone(s));Object.assign(backup.snapshot.categories.find(c=>c.id===pharmacy),bad);assert.throws(()=>validateRecoveryBackup(backup));
 }
 s.categories=planCategoryOperation(s,{kind:'save',draft:{...saved,color:undefined,icon:undefined,favorite:undefined,sortOrder:undefined}});assert.deepEqual(categoryPreferences(s.categories.find(c=>c.id===pharmacy)),{});
});

test('UX10K3 atalhos: ordenação por grupo, favoritos e frequência somente de registros elegíveis, sem previsões, transferências ou duplicatas',()=>{
 const s=base(),children=s.categories.filter(c=>c.parentId===health).map(c=>c.id===pharmacy?{...c,...prefs}:c);
 const options=hierarchicalChoices(s.categories,children);assert.equal(options[0].id,pharmacy);assert.equal(options[0].icon,'medkit-outline');
 const favorites=categoryShortcuts(options,[entry('a',pharmacy),entry('b','subcategory-health-dentist'),entry('c','subcategory-health-dentist'),entry('pending','subcategory-health-exams',100,'pending'),{...entry('transfer','subcategory-health-exams'),transferId:'x'},{...entry('future','subcategory-health-exams'),date:'2027-01-01'}],[{categoryId:'subcategory-health-exams',purchaseDate:today}],5,today);
 assert.deepEqual(favorites.favorites.map(c=>c.id),[pharmacy]);assert.deepEqual(favorites.used.map(c=>c.id),['subcategory-health-dentist','subcategory-health-exams']);
 assert.equal(categoryShortcuts([{id:'x',name:'X',isActive:false,favorite:true}],[],[]).favorites.length,0);
 assert.ok(compareCategoryOrder({id:'a',name:'Z',sortOrder:0},{id:'b',name:'A'})<0);
});

test('UX10K3 migração incremental: acrescenta somente três filhos de renda extra e não restaura filhos removidos na revisão 1',()=>{
 const s=base();assert.equal(s.categories.length,206);
 const old={...s,settings:{...s.settings,subcategoryCatalogRevision:1},categories:s.categories.filter(c=>!extraIds.includes(c.id)&&c.id!==pharmacy)};
 const backup=createRecoveryBackup(old);assert.deepEqual(validateRecoveryBackup(backup),backup);
 const upgraded=upgradeSubcategoryCatalog(old);assert.equal(upgraded.settings.subcategoryCatalogRevision,2);assert.equal(upgraded.categories.length,old.categories.length+3);assert.ok(!upgraded.categories.some(c=>c.id===pharmacy));assert.strictEqual(upgradeSubcategoryCatalog(upgraded),upgraded);
});

test('UX10K3 renda: classificação persistida somente para novos créditos identificáveis, grupos originais e caixa preservados',()=>{
 const s=base(),legacy=record('old');const old=withIncomeTransactions([],[legacy],s.categories);assert.equal(old[0].categoryId,'category-salary');
 const records=Object.keys(COMPLEMENTARY_INCOME_LABELS).reduce((items,kind)=>planIncomeOperation(items,s.accounts,{type:'save',draft:record(kind,kind)},today,s.categories),[legacy]);
 const movements=withIncomeTransactions([],records,s.categories);assert.equal(movements.length,9);assert.equal(movements.reduce((n,t)=>n+t.amountInCents,0),90000);
 for(const r of records.filter(r=>r.complement&&r.complement.kind!=='reimbursement')){assert.ok(r.receipts[0].categoryId);assert.equal(categoryParentId(s.categories,r.receipts[0].categoryId),'category-extra-income');}
 assert.equal(movements.find(x=>x.incomeReceiptId==='r-reimbursement').categoryId,'category-refund');
 const next=planIncomeOperation(records,s.accounts,{type:'save',draft:record('monthly')},today,s.categories);assert.equal(next.at(-1).receipts[0].categoryId,'subcategory-salary-monthly');
 const saved=next.at(-1),inactive=s.categories.map(c=>c.id==='subcategory-salary-monthly'?{...c,isActive:false}:c);
 assert.equal(withIncomeTransactions([],[saved],inactive)[0].categoryId,'subcategory-salary-monthly');
 assert.equal(planIncomeOperation(next,s.accounts,{type:'save',draft:record('fallback')},today,inactive).at(-1).receipts[0].categoryId,undefined);
 assert.deepEqual(planIncomeOperation([legacy],s.accounts,{type:'save',draft:legacy},today,s.categories),[legacy]);
 const info=record('info');info.receipts[0].status='recordOnly';assert.equal(withIncomeTransactions([],planIncomeOperation([],s.accounts,{type:'save',draft:info},today,s.categories),s.categories).length,0);
});

test('UX10K3 renda: vínculos de recebimentos bloqueiam exclusão e permitem reclassificação atômica preservando valores e backup',()=>{
 const s=base();s.incomeRecords=planIncomeOperation([],s.accounts,{type:'save',draft:record('new','overtime')},today,s.categories);const id=extraIds[0];
 assert.equal(categoryUsage(s,id).receipts,1);assert.throws(()=>planCategoryOperation(s,{kind:'delete',id}));
 const backup=createRecoveryBackup(s);assert.deepEqual(validateRecoveryBackup(backup),backup);const malformed=clone(backup);malformed.snapshot.incomeRecords[0].receipts[0].categoryId='missing';assert.throws(()=>validateRecoveryBackup(malformed));
 const next=planSubcategoryReclassification(s,id,'category-extra-income');assert.equal(next.incomeRecords[0].receipts[0].categoryId,'category-extra-income');assert.equal(next.incomeRecords[0].receipts[0].amountInCents,10000);assert.equal(s.incomeRecords[0].receipts[0].categoryId,id);assert.equal(categoryUsage(next,id).linked,false);
});

test('UX10K3 salário: duas séries usam subcategorias identificáveis, preservam confirmação, duplicidade e modelos futuros',()=>{
 const s=base();const draft={source:'Empresa',month:'2026-12',accountId:'account-main',payments:[{day:15,amountInCents:30000},{day:31,amountInCents:70000}]};
 const items=planSalarySchedule([],s.accounts,s.categories,[],draft,today);assert.equal(items.length,24);assert.equal(items[0].categoryId,'subcategory-salary-advance');assert.equal(items[12].categoryId,'subcategory-salary-monthly');assert.equal(salaryRecurringGroups(items,s.categories).length,2);assert.equal(salaryMonthTransactions(items,'2026-12',s.categories).length,2);
 assert.throws(()=>planSalarySchedule(items,s.accounts,s.categories,[],draft,today));const paid=planSalaryConfirmation(items,s.accounts,s.categories,items[0].id,'2026-12-15',30000,'2026-12-15');assert.equal(paid[0].status,'paid');assert.equal(paid[0].recurring.template.categoryId,'subcategory-salary-advance');
 const duplicate=record('duplicate');Object.assign(duplicate.receipts[0],{date:'2026-12-15',amountInCents:30000});duplicate.grossInCents=30000;assert.throws(()=>assertNoDuplicateSalaryReceipts(items,[],duplicate,s.categories));
});

test('UX10K3 gráficos: detalhes de despesas e compras conciliam com o total, inclusive registros sem subcategoria',()=>{
 const s=base();s.transactions=[entry('main',health,1000),entry('child',pharmacy,2000),entry('pending',pharmacy,500,'pending')];
 s.creditCards=[{id:'c',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now}];s.creditCardPurchases=[{id:'p',cardId:'c',categoryId:pharmacy,description:'Compra',amountInCents:3000,purchaseDate:today,installments:1,createdAt:now,updatedAt:now}];
 const r=buildFinancialAnalytics(s,{endCycleStart:'2026-12-01',cycles:1,asOf:today,scope:'bank'});
 assert.equal(r.paidCategoryDetails.reduce((n,x)=>n+x.amount,0),r.total.paidExpenses);assert.equal(r.paidCategoryDetails.find(x=>x.id===health).amount,1000);assert.equal(r.paidCategoryDetails.find(x=>x.id===pharmacy).amount,2000);assert.equal(r.pendingCategoryDetails[0].amount,500);assert.equal(r.cardPurchaseDetails[0].id,pharmacy);assert.equal(r.cardPurchaseDetails[0].amount,r.cardPurchasesTotal);
});

test('UX10K3 Redux: preferências e créditos classificados gravados atomicamente, reclassificação inclui renda e rejeita revisão obsoleta',async()=>{
 const Module=require('node:module');let persisted,fail=false;const load=Module._load;
 Module._load=function(request,...args){if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(value){if(fail&&value.incomeRecords?.some(r=>r.receipts.some(p=>p.categoryId==='category-extra-income')))throw Error('storage failure');persisted=clone(value);}}};if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};return load.call(this,request,...args);};
 let api;try{api=require('../src/application/store');}finally{Module._load=load;}
 const {accountsReplaced}=require('../src/features/accounts/accountsSlice');const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');const {settingsReplaced}=require('../src/features/settings/settingsSlice');const {appHydrated}=require('../src/features/app/appSlice');
 const s=base(),{store,commitIncome,commitCategory,commitSubcategoryReclassification}=api;
 store.dispatch(accountsReplaced(s.accounts));store.dispatch(categoriesReplaced(s.categories));store.dispatch(settingsReplaced(s.settings));store.dispatch(appHydrated());
 const start=store.getState();const old=start.categories.items.find(c=>c.id===pharmacy);await commitCategory({kind:'save',draft:{...old,...prefs}},start.categories.items);assert.equal(persisted.categories.find(c=>c.id===pharmacy).favorite,true);
 const state=store.getState();const draft=record('pending-extra','overtime');draft.receipts[0].status='pending';await commitIncome({type:'save',draft},state.income.items,state.accounts.items,state.transactions.items);assert.equal(persisted.incomeRecords[0].receipts[0].categoryId,extraIds[0]);
 const expected=store.getState();fail=true;await assert.rejects(commitSubcategoryReclassification(extraIds[0],'category-extra-income',expected));assert.strictEqual(store.getState().income.items,expected.income.items);assert.equal(persisted.incomeRecords[0].receipts[0].categoryId,extraIds[0]);
 fail=false;await commitSubcategoryReclassification(extraIds[0],'category-extra-income',expected);assert.equal(store.getState().income.items[0].receipts[0].categoryId,'category-extra-income');assert.equal(persisted.incomeRecords[0].receipts[0].amountInCents,10000);assert.strictEqual(store.getState().financialPeriod,expected.financialPeriod);await assert.rejects(commitSubcategoryReclassification(extraIds[0],'category-extra-income',expected));
});
