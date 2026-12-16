const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {validateGoals,planGoalOperation,buildGoalProgress}=require('../src/domain/services/goalManagement');
const {createInitialSnapshot}=require('../src/infrastructure/seed/createInitialSnapshot');
const {createRecoveryBackup,clearFinancialTransactions}=require('../src/domain/services/dataMaintenance');
const {validateRecoveryBackup}=require('../src/infrastructure/seed/validateRecoveryBackup');
const {buildFinancialStatement}=require('../src/domain/services/financialStatement');
const {selectStatementTables}=require('../src/domain/services/statementExport');
const {renderStatementPdf}=require('../src/infrastructure/reports/statementPdf');
const {buildFinancialPlan}=require('../src/domain/services/financialPlanning');
const {todayIsoDate}=require('../src/shared/utils/date');
const base=createInitialSnapshot(), today='2026-12-13';
const clone=x=>JSON.parse(JSON.stringify(x));
const draft=(extra={})=>({id:'goal-internal',name:'Imóvel',kind:'home',startDate:'2026-11-01',deadline:'2027-03-13',targetInCents:100001,monthlyInCents:20000,...extra});
const event=(id,amountInCents,date='2026-12-01',kind='deposit')=>({id,amountInCents,date,kind});
const goal=(contributions=[],extra={})=>({...draft(extra),contributions});
const run=(goals,op)=>planGoalOperation(goals,op,today);
test('metas: cadastro, edição, múltiplos objetivos e exclusão preservam identidade e contribuições',()=>{
  const first=run([],{type:'save',draft:draft()});
  const second=run(first,{type:'save',draft:draft({id:'g2',kind:'emergency',name:'Reserva'})});
  const paid=run(second,{type:'contribute',id:'goal-internal',event:event('e',50000)});
  const edited=run(paid,{type:'save',draft:draft({targetInCents:120000})});
  assert.equal(edited[0].contributions[0].amountInCents,50000);assert.equal(edited[0].targetInCents,120000);assert.deepEqual(edited[1],second[1]);assert.equal(first[0].contributions.length,0);
  assert.deepEqual(run(edited,{type:'delete',id:'g2'}),[edited[0]]);
});
test('metas: aportes, retiradas, saldo por data, conclusão e reabertura preservam demais objetivos',()=>{
  const g=goal([event('e1',100001),event('e2',25000,'2026-12-10','withdrawal')]);
  assert.equal(buildGoalProgress([g],'2026-12-05')[0].status,'completed');
  const p=buildGoalProgress([g],today)[0];assert.equal(p.accumulated,75001);assert.equal(p.remaining,25000);assert.equal(p.status,'active');
  const next=run([g],{type:'removeContribution',id:g.id,eventId:'e2'});assert.equal(buildGoalProgress(next,today)[0].status,'completed');
  assert.throws(()=>run([g],{type:'removeContribution',id:g.id,eventId:'e1'}));
  assert.equal(buildGoalProgress([g],'2026-10-01').length,0);
});
test('metas: estimativas mensais em centavos, meses curtos e prazos vencidos sem rendimento',()=>{
  const p=buildGoalProgress([goal([event('e',1)])],today)[0];assert.equal(p.requiredMonthly,33334);assert.equal(p.projectedMonths,5);assert.equal(p.projectedDate,'2027-05-13');
  const leap=buildGoalProgress([goal([],{deadline:'2028-02-29',monthlyInCents:100001})],'2028-01-31')[0];assert.equal(leap.requiredMonthly,100001);assert.equal(leap.projectedDate,'2028-02-29');
  const overdue=buildGoalProgress([goal([],{deadline:'2026-12-12',monthlyInCents:0})],today)[0];assert.equal(overdue.status,'overdue');assert.equal(overdue.requiredMonthly,null);assert.equal(overdue.projectedDate,null);
  assert.equal(buildGoalProgress([goal([],{deadline:null,monthlyInCents:1})],today)[0].projectedDate,null);
});
test('metas: rejeita saldo negativo histórico, duplicidades, datas futuras, valores fracionários e campos extras',()=>{
  for(const x of [goal([],{targetInCents:0}),goal([],{kind:'invalid'}),goal([],{monthlyInCents:1.2}),goal([],{deadline:'2026-10-01'}),goal([],{name:' '}),{...goal(),extra:'x'},goal([event('e',1,'2026-10-01')]),goal([event('e',1,'2026-12-01','withdrawal'),event('e2',5,'2026-12-02')])])assert.throws(()=>validateGoals([x]));
  assert.throws(()=>validateGoals([goal(),goal()]));assert.throws(()=>validateGoals([goal([event('e',1)]),goal([event('e',2)],{id:'g2'})]));
  assert.throws(()=>run([],{type:'save',draft:draft({startDate:'2027-01-01'})}));assert.throws(()=>run([goal()],{type:'contribute',id:'goal-internal',event:event('e',1,'2026-12-14')}));
  assert.throws(()=>run([goal()],{type:'save',draft:draft({startDate:'2026-11-02'})}));
});
test('metas: backup anterior e novo, limpeza, integridade e ausência de movimentação bancária',()=>{
  const snapshot={...base,goals:[goal([event('e',50000)])]};
  assert.deepEqual(validateRecoveryBackup(createRecoveryBackup(snapshot)).snapshot.goals,snapshot.goals);
  assert.equal(validateRecoveryBackup(createRecoveryBackup(base)).snapshot.goals,undefined);
  assert.equal(clearFinancialTransactions(snapshot).goals,undefined);
  assert.throws(()=>validateRecoveryBackup(createRecoveryBackup({...snapshot,goals:[goal([event('e',0)])]})));
  assert.deepEqual(buildFinancialPlan(snapshot,today,1,3),buildFinancialPlan(base,today,1,3));
});
test('metas: modelo histórico mantém contribuições e posição independente, sem exportação na interface atual',()=>{
  const snapshot={...base,goals:[goal([event('e1',1000,'2026-11-05'),event('e2',3000),event('e3',1000,'2026-12-14')])]};
  const before=clone(snapshot),r=buildFinancialStatement(snapshot,{start:'2026-12-01',end:'2026-12-31',asOf:today,financialMonthStartDay:1,projectionCycles:3});
  const summary=r.tables.filter(t=>t.id==='goals');assert.equal(summary.length,1);assert.equal(summary[0].rows[0][5],4000);
  const tables=r.tables.filter(t=>t.section==='goals');assert.equal(tables.length,2);assert.equal(tables[1].rows.length,1);assert.equal(tables[1].rows[0][3],3000);
  assert.ok(!JSON.stringify(tables).includes('goal-internal'));assert.ok(!selectStatementTables(r,['summary'],'full').some(t=>t.section==='goals'));
  assert.throws(()=>renderStatementPdf(r,['goals'],'full'),/Selecione informações válidas/);assert.deepEqual(snapshot,before);
});
test('metas: persistência atômica, falha, revisão obsoleta, restauração e reset',async()=>{
  let persisted,fail=false;const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository'))return{appDataRepository:{async save(value){if(fail&&value.goals?.length)throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService'))return{notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return{securityService:{clearPin:async()=>{}}};return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');const {settingsReplaced}=require('../src/features/settings/settingsSlice');const {goalsReplaced}=require('../src/features/goals/goalsSlice');const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitGoal,captureRecoveryBackup,restoreExternalRecoveryBackup,replaceLocalData}=api;
  store.dispatch(accountsReplaced(base.accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));store.dispatch(appHydrated());
  const initial=store.getState().goals.items,op={type:'save',draft:draft({startDate:todayIsoDate(),deadline:null})};
  fail=true;await assert.rejects(commitGoal(op,initial));assert.equal(store.getState().goals.items,initial);assert.equal(persisted.goals,undefined);
  fail=false;await commitGoal(op,initial);await assert.rejects(commitGoal(op,initial));
  const current=store.getState().goals.items;store.dispatch(goalsReplaced([]));assert.equal(store.getState().goals.items,current);
  await commitGoal({type:'contribute',id:'goal-internal',event:event('e',2000,todayIsoDate())},current);assert.equal(persisted.goals[0].contributions[0].amountInCents,2000);assert.deepEqual(persisted.transactions,[]);
  const backup=captureRecoveryBackup();await replaceLocalData('transactions');assert.equal(persisted.goals,undefined);await restoreExternalRecoveryBackup(backup);assert.equal(persisted.goals[0].contributions.length,1);await replaceLocalData('factory');assert.equal(store.getState().goals.items.length,0);
});

