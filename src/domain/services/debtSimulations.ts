/** Modelo Price mensal simplificado, sem IOF, seguros, tarifas ou regras do credor. */
interface PriceScenario {
  installmentInCents: number;
  lastInstallmentInCents: number;
  months: number;
  futureTotalInCents: number;
  interestInCents: number;
}

const MAX_PRINCIPAL = 1_000_000_000_000;
function integer(n: number, min: number, max: number) {
  return Number.isSafeInteger(n) && n >= min && n <= max;
}
function monthlyInterest(balance: number, rate: number): number {
  return Number((BigInt(balance) * BigInt(rate) + 5000n) / 10000n);
}
function schedule(principal: number, rate: number, payment: number, maxMonths: number): PriceScenario | null {
  let balance = principal;
  let total = 0;
  for (let month = 1; month <= maxMonths; month++) {
    const interest = monthlyInterest(balance, rate);
    if (payment <= interest) return null;
    const actual = Math.min(payment, balance + interest);
    balance += interest - actual;
    total += actual;
    if (!Number.isSafeInteger(total)) throw new Error('Total fora do intervalo suportado.');
    if (balance === 0) return { installmentInCents: payment, lastInstallmentInCents: actual, months: month,
      futureTotalInCents: total, interestInCents: total - principal };
  }
  return null;
}

/** Menor prestação em centavos que liquida o saldo dentro do prazo informado. */
function fixedTerm(principal: number, rate: number, months: number): PriceScenario {
  if (principal === 0) return { installmentInCents: 0, lastInstallmentInCents: 0, months: 0, futureTotalInCents: 0, interestInCents: 0 };
  let low = 1;
  let high = principal + monthlyInterest(principal, rate);
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (schedule(principal, rate, mid, months)) high = mid;
    else low = mid + 1;
  }
  return schedule(principal, rate, low, months)!;
}

export function simulateDebtPrice(principal: number, monthlyInterestBasisPoints: number, months: number, amortization: number) {
  if (!integer(principal, 1, MAX_PRINCIPAL) || !integer(monthlyInterestBasisPoints, 0, 10000) ||
      !integer(months, 1, 1200) || !integer(amortization, 0, principal)) {
    throw new Error('Informe saldo, taxa mensal de 0 a 100%, prazo de 1 a 1200 meses e amortização até o saldo.');
  }
  const baseline = fixedTerm(principal, monthlyInterestBasisPoints, months);
  const after = principal - amortization;
  const reducePayment = fixedTerm(after, monthlyInterestBasisPoints, months);
  const reduceTerm = after === 0 ? reducePayment : schedule(after, monthlyInterestBasisPoints, baseline.installmentInCents, months)!;
  return { baseline, reducePayment, reduceTerm, balanceAfterInCents: after, amortizationInCents: amortization,
    interestSavedReducingPaymentInCents: baseline.interestInCents - reducePayment.interestInCents,
    interestSavedReducingTermInCents: baseline.interestInCents - reduceTerm.interestInCents };
}

export function simulateDebtPayoff(balance: number, discount: number, charges: number) {
  if (!integer(balance, 1, Number.MAX_SAFE_INTEGER) || !integer(discount, 0, Number.MAX_SAFE_INTEGER) ||
      !integer(charges, 0, Number.MAX_SAFE_INTEGER) || !Number.isSafeInteger(balance + charges) || discount > balance + charges) {
    throw new Error('Informe saldo, desconto e encargos coerentes.');
  }
  return { balanceInCents: balance, discountInCents: discount, chargesInCents: charges,
    payoffInCents: balance + charges - discount, netDiscountInCents: discount - charges };
}
