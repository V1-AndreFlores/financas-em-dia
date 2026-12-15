const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { duplicateEntryDraft, dueDestination, draftChanged, entryFieldErrors, shouldScrollFormActions } = require('../src/presentation/models/dailyExperience');
const { createSingleTransaction } = require('../src/shared/utils/transactionSeries');
const source = Object.freeze({id:'old-id',type:'expense',description:'Conta de energia',amountInCents:18203,date:'2026-12-01',categoryId:'category-home',accountId:'account-main',status:'paid',notes:'Observação',entryMode:'recurring',recurring:Object.freeze({groupId:'series',current:2,total:12}),createdAt:'2026-12-01T12:00:00Z',updatedAt:'2026-12-01T12:00:00Z'});

test('UX10M6: duplicação copia somente campos editáveis, sem identidade, histórico ou recorrência; novo registro pendente independente',()=>{
  const draft=duplicateEntryDraft(source);
  assert.deepEqual(draft,{type:source.type,description:source.description,amountInCents:source.amountInCents,categoryId:source.categoryId,accountId:source.accountId,notes:source.notes});
  const fresh=createSingleTransaction({...draft,date:'2026-12-14',status:'pending'});
  assert.notEqual(fresh.id,source.id);assert.equal(fresh.status,'pending');assert.equal(fresh.entryMode,'single');
  assert.equal(fresh.recurring,undefined);assert.equal(fresh.installment,undefined);assert.equal(source.status,'paid');
});
test('UX10M6: duplicação não oferece cópia de transferência, pagamento de cartão, dívida ou crédito detalhado',()=>{
  for(const property of ['transferId','cardPaymentId','debtPaymentId','incomeReceiptId']) assert.equal(duplicateEntryDraft({...source,[property]:'linked'}),null);
});
test('UX10M6: atalhos de vencimentos preservam ID exato, competência da fatura e número da parcela; rejeitam destinos inválidos',()=>{
  assert.deepEqual(dueDestination('movement:a:b'),{module:'movement',id:'a:b'});
  assert.deepEqual(dueDestination('invoice:["card:x","2028-02-29"]'),{module:'cards',cardId:'card:x',dueDate:'2028-02-29'});
  assert.deepEqual(dueDestination('debt:["debt:x",12]'),{module:'debts',debtId:'debt:x',installment:12});
  for(const key of ['', 'movement:', 'invoice:["c","2027-02-29"]','invoice:["c",1]','debt:["d",0]','debt:["d",2.5]','debt:["",1]','other:["d",1]','debt:{}','debt:[1,2]','invoice:invalid']) assert.equal(dueDestination(key),null,key);
});
test('UX10M6: detecção de alterações compara valores editáveis, inclusive zero, negativos, status e retorno ao valor inicial',()=>{
  const baseline=Object.freeze(['name',0,-100,false,'pending','']);
  assert.equal(draftChanged(baseline,[...baseline]),false);
  for(const candidate of [['name',0,-100,false,'paid',''],['name',100,-100,false,'pending',''],['name',0,0,false,'pending',''],['name',0,-100,true,'pending',''],['other',0,-100,false,'pending',''],['name',0,-100,false,'pending','note']]) assert.equal(draftChanged(baseline,candidate),true);
  assert.equal(draftChanged(baseline,baseline.slice(0,5)),true);
});
test('UX10M6: erros de formulário identificam campos incompletos e data inválida sem substituir conta ou categoria',()=>{
  const input={description:'  ',amountInCents:0,date:'31/02/2026',accountId:'removed',categoryId:'wrong'};
  const errors=entryFieldErrors(input,['a'],['c']);
  assert.deepEqual(Object.keys(errors).filter(k=>errors[k]),['description','amount','date','account','category']);
  const correct={description:'Energia',amountInCents:1,date:'29/02/2028',accountId:'a',categoryId:'c'};
  assert.ok(Object.values(entryFieldErrors(correct,['a'],['c'])).every(v=>v===undefined));
  assert.ok(entryFieldErrors({...correct,date:'01/12'},['a'],['c']).date);
  assert.equal(input.accountId,'removed');
});
test('UX10M6: rodapé e cabeçalho passam para a rolagem em janela baixa ou fonte ampliada; layout normal permanece fixo',()=>{
  assert.equal(shouldScrollFormActions(800,1),false);
  assert.equal(shouldScrollFormActions(800,1.3),false);
  assert.equal(shouldScrollFormActions(390,1),true);
  assert.equal(shouldScrollFormActions(800,2),true);
  assert.equal(shouldScrollFormActions(500,1.5),true);
  assert.equal(shouldScrollFormActions(NaN,1),true);
});