test('UX10M5: valor já guardado cria meta e contribuição inicial juntas sem alterar caixa ou histórico',()=>{
  const draftValue=draft({startDate:today,deadline:null,kind:'other',monthlyInCents:0});
  const initial=event('initial',12345,today);
  const goals=run([],{type:'save',draft:draftValue,initialContribution:initial});
  assert.deepEqual(goals[0].contributions,[initial]);
  assert.equal(buildGoalProgress(goals,today)[0].accumulated,12345);
  assert.equal(buildGoalProgress(goals,'2026-12-12').length,0);
  const snapshot={...base,goals};
  assert.deepEqual(validateRecoveryBackup(createRecoveryBackup(snapshot)).snapshot.goals,goals);
  assert.deepEqual(buildFinancialPlan(snapshot,today,1,3),buildFinancialPlan(base,today,1,3));
  assert.throws(()=>run(goals,{type:'save',draft:draftValue,initialContribution:event('second',1,today)}));
  assert.throws(()=>run([],{type:'save',draft:draftValue,initialContribution:event('bad',1,today,'withdrawal')}));
  assert.throws(()=>run([],{type:'save',draft:draftValue,initialContribution:event('bad',1,'2026-12-14')}));
  assert.throws(()=>run([],{type:'save',draft:draftValue,initialContribution:event('bad',0,today)}));
  assert.deepEqual(run(goals,{type:'save',draft:{...draftValue,targetInCents:200000}})[0].contributions,[initial]);
});
