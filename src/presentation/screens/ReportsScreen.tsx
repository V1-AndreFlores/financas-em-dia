import { useEffect, useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../application/navigation/AppNavigator';
import { AccountsSection } from '../components/AccountsSection';
import { CreditCardsSection } from '../components/CreditCardsSection';
import { DebtsSection } from '../components/DebtsSection';
import { useAppSelector } from '../../application/store/hooks';
import { getFinancialPeriod, getFinancialPeriodReferenceDate } from '../../shared/utils/financialPeriod';
import { FinancialPeriodNavigator } from '../components/FinancialPeriodNavigator';
import { FinancialStatementSection } from '../components/FinancialStatementSection';
import { HousingHealthSection } from '../components/HousingHealthSection';
import { AppHeader } from '../components/AppHeader';
import { AppScreen } from '../components/AppScreen';
import { ModuleBack, ModuleMenu, useModulePage, type ModuleItem } from '../components/ModuleMenu';

type ReportPage = 'accounts' | 'cards' | 'debts' | 'housing' | 'pdf';
const moneyMenu: readonly ModuleItem<ReportPage>[] = [
  { id: 'accounts', title: 'Contas', icon: 'wallet-outline', description: 'Saldos e limites bancários' },
  { id: 'cards', title: 'Cartões de crédito', icon: 'card-outline', description: 'Limites, faturas e vencimentos' },
  { id: 'debts', title: 'Dívidas e empréstimos', icon: 'cash-outline', description: 'Dívidas e propostas de quitação' },
];
const reportMenu: readonly ModuleItem<ReportPage>[] = [
  { id: 'pdf', title: 'Extrato em PDF', icon: 'document-text-outline', description: 'Consulte e exporte seus registros' },
];
const planningMenu: readonly ModuleItem<ReportPage>[] = [
  { id: 'housing', tone: 'brand', title: 'Minha casa própria', icon: 'home-outline', description: 'Minha Casa, Minha Vida e saúde financeira' },
];

export function ReportsScreen({ route, navigation }: BottomTabScreenProps<RootTabParamList, 'Relatorios'>) {
  const { page, open, close } = useModulePage<ReportPage>();
  const [target,setTarget] = useState<{cardId?:string;dueDate?:string;debtId?:string;installment?:number;revision:number}>({revision:0});
  useEffect(() => {
    if (route.params?.module) {
      const {module,cardId,dueDate,debtId,installment} = route.params;
      setTarget(previous => ({cardId,dueDate,debtId,installment,revision:previous.revision+1}));
      open(module); navigation.setParams({ module: undefined,cardId:undefined,dueDate:undefined,debtId:undefined,installment:undefined });
    }
  }, [route.params?.module,route.params?.cardId,route.params?.dueDate,route.params?.debtId,route.params?.installment,navigation,open]);
  const startDay = useAppSelector(state => state.settings.financialMonthStartDay);
  const monthOffset = useAppSelector(state => state.financialPeriod.monthOffset);
  const period = getFinancialPeriod(getFinancialPeriodReferenceDate(monthOffset), startDay);
  return <AppScreen key={page ?? 'menu'}>
    {page === null ? <>
      <AppHeader title="Finanças" subtitle="Organize, acompanhe e planeje seu dinheiro." />
      <ModuleMenu title="Meu dinheiro" items={moneyMenu} onSelect={id=>{setTarget(previous=>({revision:previous.revision+1}));open(id);}} />
      <ModuleMenu title="Planejamento financeiro" items={planningMenu} onSelect={open} />
      <ModuleMenu title="Documentos" items={reportMenu} onSelect={open} />
    </> : <>
      <ModuleBack label="Voltar a Finanças" onPress={close} />
      {(page === 'pdf')
        ? <FinancialPeriodNavigator title={[...moneyMenu, ...reportMenu, ...planningMenu].find(item => item.id === page)!.title} />
        : <AppHeader title={[...moneyMenu, ...reportMenu, ...planningMenu].find(item => item.id === page)!.title} />}
      {page === 'accounts' && <AccountsSection />}
      {page === 'cards' && <CreditCardsSection key={`cards-${target.revision}`} initialCardId={target.cardId} /> }
      {page === 'debts' && <DebtsSection key={`debts-${target.revision}`} initialDebtId={target.debtId} initialInstallment={target.installment} />}
      {page === 'housing' && <HousingHealthSection />}
      {page === 'pdf' && <FinancialStatementSection period={period} />}
    </>}
  </AppScreen>;
}
