const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,filename);
const {summarizeIncomeDetails,findIncomeReceiptMatches} = require('../src/domain/services/incomeReview');
const {copyIncomeMonth,withIncomeTransactions} = require('../src/domain/services/incomeManagement');
const {createInitialSnapshot} = require('../src/infrastructure/seed/createInitialSnapshot');
const {buildHousingCapacityBasis} = require('../src/domain/services/housingCapacity');
const now='2026-12-01T12:00:00Z';
const base=createInitialSnapshot();
const bank={...base.accounts[0],id:'bank',type:'checking',initialBalanceDate:'2026-01-01'};
const receipt=(id,amountInCents,status='pending',changes={})=>({id,kind:'salary',description:id,accountId:'bank',date:'2026-12-15',amountInCents,status,...changes});
const salary={id:'salary',source:'Empresa',month:'2026-12',grossInCents:700000,deductions:{inss:50000,irrf:30000,payroll:120000,other:0},receipts:[receipt('a',300000,'recordOnly'),receipt('b',200000,'paid'),receipt('va',50000,'pending',{kind:'benefit',accountId:'va'})],createdAt:now,updatedAt:now};
const extra={...salary,id:'extra',grossInCents:100000,deductions:{inss:0,irrf:0,payroll:0,other:0},complement:{kind:'bonus',reference:'2026'},receipts:[receipt('bonus',100000)]};
const transaction={...receipt('manual',300000,'paid'),type:'income',categoryId:'category-salary',createdAt:now,updatedAt:now};

test('UX renda: líquido por competência, benefícios, caixa e registros informativos separados',()=>{
  assert.deepEqual(summarizeIncomeDetails([salary,extra]),{salaryNet:500000,complementaryNet:100000,benefits:50000,received:200000,pending:100000,recordOnly:300000});
  assert.deepEqual(summarizeIncomeDetails([]),{salaryNet:0,complementaryNet:0,benefits:0,received:0,pending:0,recordOnly:0});
});
test('UX renda: revisão localiza coincidência exata e não inclui transferências, despesas ou a própria composição',()=>{
  const p=salary.receipts[0];
  const other={...salary,id:'other',receipts:[receipt('other-r',300000,'pending'),receipt('info',300000,'recordOnly')]};
  const list=[transaction,{...transaction,id:'expense',type:'expense'},{...transaction,id:'transfer',transferId:'pair'},{...transaction,id:'date',date:'2026-12-16'},{...transaction,id:'account',accountId:'other'},{...transaction,id:'amount',amountInCents:300001}];
  const before=JSON.stringify([list,salary,other]);
  assert.deepEqual(findIncomeReceiptMatches(p,salary.id,list,[salary,other]).map(x=>x.id),['manual','other-r']);
  assert.deepEqual(findIncomeReceiptMatches({...p,amountInCents:0},salary.id,list,[salary,other]),[]);
  assert.equal(JSON.stringify([list,salary,other]),before);
});
test('UX renda: cópia informativa não gera crédito duplicado, conserva descontos e mantém outras previsões',()=>{
  let i=0;const copy=copyIncomeMonth(salary,'copy',()=>`copy-${++i}`,now);
  assert.equal(copy.month,'2027-01');assert.deepEqual(copy.receipts.map(p=>p.status),['recordOnly','pending','pending']);
  assert.deepEqual(copy.deductions,salary.deductions);
  const cash=withIncomeTransactions([], [copy]);assert.equal(cash.length,2);assert.ok(cash.every(p=>p.status==='pending'));
});
test('UX renda: holerite informativo preserva renda bruta e desconto de folha para capacidade habitacional sem criar caixa',()=>{
  const records=[{...salary,receipts:salary.receipts.map(p=>({...p,status:'recordOnly'}))},extra];
  const data={...base,accounts:[bank],transactions:[transaction],incomeRecords:records};
  const result=buildHousingCapacityBasis(data,'2026-12-20',1,'2026-12');
  assert.equal(result.gross,700000);assert.equal(result.net,500000);assert.equal(result.payrollDeductions,120000);
  assert.equal(withIncomeTransactions([transaction],records).length,2);
});
