import type { IncomeRecord } from '../../domain/entities/IncomeRecord';
import type { FinancialTransaction } from '../../domain/entities/Transaction';
import { incomeNet } from '../../domain/services/incomeManagement';
import { salaryPaymentDate } from '../../domain/services/salarySchedule';

/** Competência do holerite, independente dos lançamentos por data de crédito. */
export function salaryComposition(records: readonly IncomeRecord[]) {
  const salaries = records.filter(record => !record.complement);
  if (!salaries.length) return null;
  const deductions = salaries.reduce((total, record) => ({
    inss: total.inss + record.deductions.inss,
    irrf: total.irrf + record.deductions.irrf,
    payroll: total.payroll + record.deductions.payroll,
    other: total.other + record.deductions.other,
  }), { inss: 0, irrf: 0, payroll: 0, other: 0 });
  return {
    count: salaries.length,
    gross: salaries.reduce((sum, record) => sum + record.grossInCents, 0),
    deductions,
    deductionTotal: Object.values(deductions).reduce((sum, amount) => sum + amount, 0),
    net: salaries.reduce((sum, record) => sum + incomeNet(record), 0),
  };
}

/** Somente os lançamentos monetários da seleção, sem composição ou benefícios. */
export function salaryCashSummary(items: readonly FinancialTransaction[]) {
  const received = items.filter(item => item.status === 'paid').reduce((sum, item) => sum + item.amountInCents, 0);
  const pending = items.filter(item => item.status === 'pending').reduce((sum, item) => sum + item.amountInCents, 0);
  return { received, pending, total: received + pending };
}

/** Prévia informativa, não gera ocorrências nem substitui a validação de domínio. */
export function salaryFirstPaymentPreview(month: string, day: string): string | null {
  if (!/^\d{1,2}$/.test(day)) return null;
  try { return salaryPaymentDate(month, Number(day)); }
  catch { return null; }
}

const salaryMonths = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'] as const;

export function salaryMonthLabel(month: string): string {
  const [year, number] = month.split('-');
  return `${salaryMonths[Number(number) - 1] ?? number} de ${year}`;
}

/** Preserve the existing YYYY-MM storage format and date validation range. */
export function salaryMonthChoices(year: string): { id: string; label: string }[] {
  if (!/^\d{4}$/.test(year) || Number(year) < 100) return [];
  return salaryMonths.map((label, index) => ({ id: `${year}-${String(index + 1).padStart(2, '0')}`, label }));
}
