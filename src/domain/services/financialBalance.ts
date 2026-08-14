import type { Account } from '../entities/Account';
import type { FinancialTransaction } from '../entities/Transaction';

export interface FinancialBalanceSummary {
  consolidatedBalanceInCents: number;
  projectedBalanceInCents: number;
  pendingIncomeThroughPeriodEndInCents: number;
  pendingExpensesThroughPeriodEndInCents: number;
}

export function calculateFinancialBalanceSummary(
  accounts: Account[],
  transactions: FinancialTransaction[],
  periodEnd: string,
): FinancialBalanceSummary {
  const accountInitialBalanceInCents = accounts
    .filter(
      (account) =>
        account.isActive && account.initialBalanceDate <= periodEnd,
    )
    .reduce((total, account) => total + account.initialBalanceInCents, 0);

  const transactionsThroughPeriodEnd = transactions.filter(
    (transaction) => transaction.date <= periodEnd,
  );

  let accumulatedPaidIncomeInCents = 0;
  let accumulatedPaidExpensesInCents = 0;
  let pendingIncomeThroughPeriodEndInCents = 0;
  let pendingExpensesThroughPeriodEndInCents = 0;

  for (const transaction of transactionsThroughPeriodEnd) {
    if (transaction.status === 'paid') {
      if (transaction.type === 'income') {
        accumulatedPaidIncomeInCents += transaction.amountInCents;
      } else {
        accumulatedPaidExpensesInCents += transaction.amountInCents;
      }

      continue;
    }

    if (transaction.type === 'income') {
      pendingIncomeThroughPeriodEndInCents += transaction.amountInCents;
    } else {
      pendingExpensesThroughPeriodEndInCents += transaction.amountInCents;
    }
  }

  const consolidatedBalanceInCents =
    accountInitialBalanceInCents +
    accumulatedPaidIncomeInCents -
    accumulatedPaidExpensesInCents;

  const projectedBalanceInCents =
    consolidatedBalanceInCents +
    pendingIncomeThroughPeriodEndInCents -
    pendingExpensesThroughPeriodEndInCents;

  return {
    consolidatedBalanceInCents,
    projectedBalanceInCents,
    pendingIncomeThroughPeriodEndInCents,
    pendingExpensesThroughPeriodEndInCents,
  };
}
