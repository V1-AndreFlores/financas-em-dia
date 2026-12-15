import { commitCategory, store } from '../../application/store';
import { createId } from '../../shared/utils/createId';
import type { TransactionType } from '../../domain/entities/Transaction';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { todayIsoDate } from '../../shared/utils/date';
import { legacyIncomeCategory } from '../../domain/services/incomeManagement';
import { useAppSelector } from '../../application/store/hooks';
import { categoryShortcuts, type CategoryIcon } from '../../domain/services/categoryPreferences';
import { useMemo, useRef, useState, type ComponentProps } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FormTextInput } from './FormTextInput';
import { categoryChoiceRows, classificationCount } from '../models/categoryPresentation';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { CategoryMark } from './CategoryMark';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';

const empty: never[]=[];
interface ChoiceFieldProps {
  label: string;
  value: string;
  options: readonly { id: string; name: string; parentId?: string; color?:string; icon?:CategoryIcon; favorite?:boolean; sortOrder?:number; isActive?:boolean; usageId?:string }[];
  hierarchical?: boolean;
  createCategoryType?: TransactionType;
  onChange: (id: string) => void;
  icon?: ComponentProps<typeof Ionicons>['name'];
  compact?: boolean;
  errorMessage?:string;
}

export function ChoiceField({ label, value, options, onChange, icon, compact = false, hierarchical = false, createCategoryType, errorMessage }: ChoiceFieldProps) {
  const [creating,setCreating]=useState(false);
  const [newName,setNewName]=useState('');
  const [parentId,setParentId]=useState('');
  const [createError,setCreateError]=useState('');
  const [creatingBusy,setCreatingBusy]=useState(false);
  const createGuard=useRef(false);
  const expectedCategories=useRef(store.getState().categories.items);
  const [expanded, setExpanded] = useState(false);
  const [query,setQuery] = useState('');
  const [group,setGroup] = useState<string | null>(null);
  const { theme } = useAppTheme();
  const transactions=useAppSelector(s=>expanded&&hierarchical?s.transactions.items:empty);
  const purchases=useAppSelector(s=>expanded&&hierarchical?s.creditCardPurchases.items:empty);
  const incomeRecords=useAppSelector(s=>expanded&&hierarchical?s.income.items:empty);
  const categories=useAppSelector(s=>expanded&&hierarchical?s.categories.items:empty);
  const usageTransactions=useMemo(()=>[...transactions,...incomeRecords.flatMap(r=>r.receipts.filter(p=>p.status==='paid').map(p=>({categoryId:p.categoryId??legacyIncomeCategory(r,p,categories),status:p.status,date:p.date})))],[transactions,incomeRecords,categories]);
  const catalog = useMemo(() => hierarchical ? categoryChoiceRows(options,query,group) : null,[hierarchical,options,query,group]);
  const ordered=catalog?.ordered??options;
  const shortcuts=expanded&&hierarchical?categoryShortcuts(ordered,usageTransactions,purchases,5,todayIsoDate()):{favorites:[],used:[]};
  const byId = catalog?.byId??new Map(options.map(o=>[o.id,o]));
  const selected = byId.get(value);
  const normalized = catalog?.normalized??'';
  const rows = catalog?.rows??options;
  const close = () => { if(createGuard.current)return; setCreating(false);setCreateError(''); if (hierarchical) Keyboard.dismiss(); setExpanded(false);setQuery('');setGroup(null); };
  const select = (id:string) => {onChange(id);close();};
  const createDirty = creating && (newName !== query.trim() || !!parentId);
  const closeSelector = () => requestDiscard(createDirty,close,createGuard.current);
  const backToSelection = () => requestDiscard(createDirty,()=>setCreating(false),createGuard.current);
  const startCreate = () => { expectedCategories.current=store.getState().categories.items;setNewName(query.trim());setParentId('');setCreateError('');setCreating(true); };
  async function saveCategory(){
    if(!createCategoryType||createGuard.current||!newName.trim())return;
    createGuard.current=true;setCreatingBusy(true);setCreateError('');
    const id=createId(parentId?'subcategory':'category');
    try{
      await commitCategory({kind:'save',draft:{id,name:newName.trim(),type:createCategoryType,isDefault:false,isActive:true,createdAt:new Date().toISOString(),...(parentId?{parentId}:{})}},expectedCategories.current);
      createGuard.current=false;select(id);
    }catch(cause){setCreateError(cause instanceof Error?cause.message:'Não foi possível criar a categoria.');}
    finally{createGuard.current=false;setCreatingBusy(false);}
  }
  const selectedName = selected ? (selected.parentId && byId.has(selected.parentId) ? `${byId.get(selected.parentId)!.name} › ${selected.name}` : selected.name) : undefined;

  const shortcutRow = (title: string, items: typeof shortcuts.used) => items.length>0 && <View style={styles.shortcutGroup}>
    <AppText variant="caption" color="muted" style={{fontWeight:'600'}}>{title}</AppText>
    <View style={[styles.catalog,{borderColor:theme.colors.border,backgroundColor:theme.colors.surface}]}>
      {items.map((o,index)=><Pressable key={o.id} accessibilityRole="button" accessibilityState={{selected:o.id===value}} onPress={()=>select(o.id)}
        style={[styles.catalogRow,{borderTopWidth:index?StyleSheet.hairlineWidth:0,borderTopColor:theme.colors.border}]}>
        <CategoryMark category={o} parent={o.parentId?byId.get(o.parentId):undefined} compact/>
        <AppText style={styles.name}>{o.parentId&&byId.has(o.parentId)?`${byId.get(o.parentId)!.name} › ${o.name}`:o.name}</AppText>
        <Ionicons name={o.id===value?'checkmark':'chevron-forward'} size={18} color={theme.colors.primary}/>
      </Pressable>)}
    </View>
  </View>;
  return <View style={[styles.field, compact && { marginBottom: 10 }]}>
    <AppText style={styles.label}>{label}</AppText>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled: !options.length && !createCategoryType }}
      accessibilityLabel={`${label}: ${selectedName ?? 'Selecione'}`} accessibilityHint={errorMessage} disabled={!options.length && !createCategoryType}
      onPress={() => { if (expanded) { closeSelector(); return; } if (hierarchical) Keyboard.dismiss(); setExpanded(true); setQuery(''); setGroup(selected?.parentId ?? null); }}
      style={[styles.row, { borderColor: errorMessage ? theme.colors.expense : theme.colors.inputBorder, backgroundColor: theme.colors.surfaceSecondary }]}>
      {hierarchical&&selected&&selected.id!==''&&selected.id!=='all' ? <CategoryMark category={selected} parent={selected.parentId?byId.get(selected.parentId):undefined} compact/> : (selected?.icon||icon)&&<Ionicons name={(selected?.icon||icon)!} size={22} color={theme.colors.primary}/>}
      {!hierarchical&&selected?.color&&<View style={{width:12,height:12,borderRadius:6,backgroundColor:selected.color,borderColor:theme.colors.inputBorder,borderWidth:1}}/>}
      <AppText style={styles.name} color={selected ? 'default' : 'muted'}>{selectedName ?? (options.length ? 'Selecione' : 'Nenhuma opção disponível')}</AppText>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.colors.primary} />
    </Pressable>
    {!!errorMessage && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{errorMessage}</AppText>}
    {hierarchical && <FinancialFormSheet visible={expanded} title={creating?"Nova categoria":"Selecionar categoria"} busy={creatingBusy} onClose={closeSelector} fillHeight bodyKey={creating?"create":normalized}
      headerContent={creating?undefined:<><FormTextInput label="Pesquisar categoria ou subcategoria" value={query} onChangeText={setQuery} placeholder="Ex.: Farmácia, IOF" leadingIcon="search-outline" compact scrollIntoView={false}/>
        <AppText variant="caption" color="muted">Selecione o nome para usar a categoria ou a seta para consultar suas subcategorias.</AppText></>}>
    {creating ? <>
      <FormTextInput label="Nome" maxLength={50} value={newName} onChangeText={setNewName} editable={!creatingBusy} />
      <ChoiceField label="Categoria principal (opcional)" value={parentId} options={[{id:'',name:'Nova categoria principal'},...options.filter(o=>!o.parentId && o.isActive!==false && o.id && o.id!=='all')]} onChange={setParentId}/>
      <AppText variant="caption" color="muted">Disponível para {createCategoryType==='income'?'receitas':'despesas'}. A categoria será salva sem alterar os lançamentos anteriores.</AppText>
      {!!createError&&<AppText accessibilityRole="alert" color="expense">{createError}</AppText>}
      <AppButton title="Salvar e selecionar" disabled={!newName.trim()} isLoading={creatingBusy} fullWidth onPress={()=>void saveCategory()}/>
      <AppButton title="Voltar à seleção" variant="ghost" disabled={creatingBusy} fullWidth onPress={backToSelection}/>
    </> : <>
    {!!createCategoryType && <AppButton title="Criar categoria ou subcategoria" leadingIcon="add-circle-outline" variant="outline" fullWidth onPress={startCreate}/>}
    {!normalized && <>{shortcutRow('Favoritas',shortcuts.favorites)}{shortcutRow('Mais utilizadas',shortcuts.used)}<AppText variant="caption" color="muted">Todas as classificações</AppText></>}
    {rows.length>0 && <View style={[styles.catalog,{borderColor:theme.colors.border,backgroundColor:theme.colors.surface}]}>
      {rows.map((option,index) => {
        const children = options.filter(o=>o.parentId===option.id);
        const parent = option.parentId?byId.get(option.parentId):undefined;
        const nested = Boolean(parent&&!normalized);
        return <View key={option.id} style={[styles.catalogLine,{borderTopWidth:index?StyleSheet.hairlineWidth:0,borderTopColor:theme.colors.border,backgroundColor:option.id===value?theme.colors.accentSurface:nested?theme.colors.surfaceSecondary:theme.colors.surface}]}>
          <Pressable accessibilityRole="button" accessibilityState={{selected:option.id===value}} onPress={()=>select(option.id)} style={[styles.catalogRow,{flex:1,paddingLeft:nested?18:10}]}>
            {option.id!==''&&option.id!=='all'&&<CategoryMark category={option} parent={parent} compact/>}
            <View style={{flex:1,minWidth:0}}>
              <AppText style={{fontWeight:nested?'400':'600'}}>{parent&&normalized?`${parent.name} › ${option.name}`:option.name}</AppText>
              {children.length>0&& !normalized && <AppText variant="caption" color="muted">{classificationCount(children.length,true)}</AppText>}
            </View>
            {option.favorite&&<Ionicons name="star" color={theme.colors.warning} size={15}/>}
            {option.id===value&&<Ionicons name="checkmark" size={20} color={theme.colors.primary}/>}
          </Pressable>
          {children.length>0&&!normalized&&<Pressable accessibilityRole="button" accessibilityLabel={`Subcategorias de ${option.name}`} accessibilityState={{expanded:group===option.id}} onPress={()=>setGroup(group===option.id?null:option.id)} style={[styles.expandButton,{borderLeftColor:theme.colors.border}]}>
            <Ionicons name={group===option.id?'chevron-up':'chevron-down'} size={20} color={theme.colors.primary}/>
          </Pressable>}
        </View>;
      })}
    </View>}
    {rows.length===0 && <AppText color="muted">Nenhuma categoria encontrada.</AppText>}
    </>}
    </FinancialFormSheet>}
    {expanded && !hierarchical && rows.map(option=><Pressable key={option.id} accessibilityRole="button" accessibilityState={{selected:option.id===value}} onPress={()=>select(option.id)} style={[styles.row,{borderColor:theme.colors.border,backgroundColor:theme.colors.surface}]}>
      <AppText style={styles.name}>{option.name}</AppText>
      {option.id===value&&<Ionicons name="checkmark" size={20} color={theme.colors.primary}/>}
    </Pressable>)}
  </View>;
}
const styles = StyleSheet.create({
  field: { gap: 6, marginBottom: 16 },
  label: { fontWeight: '600' },
  row: { minHeight: designTokens.control.minHeight, borderWidth: 1, borderRadius: designTokens.radius.md, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, minWidth:0 },
  shortcutGroup: {gap:6,marginBottom:6},
  catalog: {borderWidth:1,borderRadius:designTokens.radius.md,overflow:'hidden'},
  catalogLine: {flexDirection:'row',alignItems:'stretch'},
  catalogRow: {minHeight:designTokens.control.minHeight,flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10,paddingVertical:8,minWidth:0},
  expandButton: {width:designTokens.control.minHeight,minHeight:designTokens.control.minHeight,alignItems:'center',justifyContent:'center',borderLeftWidth:StyleSheet.hairlineWidth},
});
