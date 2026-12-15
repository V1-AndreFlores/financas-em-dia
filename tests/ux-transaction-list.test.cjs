const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { normalizeTransactionSearch, groupTransactionsByDate, resolveChoiceId, applyTransactionQuickFilter, canSaveEntryStatus } = require('../src/presentation/models/transactionList');

test('UX lançamentos: busca ignora acentos, caixa e espaços externos', () => {
  assert.equal(normalizeTransactionSearch('  TRANSFERÊNCIA  '), 'transferencia');
  assert.ok(normalizeTransactionSearch('Salário - João · Poupança').includes(normalizeTransactionSearch('SALARIO')));
  assert.equal(normalizeTransactionSearch('  '), '');
});
test('UX lançamentos: agrupamento preserva ordem, todos os registros e os pares de transferência', () => {
  const items = Object.freeze([{ id: 'a', date: '2026-12-15', transferId: 'pair' }, { id: 'b', date: '2026-12-15', transferId: 'pair' }, { id: 'c', date: '2026-12-01' }].map(Object.freeze));
  assert.deepEqual(groupTransactionsByDate(items), [{ date: '2026-12-15', items: items.slice(0,2) }, { date: '2026-12-01', items: items.slice(2) }]);
  assert.deepEqual(groupTransactionsByDate([]), []);
  assert.equal(groupTransactionsByDate(items)[0].items[0], items[0]);
});
test('UX cadastro: seleção explícita preservada e categoria não presumida quando há várias opções', () => {
  const options = [{ id: 'a' }, { id: 'b' }];
  assert.equal(resolveChoiceId('b', options), 'b');
  assert.equal(resolveChoiceId('removed', options), '');
  assert.equal(resolveChoiceId('', options), '');
  assert.equal(resolveChoiceId('', options, true), 'a');
  assert.equal(resolveChoiceId('', options.slice(0,1)), 'a');
  assert.equal(resolveChoiceId('removed', [], true), '');
});
test('UX lançamentos: filtros rápidos combinam tipo e situação, preservando os filtros avançados', () => {
  const base = Object.freeze({ type: 'all', status: 'all', periodScope: 'custom', accountId: 'a', minimumAmountInCents: 100 });
  const pending = applyTransactionQuickFilter(base, 'pending');
  const income = applyTransactionQuickFilter(pending, 'income');
  assert.deepEqual(income, {...base, status: 'pending', type: 'income'});
  assert.deepEqual(applyTransactionQuickFilter(income, 'income'), pending);
  assert.deepEqual(applyTransactionQuickFilter(pending, 'pending'), base);
  assert.deepEqual(applyTransactionQuickFilter(income, 'all'), base);
});

test('UX cadastro: primeira ocorrência futura exige situação pendente, sem alterar histórico', () => {
  assert.equal(canSaveEntryStatus('paid', '2026-12-14', '2026-12-13'), false);
  assert.equal(canSaveEntryStatus('pending', '2026-12-14', '2026-12-13'), true);
  assert.equal(canSaveEntryStatus('paid', '2026-12-13', '2026-12-13'), true);
  assert.equal(canSaveEntryStatus('paid', '2026-12-12', '2026-12-13'), true);
});

const { transactionListSummary, transactionDateHeading, transactionDisplayStatus, transactionCategoryIcon } = require('../src/presentation/models/transactionList');

test('UX10 lançamentos: resumo mantém centavos dos registros filtrados e exclui ambas as contrapartidas', () => {
  const records = Object.freeze([
    { type: 'income', amountInCents: 500001 }, { type: 'expense', amountInCents: 225002 },
    { type: 'expense', amountInCents: 25 }, { type: 'income', amountInCents: 10000, transferId: 'pair' },
    { type: 'expense', amountInCents: 10000, transferId: 'pair' },
  ].map(Object.freeze));
  assert.deepEqual(transactionListSummary(records), { income: 500001, expense: 225027 });
  assert.deepEqual(transactionListSummary(records.slice(3,4)), { income: 0, expense: 0 });
  assert.deepEqual(transactionListSummary([]), { income: 0, expense: 0 });
});
test('UX10 lançamentos: situação distingue recebimentos, pagamentos, atraso e transferências', () => {
  const today = '2026-12-14';
  const expense = { type: 'expense', status: 'pending', date: '2026-12-13' };
  assert.deepEqual(transactionDisplayStatus(expense, today), { label: 'Em atraso', tone: 'expense' });
  assert.equal(transactionDisplayStatus({ ...expense, date: today }, today).label, 'Pendente');
  assert.equal(transactionDisplayStatus({ ...expense, date: '2026-12-15' }, today).label, 'Pendente');
  assert.equal(transactionDisplayStatus({ ...expense, type: 'income' }, today).label, 'Pendente');
  assert.equal(transactionDisplayStatus({ ...expense, transferId: 'pair' }, today).label, 'Pendente');
  assert.equal(transactionDisplayStatus({ ...expense, status: 'paid' }, today).label, 'Pago');
  assert.equal(transactionDisplayStatus({ ...expense, status: 'paid', type: 'income' }, today).label, 'Recebido');
  assert.equal(transactionDisplayStatus({ ...expense, status: 'paid', transferId: 'pair' }, today).label, 'Efetivada');
});
test('UX10 lançamentos: cabeçalho usa data local, dia da semana e ícones por categoria estável', () => {
  assert.deepEqual(transactionDateHeading('2026-12-14'), { label: '14 de dezembro de 2026', weekday: 'segunda-feira' });
  assert.equal(transactionDateHeading('2024-02-29').weekday, 'quinta-feira');
  assert.equal(transactionDateHeading('invalid').label, 'invalid');
  const item = { type: 'expense', categoryId: 'category-home' };
  assert.equal(transactionCategoryIcon(item), 'home-outline');
  assert.equal(transactionCategoryIcon({ ...item, transferId: 'pair' }), 'swap-horizontal-outline');
  assert.equal(transactionCategoryIcon({ ...item, cardPaymentId: 'payment' }), 'card-outline');
  assert.equal(transactionCategoryIcon({ ...item, debtPaymentId: 'payment' }), 'receipt-outline');
  assert.equal(transactionCategoryIcon({ ...item, categoryId: '__proto__' }), 'arrow-down-outline');
  assert.equal(transactionCategoryIcon({ ...item, categoryId: 'user-category', type: 'income' }), 'arrow-up-outline');
});

