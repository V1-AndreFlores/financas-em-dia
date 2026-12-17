const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { accountFormType, summarizeAccountPositions, accountLimitDisplay, cardLimitDisplay, previewCardPurchase } = require('../src/presentation/models/accountCardPresentation');
const { calculateAccountBalances } = require('../src/domain/services/financialBalance');
const { calculateCardInvoices } = require('../src/domain/services/creditCardPurchases');

test('UX contas: saldo ativo líquido inclui negativos, exclui limites, benefícios e contas inativas; abertura futura sinalizada', () => {
  const accounts = Object.freeze([
    { id: 'a', type: 'checking', isActive: true, initialBalanceInCents: -5000, overdraftLimitInCents: 10000, initialBalanceDate: '2026-12-01' },
    { id: 'b', type: 'digital', isActive: true, initialBalanceInCents: 20000, initialBalanceDate: '2026-12-01' },
    { id: 'c', type: 'benefit', isActive: true, initialBalanceInCents: 3000, initialBalanceDate: '2026-12-01' },
    { id: 'd', type: 'digital', isActive: false, initialBalanceInCents: 500000, initialBalanceDate: '2026-12-01' },
    { id: 'e', type: 'digital', isActive: true, initialBalanceInCents: 9000, initialBalanceDate: '2027-01-01' },
  ].map(Object.freeze));
  const balances = new Map(calculateAccountBalances(accounts, [], '2026-12-15').map(item => [item.accountId, item]));
  assert.deepEqual(summarizeAccountPositions(accounts, balances), { bankBalanceInCents: 15000, benefitsInCents: 3000, unknownCount: 1 });
  assert.deepEqual(summarizeAccountPositions([], new Map()), { bankBalanceInCents: 0, benefitsInCents: 0, unknownCount: 0 });
});
test('UX cartões: gráfico proporcional, limite excedido, limite zero e cartão inativo', () => {
  assert.deepEqual(cardLimitDisplay(10000, 2500, true), { percent: 25, available: 7500, exceeded: 0 });
  assert.deepEqual(cardLimitDisplay(10000, 12000, true), { percent: 100, available: 0, exceeded: 2000 });
  assert.deepEqual(cardLimitDisplay(0, 0, true), { percent: 0, available: 0, exceeded: 0 });
  assert.deepEqual(cardLimitDisplay(0, 1, true), { percent: 100, available: 0, exceeded: 1 });
  assert.deepEqual(cardLimitDisplay(10000, 2500, false), { percent: 25, available: 0, exceeded: 0 });
});
test('UX compras: prévia de centavos e vencimentos confere com faturas reais, sem alterar registros', () => {
  const card = Object.freeze({ id: 'c', closingDay: 31, dueDay: 10 });
  const purchase = Object.freeze({ id: 'p', cardId: 'c', purchaseDate: '2026-12-31', amountInCents: 10000, installments: 3, description: 'Compra', categoryId: 'x' });
  const preview = previewCardPurchase(card, purchase.amountInCents, '3', purchase.purchaseDate);
  const invoices = calculateCardInvoices([card], [purchase]);
  const amounts = invoices.flatMap(invoice => invoice.items.map(item => item.amountInCents));
  assert.deepEqual(preview, { installments: 3, minimumInCents: Math.min(...amounts), maximumInCents: Math.max(...amounts), firstDueDate: invoices[0].dueDate, lastDueDate: invoices.at(-1).dueDate });
  assert.equal(amounts.reduce((a, b) => a + b, 0), purchase.amountInCents);
  assert.equal(preview.firstDueDate, '2027-02-10');
  assert.equal(preview.lastDueDate, '2027-04-10');
  assert.deepEqual(previewCardPurchase(card, 100, '1', '2026-12-30'), { installments: 1, minimumInCents: 100, maximumInCents: 100, firstDueDate: '2027-01-10', lastDueDate: '2027-01-10' });
});
test('UX compras: prévia rejeita campos incompletos, valores inválidos e datas fora do intervalo', () => {
  const card = { closingDay: 20, dueDay: 10 };
  for (const [amount, count, date] of [[100, '', '2026-12-01'], [100, '0', '2026-12-01'], [1000, '361', '2026-12-01'], [1, '2', '2026-12-01'], [1.5, '1', '2026-12-01'], [100, '2.5', '2026-12-01'], [100, '1', null], [100, '1', '2026-02-30'], [100, '1', '9999-12-31']]) {
    assert.equal(previewCardPurchase(card, amount, count, date), null);
  }
});

