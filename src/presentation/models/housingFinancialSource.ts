import type { RootState } from '../../application/store';

/** Compare the local data references, not values serialized into an export. */
export function housingFinancialSource(s: RootState) {
  return { accounts: s.accounts.items, categories: s.categories.items, transactions: s.transactions.items,
    creditCards: s.creditCards.items, creditCardPurchases: s.creditCardPurchases.items, creditCardPayments: s.creditCardPayments.items,
    debts: s.debts.items, incomeRecords: s.income.items, goals: s.goals.items,
    startDay: s.settings.financialMonthStartDay, lockMode: s.settings.appLockMode, hydrated: s.app.isHydrated };
}
export type HousingFinancialSource = ReturnType<typeof housingFinancialSource>;
export function sameHousingSource(a: HousingFinancialSource, b: HousingFinancialSource): boolean {
  return (Object.keys(a) as (keyof HousingFinancialSource)[]).every(k => a[k] === b[k]);
}

/** Confirmation is tied to the financial references and the simulated scenario. */
export function housingPremisesConfirmed(confirmation: { source: HousingFinancialSource; scenarioKey: string; revision: number } | null, source: HousingFinancialSource, scenarioKey: string, revision: number): boolean {
  return confirmation !== null && confirmation.scenarioKey === scenarioKey && confirmation.revision === revision && sameHousingSource(confirmation.source, source);
}
