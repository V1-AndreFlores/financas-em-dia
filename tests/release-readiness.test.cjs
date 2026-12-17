const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);

const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { preparePersistedSnapshot, loadAndPrepareSnapshot, parsePersistedSnapshot } = require('../src/infrastructure/seed/preparePersistedSnapshot');
const { createRecoveryBackup, restoreRecoverySnapshot } = require('../src/domain/services/dataMaintenance');
const { encryptPortableBackup, decryptPortableBackup } = require('../src/infrastructure/backup/portableBackup.web');
const { canonicalSnapshotValue } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { buildDailyFinancialProjection } = require('../src/domain/services/dailyFinancialProjection');
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { STATEMENT_SECTIONS } = require('../src/domain/services/statementExport');
const { renderStatementPdf } = require('../src/infrastructure/reports/statementPdf');
const { createSingleTransaction, createOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { planTransfer } = require('../src/domain/services/transferManagement');
const clone = value => JSON.parse(JSON.stringify(value));
const asOf = '2026-12-16', timestamp = asOf+'T12:00:00.000Z';
const paymentDate = '2026-12-10';
const raw = () => {
  const s=createInitialSnapshot(), a=s.accounts[0], input={type:'expense',description:'Despesa fictícia',amountInCents:1000,date:'2026-12-10',accountId:a.id,categoryId:'category-home',status:'paid'};
  return {...s, accounts:[{...a,name:'Banco fictício',initialBalanceInCents:50000,overdraftLimitInCents:300000},{...a,id:'account-cash',name:'Conta antiga',type:'cash',isDefault:false,isActive:false,initialBalanceInCents:12345}],
    transactions:[createSingleTransaction(input),...createOpenEndedRecurringTransactions({...input,date:'2026-12-15',status:'pending'},'monthly')],
    settings:{...s.settings,theme:'system',housingGrossIncomeInCents:550000,appLockMode:'pin',financialMonthStartDay:15}};
};
function repository(initial, fail=false) {
  let stored=clone(initial); const saves=[];
  return {
    repo:{async load(){return clone(stored);},async save(next){if(fail)throw Error('Falha de gravação');saves.push(clone(next));stored=clone(next);}},
    saves, stored:()=>clone(stored),
  };
}
test('UX10M24 CT-10: somente bases realmente ausentes recebem os dados iniciais',async()=>{
  const f=repository(null);
  const s=await loadAndPrepareSnapshot(f.repo);
  assert.equal(s.accounts.length,1);
  assert.equal(s.transactions.length,0);
  assert.equal(f.saves.length,1);
  assert.equal((await loadAndPrepareSnapshot(f.repo)).accounts.length,1);
  assert.equal(f.saves.length,1);
  for (const value of ['', 'null','[]','123','"texto"','{invalid']) assert.throws(()=>parsePersistedSnapshot(value));
});
test('UX10M24 CT-10: versão anterior e catálogos atualizados uma única vez, sem perder cadastros, saldos, ajustes ou PIN',async()=>{
  for(const version of [undefined,1,2,3]){
    const older=raw();
    if(version===undefined)delete older.version;else older.version=version;
    const f=repository(older), updated=await loadAndPrepareSnapshot(f.repo);
    assert.equal(updated.version,3);
    assert.equal(updated.settings.theme,'light');
    assert.equal(updated.settings.appLockMode,'pin');
    assert.equal(updated.settings.housingGrossIncomeInCents,550000);
    assert.equal(updated.settings.financialMonthStartDay,15);
    assert.deepEqual(clone(updated.accounts),clone(older.accounts));
    assert.deepEqual(clone(updated.transactions),clone(older.transactions));
    assert.ok(updated.categories.length>=older.categories.length);
    assert.equal(f.saves.length,1);
    assert.deepEqual(clone(await loadAndPrepareSnapshot(f.repo)),clone(updated));
    assert.equal(f.saves.length,1);
  }
});
test('UX10M24 CT-10: versão futura, estrutura inválida, campo desconhecido e perda de registros bloqueiam a gravação',async()=>{
  const mutations=[
    s=>s.version=4, s=>s.version='3', s=>delete s.accounts,
    s=>s.settings=null, s=>s.settings.appLockMode='future-lock',
    s=>s.settings.categoryCatalogRevision=2, s=>s.transactions.push({id:'malformed'}),
    s=>s.transactions[0].amountInCents=100.5, s=>s.transactions[0].accountId='inexistente',
    s=>s.transactions[0].futureValue=1500, s=>s.accounts[0].initialBalanceInCents=undefined,
    s=>s.accounts.push(clone(s.accounts[0])),
    s=>s.transactions[0].transferId='sem-contrapartida',
    s=>s.transactions[1].recurring.template.amountInCents=-1,
  ];
  for(const mutate of mutations){
    const s=raw();mutate(s);
    const f=repository(s), original=f.stored();
    await assert.rejects(loadAndPrepareSnapshot(f.repo));
    assert.deepEqual(f.stored(),original);
    assert.equal(f.saves.length,0);
  }
});
test('UX10M24 CT-10: falha de gravação aborta a inicialização e preserva o snapshot original',async()=>{
  const f=repository(raw(),true), before=f.stored();
  await assert.rejects(loadAndPrepareSnapshot(f.repo),/Falha de gravação/);
  assert.deepEqual(f.stored(),before);
  assert.equal(f.saves.length,0);
});
test('UX10M24 CT-10: arquivo de Preview conserva parcelas, previsão de fatura, ofertas, estimativas, transferência e dados legados',async()=>{
  const s=raw();s.settings.theme='dark';s.accounts[1].isActive=true;
  const a=s.accounts[0].id;
  const delayed={...s.transactions[0],id:'delayed',status:'pending',date:'2027-01-15',originalDueDate:'2026-12-20',plannedPaymentDate:'2027-01-15',estimatedAmount:true,description:'Energia estimada'};
  s.transactions.push(delayed);
  s.transactions=planTransfer(s.transactions,s.accounts,{kind:'save',draft:{sourceId:a,destinationId:s.accounts[1].id,amountInCents:1500,date:paymentDate,status:'paid',description:'Transferência fictícia'}});
  s.creditCards=[{id:'card',name:'Cartão fictício',controlMode:'invoice',limitInCents:100000,closingDay:10,dueDay:20,isActive:true,createdAt:timestamp,updatedAt:timestamp,plannedPayments:[{dueDate:'2026-12-20',accountId:a,plannedPaymentDate:'2027-01-10'}]}];
  s.creditCardPurchases=[{id:'invoice',cardId:'card',categoryId:'category-other',description:'Fatura',amountInCents:50000,purchaseDate:'2026-12-10',installments:1,consolidatedInvoice:{closingDate:'2026-12-10',dueDate:'2026-12-20'},createdAt:timestamp,updatedAt:timestamp}];
  s.creditCardPayments=[{id:'partial',cardId:'card',dueDate:'2026-12-20',accountId:a,amountInCents:15000,paymentDate,createdAt:timestamp}];
  s.debts=[{id:'debt',creditor:'Credor fictício',description:'Dívida',kind:'overdue',reportedBalanceInCents:100000,balanceDate:asOf,isPayrollDeducted:false,isNegativated:true,priority:'normal',createdAt:timestamp,updatedAt:timestamp,payoffOffer:{amountInCents:40000,balanceInCents:100000,recordedOn:asOf,validUntil:'2027-01-15',source:'serasa'}}];
  s.accounts.push({...s.accounts[0],id:'legacy-benefit',name:'Benefício antigo',type:'benefit',initialBalanceInCents:20000,isDefault:false,overdraftLimitInCents:undefined});
  const preview=preparePersistedSnapshot(s), before=canonicalSnapshotValue(preview);
  const {content,recoveryKey}=await encryptPortableBackup(createRecoveryBackup(preview));
  const prod=preparePersistedSnapshot(null);prod.settings.appLockMode='biometric';
  prod.transactions.push(createSingleTransaction({type:'expense',description:'Fictício a substituir',amountInCents:1,date:asOf,accountId:prod.accounts[0].id,categoryId:'category-home',status:'pending'}));
  const decoded=await decryptPortableBackup(content,recoveryKey);
  const restored=restoreRecoverySnapshot(decoded,prod);
  const hydrated=await loadAndPrepareSnapshot(repository(restored).repo);
  assert.equal(hydrated.settings.appLockMode,'biometric');
  assert.equal(canonicalSnapshotValue({...hydrated,settings:{...hydrated.settings,appLockMode:'pin'}}),before);
  assert.equal(canonicalSnapshotValue(preview),before);
  assert.ok(!hydrated.transactions.some(t=>t.description==='Fictício a substituir'));
  const p=buildDailyFinancialProjection(preview,asOf,'2027-01-15'), q=buildDailyFinancialProjection(hydrated,asOf,'2027-01-15');
  assert.deepEqual(q,p);
  const options={start:'2026-12-01',end:'2026-12-31',asOf,financialMonthStartDay:15,projectionCycles:12,publicOnly:true,followup:{days:30,generatedAt:timestamp,appVersion:'1.1.6'}};
  const all=STATEMENT_SECTIONS.map(t=>t.id);
  assert.equal(renderStatementPdf(buildFinancialStatement(hydrated,options),all,'followup'),renderStatementPdf(buildFinancialStatement(preview,options),all,'followup'));
  await assert.rejects(decryptPortableBackup(content,'0'.repeat(64)));
});
test('UX10M24: repositórios distinguem ausência real de registro e conteúdo existente inválido',async()=>{
  const original = Module._load; let sqliteRow=null, webValue=null;
  const database={execAsync:async()=>{},getFirstAsync:async()=>sqliteRow};
  try {
    Module._load=function(name,...args){
      if(name==='expo-sqlite')return {openDatabaseAsync:async()=>database};
      if(name==='@react-native-async-storage/async-storage')return {__esModule:true,default:{getItem:async()=>webValue}};
      return original.call(this,name,...args);
    };
    const {SQLiteAppDataRepository}=require('../src/infrastructure/persistence/SQLiteAppDataRepository');
    const {AsyncStorageAppDataRepository}=require('../src/infrastructure/persistence/AsyncStorageAppDataRepository');
    const sqlite=new SQLiteAppDataRepository(), web=new AsyncStorageAppDataRepository();
    assert.equal(await sqlite.load(),null);assert.equal(await web.load(),null);
    for (const invalid of ['null','[]','','malformed']){
      sqliteRow={json:invalid};webValue=invalid;
      await assert.rejects(sqlite.load());await assert.rejects(web.load());
    }
    sqliteRow={json:JSON.stringify(raw())};webValue=sqliteRow.json;
    assert.deepEqual(await sqlite.load(),await web.load());
  } finally {Module._load=original;}
});
test('UX10M24: contrato de release mantém pacote e perfis, bloqueio não é desativado automaticamente e validação do backup é não destrutiva',()=>{
  const app=require('../app.json').expo, eas=require('../eas.json');
  assert.equal(app.android.package,'com.andreflores.financasemdia');
  assert.equal(app.android.allowBackup,false);
  assert.equal(eas.cli.appVersionSource,'remote');
  assert.equal(eas.build.production.autoIncrement,true);
  assert.equal(eas.build.preview.distribution,'internal');
  assert.doesNotMatch(fs.readFileSync(require.resolve('../App.tsx'),'utf8'),/appLockModeChanged\('none'\)/);
  for(const platform of ['native','web']){
    const ui=fs.readFileSync(require.resolve('../src/presentation/components/PortableBackupSection.'+platform+'.tsx'),'utf8');
    assert.match(ui,/Concluir sem restaurar/); assert.match(ui,/Nenhum dado foi substituído/);
  }
});