const { transactionFilterChoices } = require('../src/presentation/models/transactionList');
test('UX10 lançamentos: seletores compactos preservam IDs, filtro geral e seleção inativa existente', () => {
  const items = Object.freeze([{ id: 'a', name: 'Alimentação', isActive: true }, { id: 'b', name: 'Antiga', isActive: false }].map(Object.freeze));
  assert.deepEqual(transactionFilterChoices(items, null, false), [{ id: '', name: 'Todas' }, { id: 'a', name: 'Alimentação' }]);
  assert.deepEqual(transactionFilterChoices(items, 'b', false), transactionFilterChoices(items, null, true));
  assert.deepEqual(transactionFilterChoices(items, null, true)[2], { id: 'b', name: 'Antiga (inativa)' });
  assert.deepEqual(transactionFilterChoices([], null, true), [{ id: '', name: 'Todas' }]);
});

const { transactionQuickFilterRows } = require('../src/presentation/models/transactionList');
test('UX10 lançamentos: filtros rápidos ocupam duas linhas no mobile e se redistribuem sem perder opções', () => {
  const expected = ['all', 'pending', 'paid', 'income', 'expense'];
  assert.deepEqual(transactionQuickFilterRows(361, 1), [['all', 'pending', 'paid'], ['income', 'expense']]);
  assert.deepEqual(transactionQuickFilterRows(288, 1), [['all', 'pending'], ['paid'], ['income', 'expense']]);
  assert.deepEqual(transactionQuickFilterRows(361, 2), expected.map(filter => [filter]));
  for (const width of [0, 160, 240, 288, 348, 361, 500, 900, NaN]) {
    for (const scale of [0.85, 1, 1.25, 1.5, 2, 3, NaN]) {
      const rows = transactionQuickFilterRows(width, scale);
      assert.deepEqual(rows.flat(), expected);
      assert.ok(rows.every(row => row.length > 0 && row.length <= 3));
    }
  }
});

const { suggestEntryAccount, suggestedEntryStatus } = require('../src/presentation/models/transactionList');
test('UX10M3: conta padrão somente quando ativa e inequívoca; preserva seleção explícita', () => {
  const a = { id: 'a', isDefault: true, isActive: true };
  const b = { id: 'b', isDefault: false, isActive: true };
  const c = { id: 'c', isDefault: true, isActive: false };
  assert.equal(suggestEntryAccount('', [a,b,c]), 'a');
  assert.equal(suggestEntryAccount('b', [a,b,c]), 'b');
  assert.equal(suggestEntryAccount('c', [a,b,c]), 'a');
  assert.equal(suggestEntryAccount('', [a, {...b,isDefault:true}]), '');
  assert.equal(suggestEntryAccount('', [b,c]), 'b');
  assert.equal(suggestEntryAccount('', [c]), '');
  assert.equal(suggestEntryAccount('', [b,{...a,isDefault:false}]), '');
});
test('UX10M3: sugere pendência em data futura sem confirmar automaticamente data passada', () => {
  const today='2026-12-14';
  assert.equal(suggestedEntryStatus('paid','2026-12-15',today), 'pending');
  assert.equal(suggestedEntryStatus('pending','2026-12-15',today), 'pending');
  assert.equal(suggestedEntryStatus('pending','2026-12-13',today), 'pending');
  assert.equal(suggestedEntryStatus('paid',today,today), 'paid');
});

test('UX10M4: categoria sugerida somente por descrição inequívoca, registro pago e classificação disponível',()=>{
 const {suggestHistoricalCategory}=require('../src/presentation/models/transactionList');
 const paid={description:'Farmácia',type:'expense',categoryId:'a',status:'paid',date:'2026-12-01'};const eligible=[{id:'a'},{id:'b'}], today='2026-12-14';
 const suggest=(items,desc=' farmacia ',options=eligible)=>suggestHistoricalCategory(desc,'expense',items,options,today);
 assert.equal(suggest([paid]),'a');assert.equal(suggest([paid,{...paid,categoryId:'b'}]),undefined);assert.equal(suggest([paid],'Farm'),undefined);assert.equal(suggest([paid],'Farmácia',[{id:'b'}]),undefined);
 for(const changes of [{status:'pending'},{date:'2026-12-15'},{transferId:'transfer'},{type:'income'}])assert.equal(suggest([{...paid,...changes}]),undefined);
});