test('UX10M7: cadastro sem seletor mantém tipos anteriores, conta comum aceita limite e carteira de benefícios continua separada', () => {
  const { planAccountSave, supportsOverdraft } = require('../src/domain/services/accountManagement');
  const base = { id: 'new', name: 'Nova conta', initialBalanceInCents: -400, initialBalanceDate: '2026-12-15', isDefault: false, isActive: true, createdAt: '2026-12-15T12:00:00Z', updatedAt: '2026-12-15T12:00:00Z' };
  const ordinary = { ...base, type: accountFormType(null), overdraftLimitInCents: 5000 };
  assert.equal(ordinary.type, 'digital');
  assert.equal(supportsOverdraft(ordinary.type), true);
  assert.deepEqual(planAccountSave([], [], ordinary), [{...ordinary,isDefault:true}]);
  const benefit = { ...base, id: 'benefit', name: 'Vale', type: accountFormType(null, true), initialBalanceInCents: 1000 };
  assert.equal(benefit.type, 'benefit');
  assert.equal(supportsOverdraft(benefit.type), false);
  assert.deepEqual(planAccountSave([ordinary], [], benefit), [{...ordinary,isDefault:true}, benefit]);
  const balances = new Map(calculateAccountBalances([ordinary, benefit], [], '2026-12-15').map(item => [item.accountId, item]));
  assert.deepEqual(summarizeAccountPositions([ordinary, benefit], balances), { bankBalanceInCents: -400, benefitsInCents: 1000, unknownCount: 0 });
  for (const type of ['checking', 'digital', 'cash', 'savings', 'benefit']) {
    const existing = { ...base, type };
    assert.equal(accountFormType(existing), type);
    assert.equal(accountFormType(existing, true), type);
    const edited = { ...existing, name: 'Editada', type: accountFormType(existing) };
    assert.deepEqual(planAccountSave([existing], [], edited), [{...edited,isDefault:type !== 'benefit'}]);
  }
});

test('UX10M8: utilização do limite acompanha saldo atual, não o previsto, e mantém valores em centavos', () => {
  const account = { id: 'a', type: 'digital', isActive: true, initialBalanceInCents: -12000, initialBalanceDate: '2026-12-01', overdraftLimitInCents: 50000 };
  const movements = [{ accountId: 'a', type: 'expense', status: 'pending', date: '2026-12-15', amountInCents: 20000 }];
  const [balance] = calculateAccountBalances([account], movements, '2026-12-15');
  assert.equal(balance.projectedBalanceInCents, -32000);
  assert.deepEqual(accountLimitDisplay(balance), { total: 50000, used: 12000, available: 38000, percent: 24, exceeded: 0 });
  const [paid] = calculateAccountBalances([account], [{ ...movements[0], status: 'paid' }], '2026-12-15');
  assert.deepEqual(accountLimitDisplay(paid), { total: 50000, used: 32000, available: 18000, percent: 64, exceeded: 0 });
  const [positive] = calculateAccountBalances([{ ...account, initialBalanceInCents: 275000 }], [], '2026-12-15');
  assert.deepEqual(accountLimitDisplay(positive), { total: 50000, used: 0, available: 50000, percent: 0, exceeded: 0 });
});

test('UX10M8: limite atingido ou excedido não gera disponibilidade negativa nem barra acima de 100%', () => {
  const account = { id: 'a', type: 'digital', isActive: true, initialBalanceInCents: -50000, initialBalanceDate: '2026-12-01', overdraftLimitInCents: 50000 };
  const [full] = calculateAccountBalances([account], [], '2026-12-15');
  assert.deepEqual(accountLimitDisplay(full), { total: 50000, used: 50000, available: 0, percent: 100, exceeded: 0 });
  const [exceeded] = calculateAccountBalances([{ ...account, initialBalanceInCents: -65000 }], [], '2026-12-15');
  assert.deepEqual(accountLimitDisplay(exceeded), { total: 50000, used: 50000, available: 0, percent: 100, exceeded: 15000 });
});

test('UX10M8: limite zero, conta desativada e abertura futura não inventam disponibilidade', () => {
  const account = { id: 'a', type: 'digital', isActive: true, initialBalanceInCents: -12000, initialBalanceDate: '2026-12-01', overdraftLimitInCents: 50000 };
  const [zero] = calculateAccountBalances([{ ...account, overdraftLimitInCents: 0 }], [], '2026-12-15');
  assert.deepEqual(accountLimitDisplay(zero), { total: 0, used: 0, available: 0, percent: null, exceeded: 0 });
  const [inactive] = calculateAccountBalances([{ ...account, isActive: false }], [], '2026-12-15');
  assert.deepEqual(accountLimitDisplay(inactive), { total: 50000, used: 12000, available: 0, percent: 24, exceeded: 0 });
  const [future] = calculateAccountBalances([account], [], '2026-11-30');
  assert.deepEqual(accountLimitDisplay(future), { total: 50000, used: null, available: null, percent: null, exceeded: 0 });
});


