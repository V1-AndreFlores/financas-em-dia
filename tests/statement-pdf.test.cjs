const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { renderStatementPdf, MAX_STATEMENT_PDF_BYTES } = require('../src/infrastructure/reports/statementPdf');
const { selectStatementTables, formatStatementCell, STATEMENT_SECTIONS } = require('../src/domain/services/statementExport');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const options = {start:'2026-12-01',end:'2026-12-31',asOf:'2026-12-13',financialMonthStartDay:1,projectionCycles:12};
const all = STATEMENT_SECTIONS.map(s=>s.id);
const model = () => buildFinancialStatement(createInitialSnapshot(),options);
function extractHex(pdf) { return [...pdf.matchAll(/<([0-9a-f]*)> Tj/g)].map(m=>new TextDecoder('windows-1252').decode(Buffer.from(m[1],'hex'))).join('\n'); }
function checkXref(pdf) {
  assert.match(pdf,/^%PDF-1\.4\n/); assert.match(pdf,/%%EOF\n$/);
  assert.ok(!/[^\x00-\x7f]/.test(pdf));
  const at = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1]);
  const tail = pdf.slice(at).split('\n');
  assert.equal(tail[0],'xref');
  const count = Number(tail[1].split(' ')[1]);
  for(let i=1;i<count;i++) assert.equal(pdf.slice(Number(tail[i+2].slice(0,10))).split('\n')[0],`${i} 0 obj`);
  for(const m of pdf.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)endstream/g)) assert.equal(Buffer.byteLength(m[2]),Number(m[1]));
}
test('PDF: seleção de seções e formato resumido excluem detalhes não autorizados',()=>{
  const s=model();
  assert.deepEqual(selectStatementTables(s,['summary'],'full').map(t=>t.id),['flow-summary','position-summary']);
  assert.ok(!selectStatementTables(s,all,'summary').some(t=>t.id==='movements'));
  assert.ok(selectStatementTables(s,all,'full').some(t=>t.id==='movements'));
  assert.throws(()=>selectStatementTables(s,[],'full'));
  assert.throws(()=>selectStatementTables(s,['invalid'],'full'));
  assert.throws(()=>selectStatementTables(s,all,'bad'));
  s.notices.push('999 dívida(s) sem cronograma: saldo não distribuído como despesa futura.', '999 ocorrência(s) estimadas em memória, sem gravação.');
  const pdf=renderStatementPdf(s,['summary'],'full'); const text=extractHex(pdf);
  assert.ok(!text.includes('999'));
  assert.ok(text.includes('Resumo financeiro')); assert.ok(!text.includes('Contratos de dívida'));
  checkXref(pdf);
});
test('PDF: catálogo atual oferece cinco seções e bloqueia módulos descontinuados',()=>{
  const s=model();
  assert.deepEqual(all,['summary','accounts','movements','cards','debts']);
  assert.equal(STATEMENT_SECTIONS.find(x=>x.id==='accounts').label,'Contas');
  const retired=['income','planning','budgets','goals'];
  for (const id of retired) {
    assert.ok(s.tables.some(t=>t.section===id));
    for (const detail of ['summary','full']) {
      assert.throws(()=>selectStatementTables(s,['summary',id],detail),/Selecione informações válidas/);
      assert.throws(()=>renderStatementPdf(s,[id],detail),/Selecione informações válidas/);
    }
  }
  for (const detail of ['summary','full']) {
    const selected=selectStatementTables(s,all,detail);
    assert.deepEqual([...new Set(selected.map(t=>t.section))],all);
    const pdf=renderStatementPdf(s,all,detail); checkXref(pdf);
    const text=extractHex(pdf);
    for (const obsolete of ['Contas e benefícios','Salários e receitas complementares','Composição de renda','Planejamento e projeções','Horizonte de projeção','Projeção financeira por ciclo','Orçamentos por categoria','Metas financeiras']) assert.ok(!text.includes(obsolete),obsolete);
  }
  const ui=fs.readFileSync(require('node:path').join(__dirname,'../src/presentation/components/FinancialStatementSection.tsx'),'utf8');
  assert.match(ui,/STATEMENT_SECTIONS.map/);
  assert.doesNotMatch(ui,/Horizonte da projeção|setCycles/);
});
test('PDF: valores monetários exatos, datas brasileiras, nulos e razões',()=>{
  const c = format=>({label:'Valor',format});
  assert.equal(formatStatementCell(-123456,c('money')),'-R$ 1.234,56');
  assert.equal(formatStatementCell(0,c('money')),'R$ 0,00');
  assert.equal(formatStatementCell(Number.MAX_SAFE_INTEGER,c('money')),'R$ 90.071.992.547.409,91');
  assert.equal(formatStatementCell(null,c('money')),'Não informado / não se aplica');
  assert.equal(formatStatementCell('2026-12-13',c('date')),'13/12/2026');
  assert.equal(formatStatementCell(0.125,c('ratio')),'12,5%');
});
test('PDF: texto pesquisável, acentos, caracteres especiais, conteúdo não executável e base imutável',()=>{
  const s=model(); const table=s.tables.find(t=>t.id==='flow-summary');
  table.rows.push(['Ação (teste) \\ <script>alert(1)</script> 💰 中文',12345]);
  const before=JSON.stringify(s); const pdf=renderStatementPdf(s,['summary'],'full');
  assert.equal(JSON.stringify(s),before); checkXref(pdf);
  const text=extractHex(pdf); assert.match(text,/Ação \(teste\)/); assert.match(text,/R\$ 123,45/); assert.match(text,/\\u\{1F4B0\}/);
  assert.ok(!pdf.includes('<script>')); assert.ok(!pdf.includes('/JavaScript')); assert.ok(!pdf.includes('/OpenAction'));
  assert.ok(text.includes('13/12/2026'));
});
test('PDF: paginação de registros largos e texto extenso sem truncamento',()=>{
  const s=model(); const table=s.tables.find(t=>t.id==='flow-summary');
  table.rows=Array.from({length:100},(_,i)=>[`Item ${i+1} ${'Palavra '.repeat(12)}FIM${i+1}`,i]);
  const pdf=renderStatementPdf(s,['summary'],'full'); checkXref(pdf);
  const txt=extractHex(pdf); assert.ok(txt.includes('FIM100')); assert.ok(txt.includes('continuação'));
  assert.ok(Number(pdf.match(/\/Count (\d+)/)[1])>2);
  assert.equal((txt.match(/FIM\d+/g)||[]).length,100);
});
test('PDF: limite de exportação rejeita relatório excessivo em vez de truncar',()=>{
  const s=model(); const table=s.tables.find(t=>t.id==='flow-summary');
  table.rows=Array.from({length:100000},(_,i)=>[`Registro ${i+1}`,i]);
  assert.throws(()=>renderStatementPdf(s,['summary'],'full'),/muito extenso/);
});

