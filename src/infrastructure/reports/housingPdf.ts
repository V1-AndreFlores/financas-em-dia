import type { HousingReport } from '../../domain/services/housingReport';
import { isoDateToBr } from '../../shared/utils/date';
import { renderLocalReportPdf } from './statementPdf';

export function renderHousingPdf(report: HousingReport): string {
  return renderLocalReportPdf({ tables: report.tables, subtitle: 'Simulação habitacional independente | BRL', reference: `Data-base: ${isoDateToBr(report.asOf)}`,
    scope: report.projectionCycles ? 'Simulação SAC e Price e projeção selecionada' : 'Simulação SAC e Price, sem projeções ou metas',
    horizon: report.projectionCycles ? `Horizonte: ${report.projectionCycles} ciclos completos futuros. Valores ausentes não equivalem a zero.` : 'Valores ausentes não equivalem a zero.',
    notices: report.notices, sectionLabel: () => 'Minha casa própria' });
}
