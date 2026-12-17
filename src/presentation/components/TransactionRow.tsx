import type { Category } from '../../domain/entities/Category';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { ConsolidatedMovement } from '../../domain/services/financialConsolidation';
import { formatCurrency } from '../../shared/utils/currency';
import { getTransactionSeriesLabel } from '../../shared/utils/transactionSeries';
import { transactionCategoryIcon, transactionDisplayStatus } from '../models/transactionList';
import { categoryVisualIcon } from '../models/categoryPresentation';
import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';

interface TransactionRowProps {
  transaction: ConsolidatedMovement;
  categoryName: string;
  category?: Category;
  parentCategory?: Category;
  accountName: string;
  reviewNote?: string;
  onPress?: () => void;
  selected?: boolean;
  groupedByDate?: boolean;
  card?: boolean;
}

export function TransactionRow({
  transaction,
  categoryName,
  category: classification,
  parentCategory,
  accountName,
  reviewNote,
  onPress,
  selected,
  groupedByDate = false,
  card = false,
}: TransactionRowProps) {
  const { theme } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const isExpense = transaction.type === 'expense';
  const color = transaction.transferId ? theme.colors.primary : isExpense ? theme.colors.expense : theme.colors.income;
  const seriesLabel = getTransactionSeriesLabel(transaction);
  const timingLabel = transaction.originalDueDate
    ? `Vencimento: ${isoDateToBr(transaction.originalDueDate)}${transaction.status === 'paid' ? ` · Efetivo: ${isoDateToBr(transaction.date)}` : transaction.plannedPaymentDate ? ` · Previsto: ${isoDateToBr(transaction.plannedPaymentDate)}` : ''}`
    : '';
  const status = transactionDisplayStatus(transaction, todayIsoDate());

  if (card) {
    const customIcon=!transaction.commitment&&!transaction.transferId&&!transaction.cardPaymentId&&!transaction.debtPaymentId&&classification?categoryVisualIcon(classification,parentCategory):undefined;
    const customColor=!transaction.commitment&&!transaction.transferId&&!transaction.cardPaymentId&&!transaction.debtPaymentId?classification?.color:undefined;
    const statusColor = theme.colors[status.tone];
    const stacked = width / Math.max(1, fontScale) < 365 || formatCurrency(transaction.amountInCents).length > 17;
    const category = transaction.commitment ? (transaction.commitment.kind === 'card' ? 'Fatura de cartão' : 'Parcela de dívida') : transaction.debtPaymentId ? 'Dívida' : transaction.cardPaymentId ? 'Fatura' : transaction.transferId ? (isExpense ? 'Transferência enviada' : 'Transferência recebida') : categoryName;
    const managed = transaction.commitment || transaction.incomeReceiptId || transaction.debtPaymentId || transaction.cardPaymentId;
    return <Pressable
      onPress={onPress}
      accessibilityRole={selected !== undefined ? 'checkbox' : onPress ? 'button' : undefined}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      style={({ pressed }) => [cardStyles.card, { backgroundColor: selected ? theme.colors.accentSurface : theme.colors.surface, borderColor: selected ? theme.colors.primary : theme.colors.border, opacity: pressed && onPress ? 0.8 : 1 }]}
    >
      <View style={[cardStyles.icon, { backgroundColor: `${color}18` }]}>
        <Ionicons name={selected !== undefined ? (selected ? 'checkbox-outline' : 'square-outline') : (transaction.commitment ? (transaction.commitment.kind === 'card' ? 'card-outline' : 'cash-outline') : customIcon??transactionCategoryIcon({...transaction,categoryId:parentCategory?.id??transaction.categoryId}))} size={25} color={color}/>
      </View>
      <View style={[cardStyles.main, stacked && cardStyles.stacked]}>
        <View style={cardStyles.text}>
          <AppText style={cardStyles.description}>{transaction.description}</AppText>
          <View style={{flexDirection:'row',alignItems:'center',gap:5}}>{customColor&&<View style={{width:10,height:10,borderRadius:5,backgroundColor:customColor,borderWidth:1,borderColor:theme.colors.inputBorder}}/>}<AppText variant="caption" color="muted" style={{flexShrink:1}}>{category}</AppText></View>
          <View style={cardStyles.account}><Ionicons name="wallet-outline" color={theme.colors.muted} size={15}/><AppText variant="caption" color="muted" style={cardStyles.accountText}>{accountName}</AppText></View>
          {seriesLabel && <AppText variant="caption" color="muted">{seriesLabel}</AppText>}
          {!!timingLabel && <AppText variant="caption" color="muted">{timingLabel}</AppText>}
          {transaction.estimatedAmount && <AppText variant="caption" color="muted">Valor estimado</AppText>}
          {reviewNote && <AppText variant="caption" style={{color:theme.colors.warning}}>{reviewNote}</AppText>}
          {!!managed && <AppText variant="caption" color="muted">Gerenciado no módulo correspondente</AppText>}
        </View>
        <View style={[cardStyles.amount, stacked && cardStyles.amountStacked]}>
          <AppText style={[cardStyles.money, { color }]}>{isExpense ? '-' : '+'} {formatCurrency(transaction.amountInCents)}</AppText>
          <View style={[cardStyles.status, { borderColor: `${statusColor}88`, backgroundColor: `${statusColor}12` }]}>
            <Ionicons name={transaction.status === 'paid' ? 'checkmark' : 'time-outline'} size={15} color={statusColor}/>
            <AppText variant="caption" style={{ color: statusColor, fontWeight: '600', flexShrink: 1 }}>{status.label}</AppText>
          </View>
        </View>
      </View>
    </Pressable>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={selected !== undefined ? 'checkbox' : onPress ? 'button' : undefined}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      style={({ pressed }) => [
        styles.container,
        {
          borderBottomColor: theme.colors.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: `${color}18` }]}>
        <Ionicons
          name={selected !== undefined ? (selected ? 'checkbox-outline' : 'square-outline') : transaction.transferId ? 'swap-horizontal-outline' : isExpense ? 'arrow-down-outline' : 'arrow-up-outline'}
          size={20}
          color={color}
        />
      </View>

      <View style={styles.content}>
        <AppText style={styles.description} numberOfLines={1}>
          {transaction.description}
        </AppText>
        <AppText variant="caption" color="muted" numberOfLines={2}>
          {transaction.incomeReceiptId ? `${categoryName} · histórico em Ajustes` : transaction.debtPaymentId ? 'Dívida · correção em Finanças' : transaction.cardPaymentId ? 'Fatura · correção em Finanças' : transaction.transferId ? (isExpense ? 'Transferência enviada' : 'Transferência recebida') : categoryName} · {accountName}{groupedByDate ? '' : ` · ${isoDateToBr(transaction.date)}`}
          {seriesLabel ? ` · ${seriesLabel}` : ''}
          {transaction.estimatedAmount ? ' · Valor estimado' : ''}
        </AppText>
      {!!timingLabel && <AppText variant="caption" color="muted">{timingLabel}</AppText>}
      </View>

      <View style={styles.amountContainer}>
        <AppText style={[styles.amount, { color }]}>
          {isExpense ? '-' : '+'} {formatCurrency(transaction.amountInCents)}
        </AppText>
        <AppText
          variant="caption"
          style={{
            color:
              transaction.status === 'paid'
                ? theme.colors.muted
                : theme.colors.warning,
          }}
        >
          {status.label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  amount: {
    fontSize: 14,
    fontWeight: '700',
  },
  amountContainer: {
    alignItems: 'flex-end',
    marginLeft: 10,
  },
  container: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    paddingVertical: 14,
  },
  content: {
    flex: 1,
    marginLeft: 12,
  },
  description: {
    fontWeight: '600',
    marginBottom: 3,
  },
  icon: {
    alignItems: 'center',
    borderRadius: 10,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
});

const cardStyles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 15, padding: 11, gap: 10, minHeight: 76 },
  icon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  description: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  accountText: { flex: 1 },
  amount: { flexShrink: 1, maxWidth: '54%', alignItems: 'flex-end', gap: 5 },
  amountStacked: { maxWidth: '100%', alignItems: 'flex-start' },
  money: { fontSize: 16, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 20, paddingHorizontal: 7, paddingVertical: 3, gap: 4 },
});
