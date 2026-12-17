// Benchmark local, determinístico, sem carregar cadastros reais ou consumir builds.
const { performance } = require('node:perf_hooks');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText, filename);

const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { buildDailyFinancialProjection } = require('../src/domain/services/dailyFinancialProjection');
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { renderStatementPdf } = require('../src/infrastructure/reports/statementPdf');
const { STATEMENT_SECTIONS } = require('../src/domain/services/statementExport');
const { addDaysToIso } = require('../src/shared/utils/date');

const asOf='2026-12-16', now=asOf+'T12:00:00.000Z', horizon=addDaysToIso(asOf,90);
const sections=STATEMENT_SECTIONS.map(s=>s.id);
const options={start:'2026-01-01',end:asOf,asOf,financialMonthStartDay:15,projectionCycles:12,publicOnly:true,followup:{days:90,generatedAt:now,appVersion:'1.1.6'}};
function createData(count) {
  const data=createInitialSnapshot();
  data.accounts=Array.from({length:5},(_,i)=>({...data.accounts[0],id:'account-'+i,name:'Conta '+i,initialBalanceInCents:150000,overdraftLimitInCents:100000,isDefault:i===0}));
  data.transactions=Array.from({length:count},(_,i)=>{
    const date=addDaysToIso('2026-01-01',i%440), pending=date>asOf||i%19===0;
    return {id:'movement-'+i,description:'Registro fictício '+i,type:i%5===0?'income':'expense',amountInCents:1000+i%9000,date,accountId:data.accounts[i%5].id,categoryId:i%5===0?'category-salary':'category-home',entryMode:'single',status:pending?'pending':'paid',createdAt:now,updatedAt:now,...(pending&&i%11===0?{estimatedAmount:true}:{})};
  });
  data.creditCards=Array.from({length:3},(_,i)=>({id:'card-'+i,name:'Cartão '+i,controlMode:'invoice',limitInCents:200000,closingDay:10,dueDay:20,isActive:true,createdAt:now,updatedAt:now}));
  data.creditCardPurchases=data.creditCards.map((card,i)=>({id:'invoice-'+i,cardId:card.id,categoryId:'category-other',description:'Fatura fictícia',amountInCents:30000+i*10000,purchaseDate:'2026-12-10',installments:1,consolidatedInvoice:{closingDate:'2026-12-10',dueDate:'2026-12-20'},createdAt:now,updatedAt:now}));
  data.debts=[{id:'debt',creditor:'Credor fictício',description:'Dívida',kind:'personal',reportedBalanceInCents:200000,balanceDate:asOf,nextDueDate:'2027-01-15',remainingInstallments:12,installmentAmountInCents:10000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now}];
  return data;
}
function measure(count) {
  const data=createData(count), before=JSON.stringify(data), durations=[];
  let bytes=0,pages=0;
  for(let i=0;i<4;i++){
    const start=performance.now(), projection=buildDailyFinancialProjection(data,asOf,horizon), projected=performance.now();
    const report=buildFinancialStatement(data,options), modeled=performance.now();
    const pdf=renderStatementPdf(report,sections,'followup'), finished=performance.now();
    assert.equal(report.tables.find(t=>t.id==='followup-daily').rows.at(-1)[5],projection.finalBalance);
    assert.equal(JSON.stringify(data),before);
    if(i>0)durations.push([projected-start,modeled-projected,finished-modeled]);
    bytes=Buffer.byteLength(pdf);pages=Number(pdf.match(/\/Count (\d+)/)[1]);
  }
  const median=index=>Math.round(durations.map(row=>row[index]).sort((a,b)=>a-b)[1]);
  return {registros:count,projecao90dMs:median(0),modeloRelatorioMs:median(1),pdfMs:median(2),paginas:pages,bytes};
}
console.log(JSON.stringify({node:process.version,referencia:asOf,horizonteDias:90,amostras:3,resultados:[500,3000,10000].map(measure)},null,2));
