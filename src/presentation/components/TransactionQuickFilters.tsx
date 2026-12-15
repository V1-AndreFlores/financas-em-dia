import { StyleSheet, View } from 'react-native';
import { ChoiceField } from './ChoiceField';
import type { TransactionAdvancedFilters } from './TransactionFiltersModal';

interface Props {
  filters: Pick<TransactionAdvancedFilters, 'type' | 'status'>;
  onChange: (value: Pick<TransactionAdvancedFilters, 'type' | 'status'>) => void;
}
const types = [{ id: 'all', name: 'Todos' }, { id: 'income', name: 'Receitas' }, { id: 'expense', name: 'Despesas' }, { id: 'transfer', name: 'Transferências' }] as const;
const statuses = [{ id: 'all', name: 'Todas' }, { id: 'pending', name: 'Pendentes' }, { id: 'paid', name: 'Pagos / recebidos' }] as const;
export function TransactionQuickFilters({ filters, onChange }: Props) {
  return <View style={styles.group}>
    <View style={styles.field}><ChoiceField compact label="Tipo" value={filters.type} options={[...types]} onChange={value => { if (types.some(t => t.id === value)) onChange({...filters, type: value as Props['filters']['type']}); }} /></View>
    <View style={styles.field}><ChoiceField compact label="Situação" value={filters.status} options={[...statuses]} onChange={value => { if (statuses.some(t => t.id === value)) onChange({...filters, status: value as Props['filters']['status']}); }} /></View>
  </View>;
}
const styles = StyleSheet.create({ group: {flexDirection: 'row', flexWrap: 'wrap', gap: 8}, field: { flex: 1, minWidth: 140 } });
