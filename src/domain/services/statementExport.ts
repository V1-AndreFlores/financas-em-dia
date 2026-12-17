import type { FinancialStatement, StatementCell, StatementColumn, StatementSection, StatementTable } from './financialStatement';
import { isoDateToBr } from '../../shared/utils/date';

export const STATEMENT_SECTIONS: { id: StatementSection; label: string }[] = [
  { id: 'summary', label: 'Resumo financeiro' }, { id: 'accounts', label: 'Contas' },
  { id: 'movements', label: 'Receitas, despesas e lançamentos' },
  { id: 'cards', label: 'Cartões, faturas e compras' }, { id: 'debts', label: 'Dívidas e empréstimos' },
];
const SUMMARY_TABLES = new Set(['flow-summary', 'position-summary', 'accounts', 'category-totals', 'card-limits', 'invoices', 'debts', 'debt-payoff-summary', 'debt-offers']);
export type StatementDetail = 'summary' | 'followup' | 'full';
export const STATEMENT_DETAIL_LABELS: Record<StatementDetail, string> = {
  summary:'Resumo financeiro', followup:'Acompanhamento financeiro', full:'Extrato detalhado',
};
const FOLLOWUP_TABLES = new Set(['flow-summary','position-summary','accounts','account-adjustments','category-totals','card-limits','debt-payoff-summary','debt-offers']);
export function selectStatementTables(statement: FinancialStatement, sections: readonly StatementSection[], detail: StatementDetail): StatementTable[] {
  if (detail !== 'summary' && detail !== 'full' && detail !== 'followup' || sections.length === 0 || sections.some(s => !STATEMENT_SECTIONS.some(v => v.id === s))) throw new Error('Selecione informações válidas para exportação.');
  if ((detail === 'followup') !== !!statement.options.followup) throw new Error('Revise a modalidade do relatório.');
  if (detail === 'followup' && STATEMENT_SECTIONS.some(s => !sections.includes(s.id))) throw new Error('O acompanhamento inclui as cinco seções financeiras. Use outro formato para selecionar seções.');
  const tables = detail === 'followup'
    ? STATEMENT_SECTIONS.flatMap(s => statement.tables.filter(t => t.section === s.id && (FOLLOWUP_TABLES.has(t.id) || t.id.startsWith('followup-'))))
    : statement.tables.filter(t => sections.includes(t.section) && !t.id.startsWith('followup-') && (detail === 'full' || SUMMARY_TABLES.has(t.id)));
  if (!tables.length) throw new Error('Nenhuma tabela selecionada.');
  return tables;
}
export function formatStatementCell(value: StatementCell, column: StatementColumn): string {
  if (value === null) return 'Não informado / não se aplica';
  if (typeof value === 'string') return column.format === 'date' ? isoDateToBr(value) : value;
  if (column.format === 'money') {
    const absolute = Math.abs(value);
    return `${value < 0 ? '-' : ''}R$ ${Math.floor(absolute / 100).toLocaleString('pt-BR')},${String(absolute % 100).padStart(2, '0')}`;
  }
  if (column.format === 'ratio') return `${(value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%`;
  return value.toLocaleString('pt-BR');
}
