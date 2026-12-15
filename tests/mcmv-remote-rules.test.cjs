const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { MCMV_RULES_URL, MCMV_MAX_JSON_BYTES, classifyMcmvIncome } = require('../src/domain/services/mcmvRules');
const { loadBundledMcmvRules } = require('../src/infrastructure/configuration/bundledMcmvRules');
const { downloadMcmvRules } = require('../src/infrastructure/configuration/mcmvRulesDownload');
const { createMcmvRulesService, MCMV_REFRESH_INTERVAL_MS, MCMV_CACHE_KEY } = require('../src/infrastructure/configuration/mcmvRulesService');
const day = new Date(2026,11,13,12).getTime();
const rules = (revision=1) => ({...loadBundledMcmvRules(), revision});
function response(text=JSON.stringify(rules()), changes={}) {
  const bytes = typeof text === 'string' ? Buffer.from(text) : text;
  return {status:200, url:MCMV_RULES_URL, redirected:false, headers:new Headers({'content-type':'application/json; charset=utf-8'}), body:new ReadableStream({start(c){ for(let i=0;i<bytes.length;i+=113) c.enqueue(bytes.subarray(i,i+113)); c.close(); }}), ...changes};
}
function fixture(initial=null) {
  const state={raw:initial, now:day, calls:0, writes:0, readFail:false, writeFail:false, remote:async()=>rules()};
  const deps={now:()=>state.now,readCache:async()=>{if(state.readFail) throw Error('read');return state.raw;},writeCache:async text=>{if(state.writeFail) throw Error('write');state.writes++;state.raw=text;},download:async()=>{state.calls++;return state.remote();}};
  return {state, service:createMcmvRulesService(deps), restart:()=>createMcmvRulesService(deps)};
}
const stored = (rule, checkedAt=day) => JSON.stringify({cacheVersion:1,checkedAt,rules:rule});

