import type { StatementCell, StatementTable, StatementColumn } from './financialStatement';
import { simulateMcmvMortgage, type McmvMortgageInput, type MortgageLimitStatus } from './mcmvMortgage';
import type { McmvRules } from './mcmvRules';
import type { HousingProjection } from './housingProjection';

const text: StatementColumn = { label: 'Informação', format: 'text' };
const money = (label: string): StatementColumn => ({ label, format: 'money' });
const date = (label: string): StatementColumn => ({ label, format: 'date' });
const label = (name: string): StatementColumn => ({ label: name, format: 'text' });
const ratio = (name: string): StatementColumn => ({ label: name, format: 'ratio' });
const limitLabels: Record<MortgageLimitStatus, string> = { withinKnownLimit: 'Dentro do limite conhecido', outsideKnownLimit: 'Acima do limite conhecido', confirmationRequired: 'Confirmação necessária', unavailable: 'Indisponível' };
const regions = { north: 'Norte', northeast: 'Nordeste', centralWest: 'Centro-Oeste', southeast: 'Sudeste', south: 'Sul' };
const fgts = { holder: 'Cotista', nonHolder: 'Não cotista', unknown: 'Não informado' };
const kinds = { new: 'Novo', used: 'Usado', unknown: 'Não informado' };
const table = (id: string, title: string, scope: string, columns: StatementColumn[], rows: StatementCell[][]): StatementTable => ({ id, section: 'summary', title, scope, columns, rows });

