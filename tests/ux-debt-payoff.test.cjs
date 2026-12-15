const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText, filename);
const {planDebtOperation,validateDebts,debtPayoffOfferStatus,summarizeDebtPayoffs}=require('../src/domain/services/debtManagement');
const {confirmedPayoffAmounts}=require('../src/domain/services/debtSettlements');
const {debtOutstanding,debtInstallments,withDebtPaymentTransactions,summarizeDebtCommitments}=require('../src/domain/services/debtPayments');
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {createRecoveryBackup}=require('../src/domain/services/dataMaintenance');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const today='2026-12-15', now=today+'T12:00:00Z';
const loan={id:'loan',creditor:'Banco fictício',description:'Empréstimo',kind:'personal',reportedBalanceInCents:1000000,balanceDate:'2026-12-01',nextDueDate:'2026-12-20',remainingInstallments:10,installmentAmountInCents:100000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now};
const payroll={id:'payroll',creditor:'Banco B',description:'Consignado',kind:'payroll',reportedBalanceInCents:3000000,balanceDate:today,isPayrollDeducted:true,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now};
const open={...payroll,id:'open',creditor:'Credor C',description:'Dívida em aberto',kind:'other',reportedBalanceInCents:1000000,isPayrollDeducted:false};
const offer=(debt,amount,extra={})=>({amountInCents:amount,balanceInCents:debtOutstanding(debt,today),source:'serasa',recordedOn:today,...extra});
const plan=(items,op,accounts=[])=>planDebtOperation(items,op,today,accounts);
const addOffer=(items,debt,amount,extra={})=>plan(items,{type:'organize',id:debt.id,offer:offer(debt,amount,extra)});
const base=createInitialSnapshot();
const account={...base.accounts[0],id:'bank',type:'checking',isActive:true,initialBalanceDate:'2026-01-01'};

test('UX10M13: total de dívidas, menor estimativa e economia usam centavos, saldo sem proposta e validade inclusiva',()=>{
  let items=[loan,payroll,open];
  items=addOffer(items,payroll,2500000,{source:'bank'});
  items=addOffer(items,open,200000,{validUntil:today});
  assert.deepEqual(summarizeDebtPayoffs(items,today),{totalInCents:5000000,estimatedInCents:3700000,savingsInCents:1300000,archivedOpenCount:0});
  assert.equal(debtPayoffOfferStatus(items[2],today),'valid');
  assert.equal(debtPayoffOfferStatus(items[2],'2026-12-16'),'expired');
  assert.equal(summarizeDebtPayoffs(items,'2026-12-16').estimatedInCents,4500000);
  assert.deepEqual(withDebtPaymentTransactions([],items),[]);
  assert.deepEqual(summarizeDebtCommitments(items,today,'2026-12-31'),summarizeDebtCommitments([loan,payroll,open],today,'2026-12-31'));
});
test('UX10M13: propostas não se confundem com pagamentos; mudança de saldo invalida até confirmação, exclusão da proposta não exclui dívida',()=>{
  let items=addOffer([loan],loan,600000);
  const payment={id:'p',paymentDate:today,amountInCents:10000,principalReductionInCents:10000,installment:1,mode:'recordOnly',createdAt:now};
  items=plan(items,{type:'pay',id:loan.id,payment});
  assert.equal(debtPayoffOfferStatus(items[0],today),'outdated');
  assert.equal(summarizeDebtPayoffs(items,today).estimatedInCents,990000);
  items=addOffer(items,items[0],600000);
  assert.equal(debtPayoffOfferStatus(items[0],today),'valid');
  items=plan(items,{type:'organize',id:loan.id,offer:null});
  assert.equal(items[0].payoffOffer,undefined);
  assert.deepEqual(items[0].payments,[payment]);
});
test('UX10M13: arquivamento e reexibição preservam saldo, compromissos, pagamentos e total',()=>{
  const items=addOffer([loan],loan,750000);
  const archived=plan(items,{type:'organize',id:loan.id,archived:true});
  assert.equal(archived[0].archived,true);
  assert.equal(summarizeDebtPayoffs(archived,today).archivedOpenCount,1);
  assert.equal(summarizeDebtPayoffs(archived,today).estimatedInCents,750000);
  assert.deepEqual(debtInstallments(archived[0],today),debtInstallments(items[0],today));
  assert.deepEqual(summarizeDebtCommitments(archived,today,'2027-02-28'),summarizeDebtCommitments(items,today,'2027-02-28'));
  assert.equal(plan(archived,{type:'organize',id:loan.id,archived:false})[0].archived,false);
  assert.equal(items[0].archived,undefined);
});
test('UX10M13: cadastro de consignado sem parcelas, proposta e arquivo sobrevivem ao backup; rejeita dados inválidos',()=>{
  const saved=plan([],{type:'save',draft:{...payroll,payoffOffer:offer(payroll,2500000)}});
  const items=plan(saved,{type:'organize',id:payroll.id,archived:true});
  assert.equal(debtInstallments(items[0],today).length,0);
  assert.equal(summarizeDebtCommitments(items,today,'2027-01-31').directDueInCents,0);
  const snap={...base,debts:items};
  assert.deepEqual(validateRecoveryBackup(JSON.parse(JSON.stringify(createRecoveryBackup(snap)))).snapshot,snap);
  assert.deepEqual(validateDebts([loan]),[loan]);
  for(const change of [{amountInCents:0},{amountInCents:1000001},{amountInCents:0.5},{source:'bad'},{validUntil:'2026-02-30'},{recordedOn:'2026-12-16'},{balanceInCents:990000},{password:'x'}]) {
    assert.throws(()=>plan([loan],{type:'organize',id:loan.id,offer:{...offer(loan,600000),...change}}));
  }
  assert.throws(()=>validateDebts([{...loan,archived:'true'}]));
});
test('UX10M13: quitação confirmada registra apenas valor realmente pago e preserva histórico, correção reabre dívida',()=>{
  const items=addOffer([loan],loan,600000);
  const values=confirmedPayoffAmounts(debtOutstanding(items[0]),600000);
  assert.deepEqual(values,{amountInCents:600000,discountInCents:400000,chargesInCents:0,balanceAfterInCents:0});
  assert.deepEqual(confirmedPayoffAmounts(100,120),{amountInCents:120,discountInCents:0,chargesInCents:20,balanceAfterInCents:0});
  assert.throws(()=>confirmedPayoffAmounts(100,0));
  const settled=plan(items,{type:'settle',id:loan.id,settlement:{id:'s',kind:'payoff',date:today,...values,mode:'bank',accountId:'bank',createdAt:now}},[account]);
  assert.equal(summarizeDebtPayoffs(settled,today).totalInCents,0);
  assert.equal(withDebtPaymentTransactions([],settled).length,1);
  assert.equal(withDebtPaymentTransactions([],settled)[0].amountInCents,600000);
  assert.equal(debtInstallments(settled[0],today).length,0);
  assert.deepEqual(plan(settled,{type:'reverseSettlement',id:loan.id},[account]),items);
  const recorded=plan([payroll],{type:'settle',id:payroll.id,settlement:{id:'pay',kind:'payoff',date:today,...confirmedPayoffAmounts(3000000,2500000),mode:'recordOnly',createdAt:now}});
  assert.deepEqual(withDebtPaymentTransactions([],recorded),[]);
});