test('MCMV remoto: GET fixo sem credenciais ou dados pessoais, leitura limitada em fluxo e parâmetros válidos', async()=>{
  const value=await downloadMcmvRules(async(url,options)=>{
    assert.equal(url,MCMV_RULES_URL);
    assert.deepEqual(Object.keys(options).sort(),['credentials','headers','method','redirect','signal']);
    assert.equal(options.method,'GET'); assert.equal(options.credentials,'omit'); assert.equal(options.redirect,'error'); assert.deepEqual(options.headers,{Accept:'application/json'});
    assert.equal(options.signal.aborted,false);
    return response();
  });
  assert.deepEqual(value,rules());
  assert.equal(MCMV_CACHE_KEY,'@financas-em-dia/mcmv-public-rules-v1');
});
test('MCMV remoto: rejeita status, URL divergente, redirecionamento, MIME e tamanho declarado',async()=>{
  for(const changes of [{status:404},{status:304},{url:'https://example.com/rules.json'},{redirected:true},{headers:new Headers({'content-type':'text/html'})},{headers:new Headers({'content-type':'application/json','content-length':String(MCMV_MAX_JSON_BYTES+1)})},{headers:new Headers({'content-type':'application/json','content-length':'bad'})},{body:null}]) {
    await assert.rejects(downloadMcmvRules(async()=>response(undefined,changes)));
  }
});
test('MCMV remoto: limita bytes reais sem Content-Length, rejeita codificação e JSON inválidos',async()=>{
  for(const text of [' '.repeat(MCMV_MAX_JSON_BYTES+1),Buffer.from([0xff]),'{',JSON.stringify({...rules(),schemaVersion:2})]) await assert.rejects(downloadMcmvRules(async()=>response(text)));
  const valid=JSON.stringify(rules());
  assert.deepEqual(await downloadMcmvRules(async()=>response(valid.padEnd(MCMV_MAX_JSON_BYTES,' '))),rules());
});
test('MCMV remoto: timeout na conexão e no corpo cancela a consulta',async()=>{
  let signal;
  await assert.rejects(downloadMcmvRules(async(_,options)=>{signal=options.signal;return new Promise(()=>{});},15));
  assert.equal(signal.aborted,true);
  await assert.rejects(downloadMcmvRules(async(_,options)=>{signal=options.signal;return response('',{body:new ReadableStream({pull(){return new Promise(()=>{});}})});},15));
  assert.equal(signal.aborted,true);
});
test('MCMV cache: leitura local não consulta rede, primeira atualização, cópias independentes e reinício offline',async()=>{
  const {state,service,restart}=fixture();
  const first=await service.getLocal(); assert.equal(first.origin,'bundled'); assert.equal(first.status,'current'); assert.equal(state.calls,0);
  first.rules.bands[0].maxIncomeInCents=1;
  state.remote=async()=>rules(2);
  const updated=await service.refresh(); assert.equal(updated.outcome,'updated');assert.equal(updated.rules.revision,2);assert.equal(updated.origin,'cache');assert.equal(updated.lastVerifiedAt,day);assert.equal(state.writes,1);
  const offline=restart();state.remote=async()=>{throw Error('offline');};
  assert.equal((await offline.getLocal()).rules.revision,2); assert.equal((await offline.refresh({force:true})).outcome,'unavailable');assert.equal((await offline.getLocal()).rules.revision,2);
});
test('MCMV cache: intervalo de 24h, atualização manual e falha automática sem repetição na sessão',async()=>{
  const {state,service,restart}=fixture();
  assert.equal((await service.refresh()).outcome,'unchanged');assert.equal((await service.refresh()).outcome,'throttled');assert.equal((await restart().refresh()).outcome,'throttled');assert.equal(state.calls,1);
  state.now+=MCMV_REFRESH_INTERVAL_MS-1;assert.equal((await service.refresh()).outcome,'throttled');state.now++;assert.equal((await service.refresh()).outcome,'unchanged');
  assert.equal((await service.refresh({force:true})).outcome,'unchanged');assert.equal(state.calls,3);
  state.now+=MCMV_REFRESH_INTERVAL_MS;state.remote=async()=>{throw Error('offline');};assert.equal((await service.refresh()).outcome,'unavailable');assert.equal((await service.refresh()).outcome,'throttled');assert.equal(state.calls,4);
});
test('MCMV cache: rejeita retrocesso, mesma revisão alterada, datas futuras ou vencidas e mantém revisão anterior',async()=>{
  const {state,service}=fixture(stored(rules(3)));
  for(const remote of [rules(2),{...rules(3),maxTermMonths:419},{...rules(4),validFrom:'2026-12-14'},{...rules(4),reviewedAt:'2026-12-11',validFrom:'2026-12-11',reviewBy:'2026-12-12'},{...rules(4),reviewedAt:'2026-12-12'}]){
    state.remote=async()=>remote;const result=await service.refresh({force:true});assert.equal(result.outcome,'rejected');assert.equal(result.rules.revision,3);assert.equal(state.writes,0);
  }
  state.remote=async()=>rules(4);assert.equal((await service.refresh({force:true})).rules.revision,4);assert.equal(state.writes,1);
});
test('MCMV cache: revisão vencida permanece como referência, sem enquadramento vigente ou downgrade',async()=>{
  const {state,service}=fixture(stored(rules(4)));
  state.now=new Date(2027,2,14,12).getTime();
  const local=await service.getLocal();assert.equal(local.status,'reviewRequired');assert.equal(classifyMcmvIncome(local.rules,320000,'2027-03-14').status,'rulesUnavailable');
  state.remote=async()=>({...rules(3),reviewedAt:'2027-03-14',validFrom:'2027-03-14',reviewBy:'2027-06-14'});assert.equal((await service.refresh()).outcome,'rejected');
  state.remote=async()=>({...rules(5),reviewedAt:'2027-03-14',validFrom:'2027-03-14',reviewBy:'2027-06-14'});assert.equal((await service.refresh({force:true})).status,'current');
});
test('MCMV cache: dados corrompidos, revisão conflitante e armazenamento indisponível não comprometem a configuração',async()=>{
  for(const raw of ['bad',stored({...rules(),maxTermMonths:419}),stored(rules(2),day-MCMV_REFRESH_INTERVAL_MS),stored({...rules(2),reviewedAt:'2026-12-12'}),JSON.stringify({cacheVersion:2,checkedAt:day,rules:rules(2)})]) {
    const {service}=fixture(raw);assert.equal((await service.getLocal()).origin,'bundled');
  }
  const {state,service}=fixture();state.readFail=true;assert.equal((await service.refresh()).outcome,'storageUnavailable');assert.equal(state.calls,0);state.readFail=false;state.writeFail=true;state.remote=async()=>rules(2);
  const failed=await service.refresh({force:true});assert.equal(failed.outcome,'storageUnavailable');assert.equal(failed.rules.revision,1);assert.equal(state.raw,null);
  state.writeFail=false;assert.equal((await service.refresh({force:true})).rules.revision,2);
});
test('MCMV cache: atualizações concorrentes compartilham uma requisição e não compartilham objetos mutáveis',async()=>{
  const {state,service}=fixture();let release;state.remote=()=>new Promise(resolve=>{release=resolve;});
  const first=service.refresh(), second=service.refresh({force:true});
  while(!release) await new Promise(resolve=>setImmediate(resolve));
  release(rules(2));const [a,b]=await Promise.all([first,second]);assert.equal(state.calls,1);assert.equal(state.writes,1);a.rules.bands[0].maxIncomeInCents=1;assert.equal(b.rules.bands[0].maxIncomeInCents,320000);
});
test('MCMV cache: alteração de relógio para antes da vigência não libera classificação e não reduz revisão',async()=>{
  const {state,service}=fixture(stored({...rules(3),reviewedAt:'2026-12-14',validFrom:'2026-12-14',reviewBy:'2027-03-14'},day+MCMV_REFRESH_INTERVAL_MS));
  const view=await service.getLocal();assert.equal(view.status,'notYetEffective');assert.equal(view.rules.revision,3);assert.equal((await service.refresh()).outcome,'rejected');
});

test('MCMV revisão: cancela explicitamente corpo rejeitado antes e durante a leitura',async()=>{
  for(const scenario of ['status','mime','large','encoding']) {
    let canceled=0;
    const chunk=scenario==='large'?Buffer.alloc(MCMV_MAX_JSON_BYTES+1,32):Buffer.from([255]);
    const body=new ReadableStream({start(c){c.enqueue(chunk);},cancel(){canceled++;}});
    await assert.rejects(downloadMcmvRules(async()=>response('',{body,status:scenario==='status'?404:200,headers:new Headers({'content-type':scenario==='mime'?'text/html':'application/json'})})));
    assert.equal(canceled,1,scenario); assert.equal(body.locked,false,scenario);
  }
});
test('MCMV revisão: relógio anterior a 2000 ou posterior a 2099 preserva cache sem classificar',async()=>{
  const {state,service}=fixture(stored(rules(2)));
  for(const year of [1970,2100]) {
    state.now=new Date(year,0,1,12).getTime();
    const local=await service.getLocal(); assert.equal(local.rules.revision,2);assert.notEqual(local.status,'current');
    state.remote=async()=>rules(3);
    const refreshed=await service.refresh({force:true});assert.equal(refreshed.outcome,'rejected');assert.equal(refreshed.rules.revision,2);assert.equal(state.writes,0);
  }
});
