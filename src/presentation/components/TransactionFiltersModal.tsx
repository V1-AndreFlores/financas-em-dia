import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import type { Account } from '../../domain/entities/Account';
import type { Category } from '../../domain/entities/Category';
import type {
  TransactionStatus,
  TransactionType,
} from '../../domain/entities/Transaction';
import {
  brDateToIso,
  getBrDateValidationError,
  isoDateToBr,
} from '../../shared/utils/date';
import type { FinancialPeriod } from '../../shared/utils/financialPeriod';
import { AppButton } from './AppButton';
import { KeyboardAwareScrollView } from './KeyboardAwareScrollView';
import { AppModal } from './AppModal';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { ChoiceField } from './ChoiceField';
import { transactionFilterChoices } from '../models/transactionList';
import { MoneyInput } from './MoneyInput';
import { useAppTheme } from '../theme/AppThemeProvider';

export type TransactionPeriodScope = 'cycle' | 'all' | 'custom';

export interface TransactionAdvancedFilters {
  periodScope: TransactionPeriodScope;
  type: 'all' | 'transfer' | TransactionType;
  status: 'all' | TransactionStatus;
  categoryId: string | null;
  accountId: string | null;
  minimumAmountInCents: number;
  maximumAmountInCents: number;
  customStartDate: string | null;
  customEndDate: string | null;
}

export const defaultTransactionAdvancedFilters: TransactionAdvancedFilters = {
  periodScope: 'cycle',
  type: 'all',
  status: 'all',
  categoryId: null,
  accountId: null,
  minimumAmountInCents: 0,
  maximumAmountInCents: 0,
  customStartDate: null,
  customEndDate: null,
};

interface TransactionFiltersModalProps {
  visible: boolean;
  value: TransactionAdvancedFilters;
  period: FinancialPeriod;
  accounts: Account[];
  categories: Category[];
  onApply: (filters: TransactionAdvancedFilters) => void;
  onRequestClose: () => void;
  onValidationError: (title: string, message: string) => void;
}

