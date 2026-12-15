import { Ionicons } from '@expo/vector-icons';
import { compareCategoryOrder } from '../../domain/services/categoryPreferences';
import { useAppTheme } from '../theme/AppThemeProvider';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { classificationCount, classificationSubtitle } from '../models/categoryPresentation';
import { CategoryMark } from './CategoryMark';
import { designTokens } from '../theme/designTokens';
import { commitCategory, commitSubcategoryReclassification, store, type RootState } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { Category } from '../../domain/entities/Category';
import { addMissingDefaults, normalizedCategoryName } from '../../domain/services/categoryCatalog';
import { categoryUsage, isProtectedCategory, type CategoryOperation } from '../../domain/services/categoryManagement';
import { addMissingSubcategories } from '../../domain/services/subcategoryCatalog';
import { categoryPath, hierarchicalChoices, supportsCategoryType } from '../../domain/services/categoryHierarchy';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppDialog } from './AppDialog';
import { AppText } from './AppText';
import { CategoryFormModal } from './CategoryFormModal';
import { ChoiceField } from './ChoiceField';
import { FinancialFormSheet } from './FinancialFormSheet';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';

export function CategorySettingsSection() {
  const {theme}=useAppTheme();
  const categories = useAppSelector(s => s.categories.items);
  const incomeRecords=useAppSelector(s=>s.income.items);
  const transactions = useAppSelector(s => s.transactions.items);
  const budgets = useAppSelector(s => s.budgets.items);
  const creditCardPurchases = useAppSelector(s => s.creditCardPurchases.items);
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const [query, setQuery] = useState('');
  const [expanded,setExpanded] = useState<string|null>(null);
  const [actionId,setActionId] = useState<string|null>(null);
  const [editor, setEditor] = useState<{ category: Category | null; parent:Category|null; expected: Category[] } | null>(null);
  const [confirm, setConfirm] = useState<{ operation: CategoryOperation; title: string; message: string; expected: Category[] } | null>(null);
  const [reclassify,setReclassify] = useState<{source:Category; expected:RootState}|null>(null);
  const [destination,setDestination] = useState('');
  const [review,setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const usage = (id: string) => categoryUsage({ transactions, budgets, creditCardPurchases, incomeRecords }, id);
  const normalized = normalizedCategoryName(query);
  const matchesStatus = (c:Category) => status==='all'||c.isActive===(status==='active');
  const matchesType = (c:Category) => c.type===type||c.type==='both';
  const matchesName = (c:Category) => normalizedCategoryName(c.name).includes(normalized);
  const sorted = (items:Category[])=>items.sort(compareCategoryOrder);
  const childrenOf = (id:string) => sorted(categories.filter(c=>c.parentId===id));
  const visibleChildren = (parent:Category) => childrenOf(parent.id).filter(c=>matchesType(c)&&matchesStatus(c)&&(matchesName(parent)||matchesName(c)));
  const visible = sorted(categories.filter(c=>!c.parentId && matchesType(c) && ((matchesStatus(c)&&matchesName(c))||visibleChildren(c).length>0)));
  const missing = addMissingDefaults(categories).length - categories.length;
  const missingChildren = addMissingSubcategories(categories).length-categories.length;
  const openEditor = (category: Category | null,parent:Category|null=null) => { setError(''); setNotice(''); setActionId(null); setEditor({ category,parent,expected: categories }); };
  const request = (operation: CategoryOperation, title: string, message: string) => {
    setNotice(''); setError(''); setConfirm({ operation, title, message, expected: categories });
  };
  const run = async (operation: CategoryOperation, expected: Category[]) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(''); setNotice('');
    try {
      await commitCategory(operation, expected);
      setEditor(null); setConfirm(null); setActionId(null);
      setNotice(operation.kind === 'restoreDefaults' ? 'Categorias padrão ausentes restauradas.' : operation.kind === 'restoreSubcategories' ? 'Subcategorias padrão ausentes restauradas.' : operation.kind === 'delete' ? 'Classificação excluída.' : operation.kind === 'toggle' ? operation.active ? 'Classificação reativada.' : 'Classificação desativada. Histórico preservado.' : 'Classificação salva.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar a categoria.');
      if (operation.kind !== 'save') setConfirm(null);
    } finally { busyRef.current = false; setBusy(false); }
  };
  const startReclassify = (source:Category) => {setActionId(null);setDestination('');setReview(false);setError('');setNotice('');setReclassify({source,expected:store.getState()});};
  const finishReclassify = async () => {
    if(!reclassify||busyRef.current||!destination||!review)return;
    busyRef.current=true;setBusy(true);setError('');
    try {await commitSubcategoryReclassification(reclassify.source.id,destination,reclassify.expected);setReclassify(null);setNotice('Vínculos reclassificados. Valores e datas preservados; a subcategoria original ainda existe.');}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível reclassificar os vínculos.');setReview(false);}
    finally{busyRef.current=false;setBusy(false);}
  };
  const rowHeading = (c: Category, parent: Category | null, subtitle?: string) => <>
    <CategoryMark category={c} parent={parent ?? undefined} compact={Boolean(parent)}/>
    <View style={styles.rowText}>
      <AppText style={styles.name}>{c.name}</AppText>
      {subtitle && <AppText variant="caption" color="muted">{subtitle}</AppText>}
    </View>
    {c.favorite && <Ionicons name="star" size={16} color={theme.colors.warning} accessibilityLabel="Favorita"/>}
  </>;
  const menuButton = (c: Category) => <Pressable accessibilityRole="button" accessibilityLabel={`Opções de ${c.name}`}
    accessibilityState={{expanded: actionId === c.id, disabled: busy}} disabled={busy}
    onPress={() => setActionId(actionId === c.id ? null : c.id)}
    style={({pressed}) => [styles.iconButton, {backgroundColor: actionId === c.id ? theme.colors.accentSurface : theme.colors.surface, opacity: pressed ? 0.7 : 1}]}>
    <Ionicons name={actionId === c.id ? 'close-outline' : 'ellipsis-horizontal'} color={theme.colors.primary} size={22}/>
  </Pressable>;
  const actions = (c:Category, parent:Category|null=null) => {
    const linked=usage(c.id), protectedCategory=isProtectedCategory(c.id), children=childrenOf(c.id);
    const child=Boolean(parent);
    return <View style={[styles.actionsPanel, { backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.border }]}>
      <AppText variant="caption" color="muted">{c.type === 'both' ? 'Despesa e receita' : c.type === 'expense' ? 'Despesa' : 'Receita'} · {c.isActive ? 'Ativa' : 'Inativa'} · {c.isDefault ? 'Padrão' : 'Personalizada'}</AppText>
      {protectedCategory && <AppText variant="caption" color="muted">Categoria utilizada automaticamente pelo aplicativo.</AppText>}
      {linked.linked && <AppText variant="caption" color="muted">Vínculos: {linked.transactions} lançamento(s), {linked.recurring} série(s) recorrente(s), {linked.budgets} orçamento(s), {linked.purchases} compra(s), {linked.receipts} crédito(s) de renda.</AppText>}
      <View style={{gap:8}}>
        <AppButton title="Editar" leadingIcon="create-outline" fullWidth variant="outline" disabled={busy} onPress={()=>openEditor(c,parent)}/>
        {!protectedCategory && <>
          <AppButton fullWidth title={c.isActive?'Desativar':'Reativar'} leadingIcon={c.isActive?'eye-off-outline':'eye-outline'} variant="secondary" disabled={busy || (!c.isActive && Boolean(parent && !parent.isActive))} onPress={()=>request({kind:'toggle',id:c.id,active:!c.isActive},c.isActive?'Desativar classificação?':'Reativar classificação?',c.isActive?`“${c.name}” deixará de aparecer nas novas seleções.${children.length?' As subcategorias também serão desativadas; a reativação delas é individual.':''} Os vínculos serão preservados.`:`“${c.name}” voltará a aparecer nas seleções.`)}/>
          <AppButton fullWidth title="Excluir" leadingIcon="trash-outline" variant="ghost" disabled={busy || linked.linked || children.length>0} onPress={()=>request({kind:'delete',id:c.id},'Excluir classificação?',`“${c.name}” não possui vínculos nem subcategorias. A exclusão é definitiva.`)}/>
        </>}
        {child && linked.linked && <AppButton fullWidth title="Alterar categoria dos registros" leadingIcon="swap-horizontal-outline" variant="outline" disabled={busy} onPress={()=>startReclassify(c)}/>}
      </View>
      {!child && children.length>0&&!protectedCategory && <AppText variant="caption" color="muted">Para excluir esta categoria, trate primeiro {children.length === 1 ? 'a' : 'as'} {classificationCount(children.length,true)}.</AppText>}
    </View>;
  };
  const targets = reclassify ? categories.filter(c=>c.isActive&&c.id!==reclassify.source.id&&supportsCategoryType(c.type,reclassify.source.type)) : [];
  return <>
    <AppCard style={{ gap: 10 }}>
      <AppText color="muted">Personalize categorias e subcategorias. Inative as que não utiliza; o histórico é preservado.</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <FilterChip label="Despesas" selected={type === 'expense'} onPress={() => {setType('expense');setExpanded(null);setActionId(null);}} />
        <FilterChip label="Receitas" selected={type === 'income'} onPress={() => {setType('income');setExpanded(null);setActionId(null);}} />
      </View>
      <FormTextInput label="Pesquisar categorias e subcategorias" placeholder="Ex.: Farmácia, IOF" value={query} onChangeText={text=>{setQuery(text);setActionId(null);}} leadingIcon="search-outline" compact />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <FilterChip label="Ativas" selected={status === 'active'} onPress={() => {setStatus('active');setActionId(null);}} />
        <FilterChip label="Inativas" selected={status === 'inactive'} onPress={() => {setStatus('inactive');setActionId(null);}} />
        <FilterChip label="Todas" selected={status === 'all'} onPress={() => {setStatus('all');setActionId(null);}} />
      </View>
      <AppButton title="Adicionar categoria" leadingIcon="add-outline" fullWidth onPress={() => openEditor(null)} disabled={busy} />
      <AppText variant="caption" color="muted" accessibilityLiveRegion="polite">{classificationCount(visible.length)} · {classificationCount(visible.reduce((total,c)=>total+visibleChildren(c).length,0),true)} no filtro</AppText>
      {notice ? <AppText accessibilityLiveRegion="polite" color="income">{notice}</AppText> : null}
      {!editor && !reclassify && error ? <AppText accessibilityLiveRegion="polite" color="expense">{error}</AppText> : null}
    </AppCard>
    <AppText variant="subtitle" accessibilityRole="header" style={{marginTop:16,marginBottom:8}}>Classificações</AppText>
    {!visible.length && <AppCard><AppText color="muted">Nenhuma classificação encontrada. Ajuste a pesquisa ou os filtros.</AppText></AppCard>}
    {visible.map(c => {
      const children = childrenOf(c.id), shown = visibleChildren(c);
      const forcedOpen = Boolean(normalized) || !matchesStatus(c);
      const open = expanded === c.id || forcedOpen;
      const count = shown.length === children.length ? classificationCount(children.length,true) : `${shown.length} de ${classificationCount(children.length,true)}`;
      return <AppCard key={c.id} style={styles.groupCard}>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Subcategorias de ${c.name}, ${count}`}
            accessibilityState={{expanded:open,disabled:forcedOpen}} disabled={forcedOpen}
            onPress={()=>{setExpanded(open?null:c.id);setActionId(null);}}
            style={({pressed})=>[styles.mainRow,{opacity:pressed?0.75:1}]}>
            {rowHeading(c,null,`${count}${c.isActive?'':' · Inativa'}`)}
            <Ionicons name={open?'chevron-up':'chevron-down'} size={18} color={theme.colors.primary}/>
          </Pressable>
          {menuButton(c)}
        </View>
        {actionId===c.id && actions(c)}
        {open && <View style={[styles.children, {borderTopColor:theme.colors.border}]}>
          {shown.map((sub,index)=><View key={sub.id} style={{borderTopWidth:index?StyleSheet.hairlineWidth:0,borderTopColor:theme.colors.border}}>
            <View style={styles.row}>
              <View style={styles.childRow}>{rowHeading(sub,c,classificationSubtitle(sub))}</View>
              {menuButton(sub)}
            </View>
            {actionId===sub.id && actions(sub,c)}
          </View>)}
          {!shown.length && <AppText variant="caption" color="muted" style={{paddingVertical:8}}>Nenhuma subcategoria neste filtro.</AppText>}
          <AppButton title="Adicionar subcategoria" leadingIcon="add-outline" variant="outline" fullWidth disabled={busy||!c.isActive} onPress={()=>{setExpanded(c.id);openEditor(null,c);}}/>
        </View>}
      </AppCard>;
    })}
    <AppCard style={{ gap: 8, marginTop: 12 }}>
      <AppText variant="subtitle">Categorias padrão</AppText>
      <AppText color="muted">Restaure somente opções ausentes. Categorias personalizadas ou desativadas não serão modificadas.</AppText>
      <AppButton title="Restaurar categorias padrão ausentes" variant="secondary" fullWidth disabled={busy || missing === 0} onPress={() => request({ kind: 'restoreDefaults' }, 'Restaurar categorias padrão?', `${missing} categoria(s) ausente(s) será(ão) adicionada(s). Nenhum registro será reclassificado.`)} />
      <AppText variant="caption" color="muted">{classificationCount(missing)} {missing===1?'ausente':'ausentes'}.</AppText>
      <AppButton title="Restaurar subcategorias padrão ausentes" variant="secondary" fullWidth disabled={busy||missingChildren===0} onPress={()=>request({kind:'restoreSubcategories'},'Restaurar subcategorias padrão?',`${missingChildren} opção(ões) ausente(s) serão adicionadas sob os grupos existentes, sem reclassificar registros.`)}/>
      <AppText variant="caption" color="muted">{classificationCount(missingChildren,true)} {missingChildren===1?'ausente':'ausentes'}.</AppText>
    </AppCard>
    <CategoryFormModal visible={editor !== null} category={editor?.category ?? null} initialType={type} parent={editor?.parent??null} parents={categories} busy={busy} error={error}
      linked={Boolean(editor?.category && usage(editor.category.id).linked)} hasChildren={Boolean(editor?.category && childrenOf(editor.category.id).length)} onRequestClose={() => { if (!busyRef.current) { setEditor(null); setError(''); } }}
      onSave={draft => { if (editor) void run({ kind: 'save', draft }, editor.expected); }} />
    <AppDialog visible={confirm !== null} title={confirm?.title ?? ''} message={confirm?.message} onRequestClose={() => { if (!busyRef.current) setConfirm(null); }} actions={[
      { title: 'Confirmar', variant: confirm?.operation.kind === 'delete' ? 'danger' : 'primary', disabled: busy, onPress: () => { if (confirm) void run(confirm.operation, confirm.expected); } },
      { title: 'Cancelar', variant: 'ghost', disabled: busy, onPress: () => { if (!busyRef.current) setConfirm(null); } },
    ]} />
    <FinancialFormSheet visible={Boolean(reclassify)} title="Alterar categoria dos registros" busy={busy} onClose={()=>{if(!busyRef.current){setReclassify(null);setError('');}}}>
      {reclassify && <>
        <AppText>Origem: {categoryPath(categories,reclassify.source.id)}</AppText>
        <AppText color="muted">A categoria será alterada em todos os registros vinculados, inclusive pagos ou recebidos, repetições futuras, compras, orçamentos e créditos de renda. Nenhum valor, data ou pagamento será alterado.</AppText>
        {!review ? <ChoiceField label="Classificação de destino" value={destination} hierarchical options={hierarchicalChoices(categories,targets)} onChange={setDestination}/> : <AppText>Destino: {categoryPath(categories,destination)}. Confirme somente se deseja alterar o histórico de classificação.</AppText>}
        {error && <AppText color="expense" accessibilityLiveRegion="polite">{error}</AppText>}
        <AppButton title={review?'Confirmar reclassificação':'Revisar reclassificação'} fullWidth isLoading={busy} disabled={!destination} onPress={()=>review?void finishReclassify():setReview(true)}/>
        <AppButton title={review?'Voltar':'Cancelar'} variant="ghost" fullWidth disabled={busy} onPress={()=>review?setReview(false):setReclassify(null)}/>
      </>}
    </FinancialFormSheet>
  </>;
}

const styles = StyleSheet.create({
  groupCard: { paddingHorizontal: 12, paddingVertical: 4, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 56 },
  mainRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0, minHeight: 56, paddingVertical: 8 },
  childRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0, paddingVertical: 8 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontWeight: '600' },
  iconButton: { width: designTokens.control.minHeight, minHeight: designTokens.control.minHeight, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  actionsPanel: { padding: 12, borderWidth: 1, borderRadius: 12, gap: 8, marginBottom: 8 },
  children: { borderTopWidth: 1, paddingLeft: 6, paddingTop: 4, paddingBottom: 8, gap: 4 },
});