test('UX10M9: edição de nome e limite preserva abertura, identidade, tipo, histórico e estado', () => {
  const {accountDetailsDraft} = require('../src/presentation/models/accountCardPresentation');
  const account = Object.freeze({id:'a',name:'Conta',type:'digital',initialBalanceInCents:-12000,initialBalanceDate:'2026-01-01',overdraftLimitInCents:50000,isActive:true,isDefault:true,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',balanceAdjustments:Object.freeze([])});
  const now = '2026-12-15T12:00:00Z';
  const edited = accountDetailsDraft(account,' Nova ',60000,now);
  assert.deepEqual(edited,{...account,name:'Nova',overdraftLimitInCents:60000,updatedAt:now});
  const removed = accountDetailsDraft(account,'Conta',0,now);
  assert.equal(removed.overdraftLimitInCents,undefined);
  assert.equal(removed.balanceAdjustments,account.balanceAdjustments);
  assert.equal(accountDetailsDraft({...account,type:'benefit'},'Vale',50000,now).overdraftLimitInCents,undefined);
});

test('UX10M10: três colunas mantêm fonte comum ajustada à largura real dos valores de contas e cartões', () => {
  const { limitMetricsLayout } = require('../src/presentation/models/accountCardPresentation');
  // Simulated measurements at the base font size: e.g. R$ 15.000,00, R$ 2.750,00, R$ 12.250,00.
  const measured = Object.freeze([92, 80, 92]);
  const compact = limitMetricsLayout(300, 1, measured);
  assert.deepEqual(compact, { horizontal: true, fontSize: 13.5 });
  const availablePerColumn = (300 - 16) / 3 - 9 - 2;
  assert.ok(Math.max(...measured) * compact.fontSize / 15 <= availablePerColumn);
  assert.deepEqual(limitMetricsLayout(360, 1, measured), { horizontal: true, fontSize: 15 });
  assert.deepEqual(limitMetricsLayout(300, 1, [60, 44, 60]), { horizontal: true, fontSize: 15 });
  assert.deepEqual(measured, [92, 80, 92]);
});

test('UX10M10: espaço estreito, valores extensos e fonte ampliada empilham as métricas sem reduzir abaixo de 12sp', () => {
  const { limitMetricsLayout } = require('../src/presentation/models/accountCardPresentation');
  assert.deepEqual(limitMetricsLayout(240, 1, [92, 80, 92]), { horizontal: false, fontSize: 15 });
  assert.deepEqual(limitMetricsLayout(300, 1, [140, 80, 140]), { horizontal: false, fontSize: 15 });
  assert.deepEqual(limitMetricsLayout(300, 1.5, [138, 120, 138]), { horizontal: false, fontSize: 15 });
  assert.deepEqual(limitMetricsLayout(120, 2, [300, 80, 280]), { horizontal: false, fontSize: 12 });
});

test('UX10M10: medições iniciais ou inválidas mantêm apresentação segura até existir largura válida', () => {
  const { limitMetricsLayout } = require('../src/presentation/models/accountCardPresentation');
  for (const [width, fontScale, values] of [[0, 1, [92, 80, 92]], [300, 1, [92, null, 92]], [300, 1, [0, 80, 92]], [300, 1, [92, NaN, 92]], [300, 1, [92]], [300, 0, [92, 80, 92]]]) {
    assert.deepEqual(limitMetricsLayout(width, fontScale, values), { horizontal: false, fontSize: 15 });
  }
});

test('UX10M12: listagem de contas separa benefícios legados, mantém inativas acessíveis e não altera cadastros', () => {
  const {partitionAccountsForManagement} = require('../src/presentation/models/accountCardPresentation');
  const accounts = Object.freeze([
    {id:'bank',type:'digital',isActive:true}, {id:'old',type:'checking',isActive:false},
    {id:'vale',type:'benefit',isActive:true}, {id:'old-vale',type:'benefit',isActive:false},
  ].map(Object.freeze));
  const hidden = partitionAccountsForManagement(accounts,false);
  assert.deepEqual(hidden.ordinary.map(a=>a.id),['bank']);
  assert.deepEqual(hidden.legacyBenefits.map(a=>a.id),['vale','old-vale']);
  assert.equal(hidden.hasInactive,true);
  assert.deepEqual(partitionAccountsForManagement(accounts,true).ordinary.map(a=>a.id),['bank','old']);
  assert.equal(partitionAccountsForManagement(accounts.filter(a=>a.type==='benefit'),true).hasInactive,false);
  assert.equal(hidden.legacyBenefits[0],accounts[2]);
  assert.equal(accountFormType(null),'digital');
  assert.equal(accountFormType(accounts[2]),'benefit');
});

test('UX10M16: instalação nova mantém somente a conta principal, selecionada no primeiro lançamento', () => {
  const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
  const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
  const { suggestEntryAccount } = require('../src/presentation/models/transactionList');
  const snapshot = createInitialSnapshot();
  assert.equal(snapshot.accounts.length, 1);
  const [main] = snapshot.accounts;
  assert.equal(main.id, 'account-main');
  assert.equal(main.name, 'Conta principal');
  assert.equal(main.initialBalanceInCents, 0);
  assert.equal(main.isActive, true);
  assert.equal(main.isDefault, true);
  assert.equal(suggestEntryAccount('', snapshot.accounts), main.id);
  assert.deepEqual(normalizeAppSnapshot(null), snapshot);
  assert.deepEqual(normalizeAppSnapshot({...snapshot, accounts: []}).accounts, []);
});

test('UX10M16: limite editável em todos os tipos comuns, persistido e recuperado sem mudar tipo ou saldo', () => {
  const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
  const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
  const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
  const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
  const { supportsOverdraft, planAccountSave } = require('../src/domain/services/accountManagement');
  const { accountDetailsDraft } = require('../src/presentation/models/accountCardPresentation');
  const snapshot = createInitialSnapshot();
  for (const type of ['checking', 'digital', 'cash', 'savings']) {
    const original = {...snapshot.accounts[0], type, initialBalanceInCents: -12000};
    assert.equal(supportsOverdraft(type), true);
    const edited = accountDetailsDraft(original, 'Editada', 50000, '2026-12-15T12:00:00Z');
    const accounts = planAccountSave([original], [], edited);
    assert.equal(edited.type, type);
    assert.equal(edited.initialBalanceInCents, original.initialBalanceInCents);
    assert.equal(edited.initialBalanceDate, original.initialBalanceDate);
    const saved = {...snapshot, accounts};
    assert.deepEqual(normalizeAppSnapshot(saved), saved);
    assert.deepEqual(validateRecoveryBackup(createRecoveryBackup(saved)).snapshot, saved);
    const [balance] = calculateAccountBalances(accounts, [], '2026-12-15');
    assert.deepEqual(accountLimitDisplay(balance), {total:50000, used:12000, available:38000, percent:24, exceeded:0});
    const cleared = accountDetailsDraft(edited, edited.name, 0, edited.updatedAt);
    assert.equal(cleared.overdraftLimitInCents, undefined);
    assert.deepEqual(planAccountSave(accounts, [], cleared), [cleared]);
  }
  const benefit = {...snapshot.accounts[0], type:'benefit'};
  assert.equal(supportsOverdraft('benefit'), false);
  assert.throws(() => planAccountSave([benefit], [], {...benefit, overdraftLimitInCents:100}));
});

test('UX10M16: atualização e backup preservam contas legadas com vínculos e nomes editados', async () => {
  const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
  const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
  const { createRecoveryBackup, restoreRecoverySnapshot } = require('../src/domain/services/dataMaintenance');
  const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
  const { encryptPortableBackup, decryptPortableBackup } = require('../src/infrastructure/backup/portableBackup.web');
  const { createSingleTransaction } = require('../src/shared/utils/transactionSeries');
  const seed = createInitialSnapshot();
  const accounts = [{...seed.accounts[0], name:'Banco A'}, {...seed.accounts[0],id:'account-cash',name:'Banco B',type:'cash',isDefault:false,initialBalanceInCents:-5000}];
  const transactions = [createSingleTransaction({type:'expense',description:'Teste',amountInCents:100,date:'2026-12-15',accountId:'account-cash',categoryId:'category-home',status:'paid'})];
  const legacy = {...seed,accounts,transactions};
  const persisted = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(persisted(normalizeAppSnapshot(legacy)), persisted(legacy));
  assert.deepEqual(persisted(validateRecoveryBackup(createRecoveryBackup(legacy)).snapshot), persisted(legacy));
  const updated = {...legacy,accounts:[accounts[0],{...accounts[1],overdraftLimitInCents:10000}]};
  const encrypted = await encryptPortableBackup(createRecoveryBackup(updated));
  const decoded = await decryptPortableBackup(encrypted.content,encrypted.recoveryKey);
  assert.deepEqual(JSON.parse(JSON.stringify(restoreRecoverySnapshot(decoded,seed))),JSON.parse(JSON.stringify(updated)));
});