export function TransactionFiltersModal({
  visible,
  value,
  period,
  accounts,
  categories,
  onApply,
  onRequestClose,
  onValidationError,
}: TransactionFiltersModalProps) {
  const { theme } = useAppTheme();
  const { height, width, fontScale } = useWindowDimensions();
  const wide = width / Math.max(1, fontScale) >= 365;
  const pinActions = height / Math.max(1, fontScale) >= 560;
  const [draft, setDraft] = useState(value);
  const [choiceRevision, setChoiceRevision] = useState(0);
  const [startDate, setStartDate] = useState(isoDateToBr(period.start));
  const [endDate, setEndDate] = useState(isoDateToBr(period.end));

  useEffect(() => {
    if (!visible) {
      return;
    }

    setDraft(value);
    setChoiceRevision(current => current + 1);
    setStartDate(isoDateToBr(value.customStartDate ?? period.start));
    setEndDate(isoDateToBr(value.customEndDate ?? period.end));
  }, [period.end, period.start, value, visible]);

  const apply = () => {
    let customStartDate: string | null = null;
    let customEndDate: string | null = null;

    if (draft.periodScope === 'custom') {
      const startDateError = getBrDateValidationError(startDate);
      const endDateError = getBrDateValidationError(endDate);
      customStartDate = brDateToIso(startDate);
      customEndDate = brDateToIso(endDate);

      if (startDateError || endDateError || !customStartDate || !customEndDate) {
        onValidationError(
          'Período inválido',
          startDateError ?? endDateError ?? 'Informe datas válidas.',
        );
        return;
      }

      if (customStartDate > customEndDate) {
        onValidationError(
          'Período inválido',
          'A data inicial deve ser anterior ou igual à data final.',
        );
        return;
      }
    }

    if (
      draft.maximumAmountInCents > 0 &&
      draft.minimumAmountInCents > draft.maximumAmountInCents
    ) {
      onValidationError(
        'Faixa de valor inválida',
        'O valor mínimo não pode ser maior que o valor máximo.',
      );
      return;
    }

    onApply({ ...draft, customStartDate, customEndDate });
  };

  // In short viewports (including resized keyboard layouts), keep all actions reachable by scrolling.
  const actions = (
    <View style={[styles.actions, { borderTopColor: theme.colors.border }]}>
        <AppButton title="Aplicar filtros" onPress={apply} fullWidth />
        <View style={[styles.secondaryActions, !wide && styles.stacked]}>
          <AppButton
            title="Limpar filtros"
            variant="secondary"
            style={[styles.footerButton, !wide && styles.footerButtonStacked]}
            onPress={() => {
              setDraft(defaultTransactionAdvancedFilters);
              setChoiceRevision(current => current + 1);
              setStartDate(isoDateToBr(period.start));
              setEndDate(isoDateToBr(period.end));
            }}
          />
          <AppButton title="Cancelar" variant="ghost" onPress={onRequestClose} style={[styles.footerButton, !wide && styles.footerButtonStacked]} />
        </View>
      </View>
  );

  return (
    <AppModal
      visible={visible}
      presentation="bottom"
      onRequestClose={onRequestClose}
      dismissOnBackdropPress={false}
      maxWidth={680}
      contentStyle={{
        maxHeight: height * 0.92,
        flexShrink: 1,
        paddingBottom: theme.spacing.md,
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.sm,
      }}
    >
      <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
      <AppText variant="title" style={styles.title}>
        Filtros avançados
      </AppText>
      <AppText color="muted" style={styles.description}>
        Combine período, situação, categoria, conta e faixa de valor.
      </AppText>

      <KeyboardAwareScrollView style={styles.scroll} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
        <AppText style={styles.sectionLabel}>Período</AppText>
        <View style={styles.chips}>
          <FilterChip
            label="Ciclo selecionado"
            selected={draft.periodScope === 'cycle'}
            onPress={() => setDraft((current) => ({ ...current, periodScope: 'cycle' }))}
          />
          <FilterChip
            label="Todos"
            selected={draft.periodScope === 'all'}
            onPress={() => setDraft((current) => ({ ...current, periodScope: 'all' }))}
          />
          <FilterChip
            label="Personalizado"
            selected={draft.periodScope === 'custom'}
            onPress={() => setDraft((current) => ({ ...current, periodScope: 'custom' }))}
          />
        </View>

        {draft.periodScope === 'custom' ? (
          <View style={styles.twoColumns}>
            <View style={styles.column}>
              <DateInput
                label="Data inicial"
                onChangeText={setStartDate}
                value={startDate}
              />
            </View>
            <View style={styles.column}>
              <DateInput
                label="Data final"
                onChangeText={setEndDate}
                value={endDate}
              />
            </View>
          </View>
        ) : null}

        <AppText style={styles.sectionLabel}>Tipo</AppText>
        <View style={styles.chips}>
          {(['all', 'expense', 'income', 'transfer'] as const).map((type) => (
            <FilterChip
              key={type}
              label={type === 'all' ? 'Todos' : type === 'expense' ? 'Despesas' : type === 'transfer' ? 'Transferências' : 'Receitas'}
              selected={draft.type === type}
              onPress={() => setDraft((current) => ({ ...current, type }))}
            />
          ))}
        </View>

        <AppText style={styles.sectionLabel}>Situação</AppText>
        <View style={styles.chips}>
          {(['all', 'paid', 'pending'] as const).map((status) => (
            <FilterChip
              key={status}
              label={status === 'all' ? 'Todas' : status === 'paid' ? 'Pagos ou recebidos' : 'Pendentes'}
              selected={draft.status === status}
              onPress={() => setDraft((current) => ({ ...current, status }))}
            />
          ))}
        </View>

        <ChoiceField
          key={`category-${choiceRevision}`}
          label="Categoria"
          value={draft.categoryId ?? ''}
          hierarchical options={[{id:'',name:'Todas'},...categories.map(c=>({id:c.id,color:c.color,icon:c.icon,favorite:c.favorite,sortOrder:c.sortOrder,isActive:c.isActive,name:c.isActive?c.name:`${c.name} (inativa)`,parentId:c.parentId}))]}
          onChange={id => setDraft(current => ({ ...current, categoryId: id || null }))}
        />
        <ChoiceField
          key={`account-${choiceRevision}`}
          label="Conta ou carteira"
          value={draft.accountId ?? ''}
          options={transactionFilterChoices(accounts, draft.accountId, true)}
          onChange={id => setDraft(current => ({ ...current, accountId: id || null }))}
        />

        <View style={styles.twoColumns}>
          <View style={styles.column}>
            <MoneyInput
              label="Valor mínimo"
              valueInCents={draft.minimumAmountInCents}
              onChangeValue={(minimumAmountInCents) =>
                setDraft((current) => ({ ...current, minimumAmountInCents }))
              }
            />
          </View>
          <View style={styles.column}>
            <MoneyInput
              label="Valor máximo"
              valueInCents={draft.maximumAmountInCents}
              onChangeValue={(maximumAmountInCents) =>
                setDraft((current) => ({ ...current, maximumAmountInCents }))
              }
            />
          </View>
        </View>

        {!pinActions && actions}
      </KeyboardAwareScrollView>
      {pinActions && actions}
    </AppModal>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    flexShrink: 0,
  },
  secondaryActions: { flexDirection: 'row', gap: 6 },
  stacked: { flexDirection: 'column' },
  footerButton: { flex: 1, paddingHorizontal: 8 },
  footerButtonStacked: { flex: 0, width: '100%' },
  scroll: { flexShrink: 1, flexGrow: 0, minHeight: 0 },
  sectionLabel: { fontWeight: '600', marginBottom: 6 },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  column: {
    flex: 1,
    minWidth: 140,
  },
  description: {
    marginBottom: 12,
  },
  handle: {
    alignSelf: 'center',
    borderRadius: 999,
    height: 4,
    marginBottom: 8,
    width: 46,
  },
  title: {
    marginBottom: 6,
  },
  twoColumns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
});
