import { useState } from 'react';
import { View } from 'react-native';
import type { Debt } from '../../domain/entities/Debt';
import { debtInstallments, debtOutstanding } from '../../domain/services/debtPayments';
import { simulateDebtPayoff, simulateDebtPrice } from '../../domain/services/debtSimulations';
import { formatCurrency } from '../../shared/utils/currency';
import { todayIsoDate } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';

type PriceResult = ReturnType<typeof simulateDebtPrice>;
type PayoffResult = ReturnType<typeof simulateDebtPayoff>;

export function DebtSimulationSection({ debt }: { debt: Debt }) {
  const [visible, setVisible] = useState(false);
  const [kind, setKind] = useState<'price' | 'payoff'>('price');
  const [principal, setPrincipal] = useState(0);
  const [rate, setRate] = useState('');
  const [months, setMonths] = useState('');
  const [amortization, setAmortization] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [charges, setCharges] = useState(0);
  const [price, setPrice] = useState<PriceResult | null>(null);
  const [payoff, setPayoff] = useState<PayoffResult | null>(null);
  const [error, setError] = useState('');
  const outstanding = debtOutstanding(debt);
  const pending = debtInstallments(debt, todayIsoDate()).filter(p => p.outstandingInCents > 0);
  const nominal = pending.reduce((sum, p) => sum + p.outstandingInCents, 0);
  function resetResults() { setPrice(null); setPayoff(null); setError(''); }
  function open() {
    setPrincipal(outstanding); setRate(debt.monthlyInterestBasisPoints === undefined ? '' : (debt.monthlyInterestBasisPoints / 100).toFixed(2).replace('.', ','));
    setMonths(pending.length ? String(pending.length) : ''); setAmortization(0); setDiscount(0); setCharges(0);
    setKind('price'); resetResults(); setVisible(true);
  }
  function calculate() {
    resetResults();
    try {
      if (kind === 'payoff') setPayoff(simulateDebtPayoff(principal, discount, charges));
      else {
        if (!/^\d{1,3}([,.]\d{1,2})?$/.test(rate.trim()) || !/^\d{1,4}$/.test(months.trim())) throw new Error('Informe taxa mensal e prazo válidos.');
        setPrice(simulateDebtPrice(principal, Math.round(Number(rate.replace(',', '.')) * 100), Number(months), amortization));
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Simulação inválida.'); }
  }
  if (debt.settlement || outstanding <= 0) return null;
  return <View style={{ gap: 8 }}>
    <AppButton title="Simular amortização ou quitação" variant="outline" leadingIcon="calculator-outline" onPress={open} fullWidth />
    <FinancialFormSheet visible={visible} title="Simulações financeiras" onClose={() => setVisible(false)} busy={false}>
      <AppText color="muted">Apenas estimativas locais. Não altera os dados nem representa proposta de crédito.</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <FilterChip label="Amortização Price" selected={kind === 'price'} onPress={() => { setKind('price'); resetResults(); }} />
        <FilterChip label="Quitação com desconto" selected={kind === 'payoff'} onPress={() => { setKind('payoff'); resetResults(); }} />
      </View>
      <AppText variant="caption">Saldo informado após reduções: {formatCurrency(outstanding)} · Parcelas em aberto (nominal): {formatCurrency(nominal)}</AppText>
      <MoneyInput label="Saldo para simulação" emphasis valueInCents={principal} onChangeValue={value => { setPrincipal(value); resetResults(); }} />
      {kind === 'price' ? <>
        <AppText variant="caption" color="muted">Modelo de parcelas mensais fixas, primeira prestação em um mês, juros sobre saldo, amortização imediata e última prestação ajustada. Não considera CET, seguros, mora, carência ou SAC. O cronograma real pode divergir.</AppText>
        <FormTextInput label="Taxa mensal (%)" value={rate} onChangeText={value => { setRate(value); resetResults(); }} keyboardType="decimal-pad" maxLength={6} />
        <FormTextInput label="Prazo em meses" value={months} onChangeText={value => { setMonths(value); resetResults(); }} keyboardType="number-pad" maxLength={4} />
        <MoneyInput label="Amortização extraordinária" valueInCents={amortization} onChangeValue={value => { setAmortization(value); resetResults(); }} />
        {price && <>
          <AppCard emphasis style={{ gap: 4 }}>
            <AppText variant="caption" color="muted">Saldo após amortização</AppText>
            <AppText variant="hero">{formatCurrency(price.balanceAfterInCents)}</AppText>
          </AppCard>
          {([{ label: 'Referência simulada sem amortização', value: price.baseline, upfront: 0, saving: 0 },
            { label: 'Reduzir valor da parcela', value: price.reducePayment, upfront: price.amortizationInCents, saving: price.interestSavedReducingPaymentInCents },
            { label: 'Reduzir prazo', value: price.reduceTerm, upfront: price.amortizationInCents, saving: price.interestSavedReducingTermInCents }]).map(s => <AppCard key={s.label} style={{ gap: 4 }}>
            <AppText variant="subtitle">{s.label}</AppText>
            <AppText variant="caption">{s.value.months} meses · Prestação estimada</AppText>
            <AppText variant="title">{formatCurrency(s.value.installmentInCents)}</AppText>
            <AppText variant="caption">Última: {formatCurrency(s.value.lastInstallmentInCents)} · Juros: {formatCurrency(s.value.interestInCents)}</AppText>
            <AppText variant="caption">Total (inclui amortização): {formatCurrency(s.value.futureTotalInCents + s.upfront)}</AppText>
            {s.upfront > 0 && <AppText variant="caption">{s.saving >= 0 ? 'Economia de juros estimada frente à referência' : 'Acréscimo estimado de juros frente à referência'}: {formatCurrency(Math.abs(s.saving))}</AppText>}
          </AppCard>)}
        </>}
      </> : <>
        <MoneyInput label="Desconto hipotético" valueInCents={discount} onChangeValue={value => { setDiscount(value); resetResults(); }} />
        <MoneyInput label="Encargos hipotéticos" valueInCents={charges} onChangeValue={value => { setCharges(value); resetResults(); }} />
        {payoff && <>
          <AppCard emphasis style={{ gap: 4 }}>
            <AppText variant="caption" color="muted">Quitação estimada</AppText>
            <AppText variant="hero">{formatCurrency(payoff.payoffInCents)}</AppText>
          </AppCard>
          <AppText>Desconto líquido sobre o saldo: {formatCurrency(payoff.netDiscountInCents)}</AppText>
          <AppText variant="caption" color="muted">Confirme o saldo e o desconto com o credor antes de registrar uma quitação real.</AppText>
        </>}
      </>}
      {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
      <AppButton title="Calcular cenários" onPress={calculate} fullWidth />
      <AppButton title="Fechar" variant="ghost" onPress={() => setVisible(false)} fullWidth />
    </FinancialFormSheet>
  </View>;
}
