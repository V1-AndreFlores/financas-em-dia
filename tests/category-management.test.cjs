const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { defaultCategories, upgradeCategoryCatalog, addMissingDefaults } = require('../src/domain/services/categoryCatalog');
const { categoryUsage, planCategoryOperation } = require('../src/domain/services/categoryManagement');
const { createSingleTransaction, createOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const clone = value => JSON.parse(JSON.stringify(value));
const draft = (id, name, type = 'expense') => ({ id, name, type, isActive: true, isDefault: false, createdAt: '2026-12-14T00:00:00.000Z' });
const entry = (id = 'category-health') => ({ type: 'expense', description: 'Teste', amountInCents: 12345, date: '2026-12-10', accountId: 'account-main', categoryId: id, status: 'pending' });
const oldSnapshot = () => { const s = createInitialSnapshot(); s.categories = s.categories.slice(0,12); delete s.settings.categoryCatalogRevision; return s; };
const byId = (s,id) => s.categories.find(c => c.id === id);

test('UX10K1 catálogo: preserva os 12 IDs originais e acrescenta 17 grupos sem duplicação', () => {
  const s = createInitialSnapshot();
  assert.equal(s.categories.length,29);
  assert.equal(new Set(s.categories.map(c => c.id)).size,29);
  assert.deepEqual(s.categories.slice(0,12).map(c => c.id), ['category-food','category-home','category-transport','category-health','category-education','category-leisure','category-subscriptions','category-shopping','category-salary','category-extra-income','category-refund','category-other']);
  assert.equal(byId(s,'category-banking').name,'Despesas bancárias e financeiras');
  assert.equal(byId(s,'category-other').type,'both');
  assert.equal(s.settings.categoryCatalogRevision,1);
  assert.notEqual(defaultCategories()[0],defaultCategories()[0]);
});

test('UX10K1 migração: adiciona somente novos grupos, preserva alterações, exclusões anteriores e nomes equivalentes', () => {
  const s = oldSnapshot();
  s.categories = s.categories.filter(c => c.id !== 'category-shopping');
  s.categories = s.categories.map(c => c.id === 'category-health' ? {...c,name:'Medicamentos e saúde',isActive:false} : c);
  s.categories.push({...draft('custom-banking',' DESPESAS BANCARIAS E FINANCEIRAS '),isActive:false});
  s.transactions = [createSingleTransaction(entry())];
  const before = clone(s);
  const next = upgradeCategoryCatalog(normalizeAppSnapshot(s));
  assert.deepEqual(clone(s),before);
  assert.deepEqual(clone(next.transactions),clone(s.transactions));
  assert.deepEqual(next.accounts,s.accounts);
  assert.deepEqual(byId(next,'category-health'),byId(s,'category-health'));
  assert.equal(byId(next,'category-shopping'),undefined);
  assert.equal(byId(next,'category-banking'),undefined);
  assert.deepEqual(byId(next,'custom-banking'),byId(s,'custom-banking'));
  assert.equal(next.settings.categoryCatalogRevision,1);
  assert.strictEqual(upgradeCategoryCatalog(next),next);
  const afterDelete = {...next,categories:next.categories.filter(c=>c.id!=='category-pets')};
  assert.strictEqual(upgradeCategoryCatalog(afterDelete),afterDelete);
});

test('UX10K1 backup: aceita catálogo anterior sem alterar cópia, preserva revisão, exclusão e inativação nas novas cópias', () => {
  const old = oldSnapshot();
  const oldBackup = createRecoveryBackup(old);
  assert.deepEqual(validateRecoveryBackup(clone(oldBackup)),oldBackup);
  const s = upgradeCategoryCatalog(old);
  s.categories = s.categories.filter(c=>c.id!=='category-pets').map(c=>c.id==='category-banking'?{...c,isActive:false,name:'Bancos'}:c);
  const backup = createRecoveryBackup(s);
  const recovered = validateRecoveryBackup(clone(backup));
  assert.deepEqual(recovered,backup);
  assert.strictEqual(upgradeCategoryCatalog(recovered.snapshot),recovered.snapshot);
  const invalid = clone(backup);invalid.snapshot.settings.categoryCatalogRevision=99;
  assert.throws(()=>validateRecoveryBackup(invalid));
});

test('UX10K1 cadastro: valida nomes equivalentes inclusive inativos, permite renomear sem alterar identidade', () => {
  const s = createInitialSnapshot();
  const newCategory = draft('my-category',' Minha categoria ');
  s.categories = planCategoryOperation(s,{kind:'save',draft:newCategory});
  assert.equal(byId(s,'my-category').name,'Minha categoria');
  s.categories = planCategoryOperation(s,{kind:'toggle',id:'my-category',active:false});
  assert.throws(()=>planCategoryOperation(s,{kind:'save',draft:draft('duplicate','minha categória')}));
  s.categories = planCategoryOperation(s,{kind:'save',draft:{...byId(s,'my-category'),name:'Personalizada'}});
  assert.equal(byId(s,'my-category').name,'Personalizada');
  assert.equal(byId(s,'my-category').isActive,false);
  s.categories = planCategoryOperation(s,{kind:'toggle',id:'my-category',active:true});
  assert.equal(byId(s,'my-category').isActive,true);
  s.categories = planCategoryOperation(s,{kind:'delete',id:'my-category'});
  assert.equal(byId(s,'my-category'),undefined);
});

test('UX10K1 proteção: vínculos históricos, modelos futuros, compras e orçamentos impedem exclusão e mudança de tipo', () => {
  const s = createInitialSnapshot();
  const recurrence = createOpenEndedRecurringTransactions(entry('category-home'),'monthly');
  s.transactions = [createSingleTransaction(entry()),...recurrence.map(t=>({...t,categoryId:'category-food',recurring:{...t.recurring,template:{anchorOccurrence:1,date:'2026-12-10',type:'expense',description:'Teste',amountInCents:12345,categoryId:'category-home',accountId:'account-main'}}}))];
  s.budgets = [{categoryId:'category-shopping'}];
  s.creditCardPurchases = [{categoryId:'category-leisure'}];
  assert.equal(categoryUsage(s,'category-home').transactions,0);
  assert.equal(categoryUsage(s,'category-home').recurring,1);
  for (const id of ['category-home','category-health','category-shopping','category-leisure']) {
    assert.throws(()=>planCategoryOperation(s,{kind:'delete',id}));
    assert.throws(()=>planCategoryOperation(s,{kind:'save',draft:{...byId(s,id),type:'income'}}));
    const next = planCategoryOperation(s,{kind:'toggle',id,active:false});
    assert.equal(next.find(c=>c.id===id).isActive,false);
  }
  for (const id of ['category-other','category-salary','category-extra-income','category-refund']) {
    assert.throws(()=>planCategoryOperation(s,{kind:'delete',id}));
    assert.throws(()=>planCategoryOperation(s,{kind:'toggle',id,active:false}));
    assert.throws(()=>planCategoryOperation(s,{kind:'save',draft:{...byId(s,id),type:'expense'}}));
  }
});

test('UX10K1 restauração voluntária: adiciona ausentes sem sobrescrever, reativar ou duplicar cadastros', () => {
  const s = createInitialSnapshot();
  s.categories = s.categories.filter(c=>!['category-pets','category-shopping'].includes(c.id)).map(c=>c.id==='category-health'?{...c,name:'Saúde familiar',isActive:false}:c);
  s.categories.push(draft('custom-shopping','Compras'));
  const next = planCategoryOperation(s,{kind:'restoreDefaults'});
  assert.equal(next.length,s.categories.length+1);
  assert.equal(next.find(c=>c.id==='category-pets').name,'Animais de estimação');
  assert.equal(next.find(c=>c.id==='category-shopping'),undefined);
  assert.strictEqual(next.find(c=>c.id==='category-health'),byId(s,'category-health'));
  assert.strictEqual(addMissingDefaults(next),next);
});

test('UX10K1 persistência: grava antes do Redux, rejeita revisão obsoleta, impede alterações diretas e preserva registros', async () => {
  let persisted; let failNext = false;
  const repository = { async save(snapshot) { if (failNext && snapshot.categories.some(c=>c.id==='reject-me')) throw Error('storage failure'); persisted=clone(snapshot); } };
  const original = Module._load;
  Module._load = function(request,...args) {
    if (request.endsWith('/persistence/appDataRepository')) return {appDataRepository:repository};
    if (request.endsWith('/notifications/notificationService')) return {notificationService:{sync:async()=>{}}};
    if (request.endsWith('/security/securityService')) return {securityService:{clearPin:async()=>{}}};
    return original.call(this,request,...args);
  };
  let api;try {api=require('../src/application/store/index');}finally {Module._load=original;}
  const {store,commitCategory}=api;
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced,categoryDeleted}=require('../src/features/categories/categoriesSlice');
  const {transactionsReplaced}=require('../src/features/transactions/transactionsSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const s=createInitialSnapshot();s.transactions=[createSingleTransaction(entry())];
  store.dispatch(accountsReplaced(s.accounts));store.dispatch(categoriesReplaced(s.categories));store.dispatch(transactionsReplaced(s.transactions));store.dispatch(settingsReplaced(s.settings));store.dispatch(appHydrated());
  const before=store.getState().categories.items;
  store.dispatch(categoryDeleted('category-health'));
  assert.strictEqual(store.getState().categories.items,before);
  failNext=true;
  await assert.rejects(commitCategory({kind:'save',draft:draft('reject-me','Falha')},before));
  assert.strictEqual(store.getState().categories.items,before);
  assert.deepEqual(persisted.transactions,clone(s.transactions));
  failNext=false;
  await commitCategory({kind:'save',draft:draft('new-category','Nova categoria')},before);
  assert.equal(store.getState().categories.items.length,before.length+1);
  assert.deepEqual(persisted.categories,clone(store.getState().categories.items));
  await assert.rejects(commitCategory({kind:'delete',id:'new-category'},before));
  await assert.rejects(commitCategory({kind:'delete',id:'category-health'},store.getState().categories.items));
  await commitCategory({kind:'toggle',id:'category-health',active:false},store.getState().categories.items);
  assert.equal(persisted.categories.find(c=>c.id==='category-health').isActive,false);
  assert.deepEqual(persisted.transactions,clone(s.transactions));
  assert.deepEqual(store.getState().transactions.items,s.transactions);
  const legacy = oldSnapshot(); legacy.transactions = [createSingleTransaction(entry())];
  await api.restoreExternalRecoveryBackup(createRecoveryBackup(legacy));
  assert.equal(persisted.categories.filter(c=>!c.parentId).length,29);
  assert.ok(persisted.categories.some(c=>c.parentId==='category-health'));
  assert.equal(persisted.settings.subcategoryCatalogRevision,2);
  assert.equal(persisted.settings.categoryCatalogRevision,1);
  assert.deepEqual(persisted.transactions,clone(legacy.transactions));
  assert.deepEqual(clone(api.captureRecoveryBackup().snapshot),persisted);
});