function fixture(t) {
  const files=new Map(); let exists=false, available=true, failShare=false, failDelete=false, failWrite=false, now=1797163200000, lastShare;
  let onAvailable=()=>{}, onShare=()=>{};
  const timers=[]; const originalNow=Date.now, originalTimeout=global.setTimeout;
  Date.now=()=>now; global.setTimeout=(fn,ms)=>{timers.push({fn,at:now+ms});return timers.length;};
  t.after(()=>{Date.now=originalNow;global.setTimeout=originalTimeout;});
  class File {
    constructor(parent,name){this.uri=name?`${parent.uri}/${name}`:parent;}
    get exists(){return files.has(this.uri);}
    get name(){return this.uri.split('/').at(-1);}
    create(){assert.ok(!this.exists);files.set(this.uri,'');}
    write(value){if(failWrite)throw Error('write failed');files.set(this.uri,value);}
    delete(){if(failDelete)throw Error('delete failed');files.delete(this.uri);}
  }
  class Directory {
    constructor(parent,name){this.uri=`${parent.uri}/${name}`;}
    get exists(){return exists;}
    create(){exists=true;}
    list(){return [...files.keys()].filter(k=>k.startsWith(this.uri+'/')).map(k=>new File(k));}
  }
  const path=require.resolve('../src/infrastructure/reports/statementFiles.native.ts'); delete require.cache[path];
  const original=Module._load; let service;
  try {
    Module._load=function(name,...args){
      if(name==='expo-file-system')return {File,Directory,Paths:{cache:{uri:'file:///cache'}}};
      if(name==='expo-sharing')return {isAvailableAsync:async()=>{await onAvailable();return available;},shareAsync:async(uri,options)=>{lastShare={uri,options,value:files.get(uri)};await onShare();if(failShare)throw Error('share failed');}};
      if(name==='react-native')return {Platform:{OS:'android'}};
      return original.call(this,name,...args);
    }; service=require(path);
  } finally {Module._load=original;}
  return {files,service,get lastShare(){return lastShare;},unavailable:()=>available=false,failShare:()=>failShare=true,failDelete:()=>failDelete=true,failWrite:()=>failWrite=true,
    setAvailable:fn=>onAvailable=fn,setShare:fn=>onShare=fn,advance:ms=>{now+=ms; for(const timer of timers.filter(x=>x.at<=now&&!x.done)){timer.done=true;timer.fn();}}};
}
const build=()=>renderStatementPdf(model(),['summary'],'summary');
test('PDF Android: arquivo local privado, MIME PDF, retenção breve e limpeza sem tocar outros arquivos',async t=>{
  const f=fixture(t); await f.service.shareStatementFile(build,()=>true);
  assert.match(f.lastShare.uri,/^file:\/\/\/cache\/fed-financial-statements\/financas-em-dia-extrato-\d{13}-\d+\.pdf$/);
  assert.equal(f.lastShare.options.mimeType,'application/pdf'); assert.equal(f.lastShare.value,build());
  const other='file:///cache/fed-financial-statements/outro.pdf'; f.files.set(other,'keep');
  assert.ok(f.service.cleanupStatementFiles()); assert.equal(f.files.size,2);
  f.advance(120001); assert.deepEqual([...f.files.keys()],[other]);
});
test('PDF Android: bloqueia sem autorização, revogação durante disponibilidade e arquivo inválido',async t=>{
  const f=fixture(t); let called=0, allowed=true;
  await assert.rejects(f.service.shareStatementFile(()=>{called++;return build();},()=>false));
  f.setAvailable(()=>{allowed=false;}); await assert.rejects(f.service.shareStatementFile(()=>{called++;return build();},()=>allowed));
  assert.equal(called,0); assert.equal(f.files.size,0);
  f.setAvailable(()=>{}); await assert.rejects(f.service.shareStatementFile(()=>'%PDF-1.4\né\n%%EOF\n',()=>true));
  assert.equal(f.files.size,0); assert.equal(f.lastShare,undefined);
});
test('PDF Android: operação concorrente, falha no seletor e limite de arquivos',async t=>{
  const f=fixture(t); let resolve; f.setShare(()=>new Promise(r=>resolve=r));
  const first=f.service.shareStatementFile(build,()=>true);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  await assert.rejects(f.service.shareStatementFile(build,()=>true)); assert.equal(f.service.cleanupStatementFiles(true),false);
  resolve(); await first;
  f.setShare(()=>{}); await f.service.shareStatementFile(build,()=>true);
  await assert.rejects(f.service.shareStatementFile(build,()=>true),/Limite/);
  assert.ok(f.service.cleanupStatementFiles(true)); assert.equal(f.files.size,0);
  f.failShare(); await assert.rejects(f.service.shareStatementFile(build,()=>true)); assert.equal(f.files.size,0);
});
test('PDF Android: falha de escrita remove arquivo parcial, falha de limpeza impede nova exportação',async t=>{
  const f=fixture(t); await f.service.shareStatementFile(build,()=>true); f.failDelete();
  f.advance(120001); assert.equal(f.service.cleanupStatementFiles(true),false);
  await assert.rejects(f.service.shareStatementFile(build,()=>true),/limpar/);
  const g=fixture(t); g.failWrite(); await assert.rejects(g.service.shareStatementFile(build,()=>true)); assert.equal(g.files.size,0);
});
