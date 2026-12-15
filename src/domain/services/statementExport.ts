import type { FinancialStatement, StatementCell, StatementColumn, StatementSection, StatementTable } from './financialStatement';
import { isoDateToBr } from '../../shared/utils/date';

export const STATEMENT_SECTIONS: { id: StatementSection; label: string }[] = [
  { id: 'summary', label: 'Resumo financeiro' }, { id: 'accounts', label: 'Contas e benefícios' },
  { id: 'movements', label: 'Receitas, despesas e lançamentos' }, { id: 'income', label: 'Salários e receitas complementares' },
  { id: 'cards', label: 'Cartões, faturas e compras' }, { id: 'debts', label: 'Dívidas e empréstimos' },
  { id: 'planning', label: 'Planejamento e projeções' }, { id: 'budgets', label: 'Orçamentos por categoria' }, { id: 'goals', label: 'Metas financeiras' },
];
const SUMMARY_TABLES = new Set(['flow-summary', 'position-summary', 'accounts', 'category-totals', 'income-composition', 'card-limits', 'invoices', 'debts', 'planning', 'planning-commitments', 'planning-dates', 'budgets', 'goals']);
export type StatementDetail = 'summary' | 'full';
export function selectStatementTables(statement: FinancialStatement, sections: readonly StatementSection[], detail: StatementDetail): StatementTable[] {
  if (detail !== 'summary' && detail !== 'full' || sections.length === 0 || sections.some(s => !STATEMENT_SECTIONS.some(v => v.id === s))) throw new Error('Selecione informações válidas para exportação.');
  const tables = statement.tables.filter(t => sections.includes(t.section) && (detail === 'full' || SUMMARY_TABLES.has(t.id)));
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
