import type { FinancialStatement, StatementSection, StatementTable } from '../../domain/services/financialStatement';
import { formatStatementCell, selectStatementTables, STATEMENT_SECTIONS, type StatementDetail } from '../../domain/services/statementExport';
import { addDaysToIso, isoDateToBr } from '../../shared/utils/date';

export const MAX_STATEMENT_PDF_BYTES = 16 * 1024 * 1024;
const MAX_PAGES = 1500;
const W = 595, H = 842, LEFT = 38, RIGHT = 557, TOP = 735, BOTTOM = 49;
// Fontes PDF padrão, com WinAnsi. Caracteres fora do conjunto são representados
// explicitamente por seu código Unicode, nunca removidos silenciosamente.
const winAnsi = new Map(Array.from('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ').map((c, i) => [c, [128,130,131,132,133,134,135,136,137,138,139,140,142,145,146,147,148,149,150,151,152,153,154,155,156,158,159][i]!]));
function printable(value: string): string {
  return Array.from(value.normalize('NFC'), c => {
    const n = c.codePointAt(0)!;
    if (/\s/u.test(c)) return ' ';
    return n >= 32 && n <= 126 || n >= 160 && n <= 255 && n !== 173 || winAnsi.has(c) ? c : `\\u{${n.toString(16).toUpperCase()}}`;
  }).join('');
}
function hex(value: string): string {
  return Array.from(value, c => (winAnsi.get(c) ?? c.charCodeAt(0)).toString(16).padStart(2, '0')).join('');
}
function wrap(value: string, width: number, size: number): string[] {
  // Limites superiores para as larguras das fontes Helvetica/Helvetica-Bold.
  const weight = (c: string) => {
    const base = c.normalize('NFD')[0]!;
    if (" ilI.,:;!|'`".includes(base)) return 0.38;
    if (/[a-z]/.test(base) && !'mw'.includes(base)) return 0.68;
    if (/[0-9]/.test(base)) return 0.62;
    if (/[A-Z]/.test(base) && !'MW'.includes(base)) return 0.86;
    return 1;
  };
  const limit = width / size;
  const measure = (v: string) => Array.from(v).reduce((total, c) => total + weight(c), 0);
  const words = printable(value).split(/ +/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (let word of words) {
    if (line && measure(line + ' ' + word) > limit) { lines.push(line); line = ''; }
    if (measure(word) > limit) {
      let piece = '', used = 0;
      for (const c of word) {
        const next = weight(c);
        if (piece && used + next > limit) { lines.push(piece); piece = ''; used = 0; }
        piece += c; used += next;
      }
      word = piece;
    }
    if (word) line += (line ? ' ' : '') + word;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

/** PDF 1.4 textual e local, sem HTML, links, scripts, fontes remotas ou metadados pessoais. */
export function renderStatementPdf(statement: FinancialStatement, sections: readonly StatementSection[], detail: StatementDetail): string {
  const tables = selectStatementTables(statement, sections, detail);
  const notices = statement.notices.filter(notice => {
    if (notice.startsWith('Previsão diária') || notice.startsWith('Há entradas e saídas previstas')) return sections.includes('summary');
    if (notice.startsWith('Recorrências estimadas no extrato') || notice.startsWith('Previsão do extrato') || notice.startsWith('Revisão de recorrências')) {
      return sections.includes('summary') || sections.includes('movements');
    }
    if (notice.startsWith('Possível duplicidade de faturas')) return sections.includes('summary') || (sections.includes('cards') && sections.includes('movements'));
    if (/^\d/.test(notice)) {
      if (notice.includes('conta(s)') && !sections.includes('summary') && !sections.includes('accounts')) return false;
      if (notice.includes('dívida(s)') && !sections.includes('debts')) return false;
      if (notice.includes('ocorrência(s)')) return false;
    }
    return !notice.startsWith('Limite de geração');
  });
  const followup = statement.options.followup;
  return renderLocalReportPdf({ tables, subtitle: detail === 'followup' ? 'Acompanhamento financeiro | BRL' : `Extrato financeiro ${detail === 'full' ? 'completo' : 'resumido'} | BRL`,
    reference: `Período: ${isoDateToBr(statement.options.start)} a ${isoDateToBr(statement.options.end)} | Posição: ${isoDateToBr(statement.options.asOf)}`,
    scope: STATEMENT_SECTIONS.filter(s => sections.includes(s.id)).map(s => s.label).join(' | '),
    horizon: followup ? `Previsão: ${isoDateToBr(statement.options.asOf)} a ${isoDateToBr(addDaysToIso(statement.options.asOf,followup.days))} (${followup.days} dias futuros e a referência). Gerado em ${new Date(followup.generatedAt).toLocaleString('pt-BR')}. Aplicativo ${followup.appVersion} | Esquema do relatório ${statement.schemaVersion}. Valores ausentes não equivalem a zero.` : 'Valores ausentes não equivalem a zero.',
    notices, includeContents: detail === 'followup',
    sectionLabel: section => STATEMENT_SECTIONS.find(s => s.id === section)!.label });
}

/** Shared local text renderer; the caller selects and validates the data. */
export function renderLocalReportPdf(report: { tables: StatementTable[]; subtitle: string; reference: string; scope: string;
  horizon: string; notices: string[]; includeContents?: boolean; sectionLabel: (section: StatementSection) => string }): string {
  const { tables } = report;
  const pages: string[][] = [];
  let page: string[] = [];
  let y = TOP, contentBytes = 0;
  let continuation = '';
  const line = (value: string, x: number, at: number, size = 10, bold = false, color = '0.12 0.18 0.24') => {
    const op = `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x} ${at} Tm <${hex(printable(value))}> Tj ET\n`;
    contentBytes += op.length;
    if (contentBytes > MAX_STATEMENT_PDF_BYTES - 200000) throw new Error('Relatório muito extenso. Reduza o período ou selecione menos informações.');
    page.push(op);
  };
  const rule = (at: number) => page.push(`0.83 0.88 0.91 RG 0.5 w ${LEFT} ${at} m ${RIGHT} ${at} l S\n`);
  const newPage = () => {
    if (pages.length >= MAX_PAGES) throw new Error('Relatório muito extenso. Reduza o período ou selecione menos informações.');
    page = []; pages.push(page); y = TOP;
    page.push(`0.09 0.25 0.35 rg 0 770 ${W} 72 re f\n`);
    line('Finanças em Dia', LEFT, 810, 19, true, '1 1 1');
    line(report.subtitle, LEFT, 789, 11, false, '1 1 1');
    line(report.reference, LEFT, 758, 9);
    rule(39);
    line('Confidencial - dados declarados pelo usuário', LEFT, 25, 9);
    line(`Página ${pages.length}`, 478, 25, 9);
    if (continuation) {
      for (const part of wrap(`${continuation} - continuação`, RIGHT - LEFT, 11)) { line(part, LEFT, y, 11, true); y -= 14; }
      y -= 6;
    }
  };
  const ensure = (height: number) => { if (y - height < BOTTOM) newPage(); };
  const paragraph = (value: string, size = 10, bold = false) => {
    for (const part of wrap(value, RIGHT - LEFT, size)) { ensure(size + 4); line(part, LEFT, y, size, bold); y -= size + 4; }
  };
  newPage();
  paragraph('Escopo da exportação', 14, true); y -= 4;
  paragraph(report.scope);
  paragraph(report.horizon);
  paragraph('Nomes e descrições podem conter dados pessoais. PDF sem senha; compartilhe apenas com destinatários de confiança.');
  paragraph('Caracteres fora da fonte padrão são exibidos por seu código Unicode (\\u{...}).'); y -= 12;
  paragraph('Critérios e limitações dos cálculos detalhados ao final do relatório.', 9); y -= 6;
  const contents = new Map<StatementSection,{page:string[]; at:number}>();
  if (report.includeContents) {
    paragraph('Sumário',13,true);
    for (const section of new Set(tables.map(t=>t.section))) {
      ensure(20);
      contents.set(section,{page,at:y});
      paragraph(report.sectionLabel(section),10);
    }
    y -= 12;
  }
  const pageNumbers = new Map<StatementSection,number>();
  let previousSection: StatementSection | undefined;
  for (const table of tables) {
    continuation = '';
    ensure(86);
    if (previousSection !== table.section) { y -= 7; paragraph(report.sectionLabel(table.section), 15, true); rule(y + 3); y -= 9; previousSection = table.section; pageNumbers.set(table.section,pages.length); }
    paragraph(table.title, 12, true); continuation = table.title;
    paragraph(table.scope.replace(/\b\d{4}-\d{2}-\d{2}\b/g, d => isoDateToBr(d)), 9);
    paragraph(`${table.rows.length} registro(s)`, 9); y -= 5;
    if (!table.rows.length) { paragraph('Nenhum registro.', 10); y -= 10; continue; }
    if (table.compact && table.columns.length >= 3 && table.columns.length <= 6) {
      const weights = table.columns.map(c=>c.format==='text'?1.65:c.format==='date'?1:1.12);
      const total = weights.reduce((a,b)=>a+b,0);
      const widths = weights.map(w=>Math.floor((RIGHT-LEFT-8*(weights.length-1))*w/total));
      const positions = widths.map((_,i)=>LEFT+widths.slice(0,i).reduce((a,b)=>a+b+8,0));
      const font = 9, step = 12;
      const headers = () => {
        const labels = table.columns.map((c,i)=>wrap(c.label,widths[i]!,font));
        const count = Math.max(...labels.map(l=>l.length));
        for(let k=0;k<count;k++) {
          labels.forEach((l,i)=>{if(l[k])line(l[k]!,positions[i]!,y,font,true);}); y-=step;
        }
        rule(y+2); y-=6;
      };
      ensure(70); headers();
      for(const [index,row] of table.rows.entries()) {
        const cells=table.columns.map((c,i)=>wrap(formatStatementCell(row[i]!,c),widths[i]!,font));
        const count=Math.max(...cells.map(c=>c.length));
        if(y-Math.min(count*step+7,150)<BOTTOM){newPage();headers();}
        for(let k=0;k<count;k++){
          if(y-step<BOTTOM){newPage();paragraph(`Registro ${index+1} - continuação`,9,true);headers();}
          cells.forEach((c,i)=>{if(c[k])line(c[k]!,positions[i]!,y,font);});y-=step;
        }
        rule(y+1);y-=6;
      }
      y-=12;continue;
    }
    if (table.columns.length === 2) {
      const widths = [320, 184], positions = [LEFT, LEFT + 335];
      const headers = () => {
        const labels = table.columns.map((c, i) => wrap(c.label, widths[i]!, 9));
        for (let k = 0; k < Math.max(...labels.map(l => l.length)); k++) { labels.forEach((l, i) => { if (l[k]) line(l[k]!, positions[i]!, y, 9, true); }); y -= 12; }
        rule(y + 3); y -= 7;
      };
      ensure(50); headers();
      for (const [index, row] of table.rows.entries()) {
        const cells = table.columns.map((c, i) => wrap(formatStatementCell(row[i]!, c), widths[i]!, 10));
        const length = Math.max(...cells.map(c => c.length));
        if (y - Math.min(length * 13 + 8, 150) < BOTTOM) { newPage(); headers(); }
        for (let k = 0; k < length; k++) {
          if (y - 14 < BOTTOM) { newPage(); paragraph(`Registro ${index + 1} - continuação`, 9, true); headers(); }
          cells.forEach((c, i) => { if (c[k]) line(c[k]!, positions[i]!, y); }); y -= 13;
        }
        rule(y + 1); y -= 7;
      }
      y -= 12; continue;
    }
    for (const [index, row] of table.rows.entries()) {
      ensure(64);
      line(`Registro ${index + 1}`, LEFT, y, 10, true, '0.09 0.25 0.35'); y -= 15;
      // Tabelas largas são organizadas em pares rotulados, não comprimidas em colunas ilegíveis.
      for (let i = 0; i < table.columns.length; i += 2) {
        const cols = table.columns.slice(i, i + 2);
        const widths = [251, 251];
        const positions = [LEFT, LEFT + 268];
        const cells = cols.map((c, j) => ({ labels: wrap(c.label, widths[j]!, 9), values: wrap(formatStatementCell(row[i + j]!, c), widths[j]!, 10) }));
        const labelCount = Math.max(...cells.map(c => c.labels.length));
        const valueCount = Math.max(...cells.map(c => c.values.length));
        if (y - Math.min((labelCount + valueCount) * 13 + 6, 130) < BOTTOM) { newPage(); paragraph(`Registro ${index + 1} - continuação`, 9, true); }
        for (let k = 0; k < labelCount; k++) {
          ensure(13); cells.forEach((c, j) => { if (c.labels[k]) line(c.labels[k]!, positions[j]!, y, 9, true); }); y -= 12;
        }
        for (let k = 0; k < valueCount; k++) {
          if (y - 14 < BOTTOM) {
            newPage(); paragraph(`Registro ${index + 1} - ${cols.map(c => c.label).join(' / ')}`, 9, true);
          }
          cells.forEach((c, j) => { if (c.values[k]) line(c.values[k]!, positions[j]!, y, 10); }); y -= 13;
        }
        y -= 5;
      }
      rule(y + 1); y -= 8;
    }
    y -= 10;
  }
  continuation = '';
  ensure(55); paragraph('Critérios de leitura', 13, true); continuation = 'Critérios de leitura';
  for (const notice of report.notices) {
    paragraph(`- ${notice}`, 9); y -= 4;
  }
  // Preenche a paginação do sumário depois de conhecer as quebras reais.
  for (const [section,entry] of contents) {
    const n = pageNumbers.get(section);
    if (n) { const previous = page; page = entry.page; line(String(n), RIGHT-24, entry.at,10,true); page = previous; }
  }
  // Todo o arquivo é ASCII: comprimento de string equivale a bytes para xref e streams.
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  pages.forEach((commands, i) => {
    const stream = commands.join('');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  });
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  if (pdf.length > MAX_STATEMENT_PDF_BYTES) throw new Error('Relatório muito extenso. Reduza o período ou selecione menos informações.');
  return pdf;
}