/** Independent report. Never include names, IDs, raw transactions, accounts or other goals. */
export function buildHousingReport(rules: McmvRules, input: McmvMortgageInput, projection: HousingProjection | null) {
  const sac = simulateMcmvMortgage(rules, { ...input, system: 'sac' });
  const price = simulateMcmvMortgage(rules, { ...input, system: 'price' });
  if (sac.status !== 'estimated' || price.status !== 'estimated') throw new Error('Recalcule a simulação antes de exportar.');
  if (projection && (projection.asOf !== input.referenceDate || projection.rulesRevision !== rules.revision || projection.upfront !== sac.cashRequiredUpfrontInCents || projection.scenarioKey !== JSON.stringify(input))) throw new Error('Recalcule a projeção antes de exportar.');
  const tables = [
    table('housing-parameters', 'Parâmetros e condições', 'Revisão local das regras públicas', [text, label('Valor')], [
      ['Revisão', String(rules.revision)], ['Revisada em', rules.reviewedAt], ['Revisar até', rules.reviewBy], ['Vigência cadastrada', rules.validFrom],
      ['Faixa por renda', String(sac.bandId)], ['Região', input.region ? regions[input.region] : 'Não informada'], ['FGTS', fgts[input.fgtsStatus]], ['Tipo de imóvel', kinds[input.propertyKind]],
      ['Prazo em meses', String(input.termMonths)], ['Taxa nominal anual considerada', `${(sac.schedule.annualNominalRateBps / 100).toFixed(2).replace('.', ',')}%`],
      ['Intervalo de taxas', `${(sac.rateRange.minBps / 100).toFixed(2)}% a ${(sac.rateRange.maxBps / 100).toFixed(2)}%`], ['Comprometimento de referência', `${rules.incomeCommitmentReferenceBps / 100}%`],
      ['Teto do imóvel', limitLabels[sac.propertyLimitStatus]], ['Cota SAC', limitLabels[sac.ltvStatus]], ['Cota Price', limitLabels[price.ltvStatus]],
      ['Dentro do limite mensal SAC', sac.fitsPaymentCap ? 'Sim' : 'Não'], ['Dentro do limite mensal Price', price.fitsPaymentCap ? 'Sim' : 'Não'],
    ]),
    table('housing-input', 'Valores informados', 'BRL', [text, money('Valor')], [
      ['Renda bruta familiar', input.grossIncomeInCents], ['Capacidade mensal revisada', input.sustainablePaymentInCents], ['Limite de referência', sac.incomeReferenceInCents], ['Limite considerado', sac.paymentCapInCents],
      ['Imóvel', input.propertyValueInCents], ['Entrada própria', input.cashDownPaymentInCents], ['FGTS informado', input.fgtsInCents], ['Subsídio informado / hipotético', input.subsidyInCents], ['Teto municipal confirmado', input.municipalLimitInCents],
      ['Teto conservador do imóvel', sac.propertyCeilingInCents], ['Encargos mensais informados', input.monthlyChargesInCents], ['Custos de aquisição', input.acquisitionCostsInCents], ['Entrada própria + custos', sac.cashRequiredUpfrontInCents],
    ]),
    table('housing-results', 'Comparação SAC e Price', 'Mesmo cenário, sem TR ou encargos não informados', [text, money('SAC'), money('Price')], [
      ['Principal financiado', sac.schedule.principalInCents, price.schedule.principalInCents], ['Primeira prestação', sac.schedule.firstPaymentInCents, price.schedule.firstPaymentInCents], ['Última prestação', sac.schedule.lastPaymentInCents, price.schedule.lastPaymentInCents],
      ['Maior prestação', sac.schedule.peakPaymentInCents, price.schedule.peakPaymentInCents], ['Juros totais', sac.schedule.totalInterestInCents, price.schedule.totalInterestInCents], ['Encargos totais', sac.schedule.totalChargesInCents, price.schedule.totalChargesInCents],
      ['Total das prestações', sac.schedule.totalPaymentsInCents, price.schedule.totalPaymentsInCents], ['Desembolso pessoal (inclui entrada e FGTS)', sac.totalPersonalOutlayInCents, price.totalPersonalOutlayInCents],
      ['Principal máximo pelo limite mensal', sac.maxPrincipalByPaymentInCents, price.maxPrincipalByPaymentInCents], ['Recursos adicionais estimados', sac.extraFundingNeededInCents, price.extraFundingNeededInCents],
    ]),
    table('housing-ltv', 'Cotas conhecidas', 'Ausência de cota não equivale a aprovação', [label('Sistema'), ratio('Mínima de referência'), ratio('Máxima de referência')], [
      ['SAC', sac.ltvRangeBps ? sac.ltvRangeBps.minBps / 10000 : null, sac.ltvRangeBps ? sac.ltvRangeBps.maxBps / 10000 : null],
      ['Price', price.ltvRangeBps ? price.ltvRangeBps.minBps / 10000 : null, price.ltvRangeBps ? price.ltvRangeBps.maxBps / 10000 : null],
    ]),
  ];
  const notices = [
    'Finanças em Dia é independente, sem vínculo com o Governo Federal ou a Caixa Econômica Federal. Estimativa de planejamento, não oferta ou aprovação de crédito.',
    'Não inclui automaticamente TR, CET, seguros MIP/DFI, tarifas, idade, avaliação do imóvel ou análise bancária. Subsídio e FGTS são valores informados, não direitos calculados.',
    'A janela de revisão do aplicativo não é validade jurídica das regras. Confirme as condições e cotas na fonte oficial.',
    `Regras oficiais: ${rules.sources.financedLine}`, `Classe Média: ${rules.sources.classMedia}`, `Simulador oficial: ${rules.sources.officialSimulator}`,
  ];
  if (projection) {
    const p = projection;
    tables.push(table('housing-projection-options', 'Premissas da projeção', 'Ciclos futuros completos; renda líquida e regras da data-base mantidas constantes', [text, money('Valor')], [
      ['Renda líquida mensal revisada', p.options.netIncomeInCents], ['Piso de despesas manuais mensais', p.options.manualExpenseFloorInCents], ['Despesas adicionais mensais', p.options.additionalExpensesInCents], ['Margem mensal', p.options.safetyMarginInCents],
      ['Pendências manuais até fim do ciclo atual', p.priorManual], ['Compromissos diretos até fim do ciclo atual', p.priorDirect],
    ]));
    if (p.entry) tables.push(table('housing-entry', 'Meta de entrada própria e custos', 'Meta informativa, sem nome ou identificador', [text, money('Valor')], [
      ['Alvo de recursos próprios + custos desta simulação', p.entry.target], ['Alvo cadastrado na meta', p.entry.goalTarget], ['Saldo declarado na meta', p.entry.accumulated], ['Aporte mensal cadastrado', p.entry.monthly], ['Falta para o alvo desta simulação', p.entry.remaining], ['Falta ao fim do horizonte', p.goalRemaining],
    ]));
    if (p.entry) tables.push(table('housing-entry-date', 'Prazo de formação da entrada', 'Estimativa no horizonte selecionado', [text, date('Data')], [['Alvo atingido até', p.goalTargetDate]]));
    tables.push(table('housing-projection', 'Capacidade e poder de compra por ciclo', 'Cotas conhecidas conservadoras; cotas ausentes não presumidas', [date('Início'), date('Fim'), money('Despesas manuais'), money('Faturas'), money('Dívidas fora da folha'), money('Folha (informativo)'), money('Total despesas'), money('Sobra após margem'), money('Limite mensal'), money('Principal SAC (pela parcela)'), money('Principal Price (pela parcela)'), money('Teto teórico imóvel SAC'), money('Teto teórico imóvel Price'), money('Aporte antes da compra'), money('Meta projetada')],
      p.rows.map(r => [r.start, r.end, r.manualExpenses, r.card, r.directDebt, r.payroll, r.expenses, r.remaining, r.cap, r.sac.principal, r.price.principal, r.sac.property, r.price.property, r.contribution, r.goalBalance])));
    notices.push('Somente compromissos futuros conhecidos; despesas manuais têm piso revisado. Não se presumem novos gastos de cartão, aumento de renda, redução de juros, retirada de aluguel ou conciliações futuras. Confira possíveis duplicidades nos lançamentos manuais.',
      'Pendências até o fim do ciclo atual não são repetidas nos próximos ciclos; a projeção pressupõe a regularização antes do próximo ciclo. Consignados futuros são informativos; não se presume aumento da renda líquida.',
      'Aportes projetados são anteriores à contratação, limitados à sobra do ciclo e ao alvo de entrada própria + custos. Não aumentam automaticamente a entrada informada nem o saldo bancário.',
      'O poder de compra é teórico, com recursos e regras atuais, sem confirmação das condições futuras ou cotas não informadas.',
      `${p.unscheduledDebts} dívida(s) sem cronograma: revise despesas adicionais. ${p.recurrenceLimitReached ? 'Limite de geração de recorrências atingido.' : ''}`);
  }
  return { asOf: input.referenceDate, tables, notices, projectionCycles: projection?.options.cycles ?? 0 };
}
export type HousingReport = ReturnType<typeof buildHousingReport>;
