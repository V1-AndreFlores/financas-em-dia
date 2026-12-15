import { Ionicons } from '@expo/vector-icons';
import { CATEGORY_COLORS, CATEGORY_ICONS, type CategoryIcon } from '../../domain/services/categoryPreferences';
import { useAppTheme } from '../theme/AppThemeProvider';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Category, CategoryType } from '../../domain/entities/Category';
import { isProtectedCategory } from '../../domain/services/categoryManagement';
import { supportsCategoryType } from '../../domain/services/categoryHierarchy';
import { createId } from '../../shared/utils/createId';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { CategoryMark } from './CategoryMark';
import { categoryGlyphColor } from '../models/categoryPresentation';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { FinancialFormSheet } from './FinancialFormSheet';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';

export function CategoryFormModal({ visible, category, initialType, parent, parents, busy, error, linked, hasChildren, onRequestClose, onSave }: {
  visible: boolean; category: Category | null; initialType: CategoryType; parent: Category | null; parents: Category[]; busy: boolean; error: string;
  linked: boolean; hasChildren: boolean; onRequestClose: () => void; onSave: (category: Category) => void;
}) {
  const {theme}=useAppTheme();
  const [palette,setPalette] = useState<'color'|'icon'|null>(null);
  const [color,setColor]=useState<string>();
  const [icon,setIcon]=useState<CategoryIcon>();
  const [favorite,setFavorite]=useState(false);
  const [sortOrder,setSortOrder]=useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>('expense');
  const [parentId,setParentId] = useState('');
  const child = Boolean(parent || category?.parentId);
  const lockedType = Boolean(category && (isProtectedCategory(category.id) || linked || hasChildren));
  const lockedParent = Boolean(category && linked);
  useEffect(() => {
    if (visible) { setPalette(null); setColor(category?.color); setIcon(category?.icon); setFavorite(category?.favorite??false); setSortOrder(category?.sortOrder?.toString()??''); setName(category?.name ?? ''); setType(category?.type ?? (parent && parent.type !== 'both' ? parent.type : initialType)); setParentId(category?.parentId ?? parent?.id ?? ''); }
  }, [visible, category, initialType, parent]);
  const labels = { expense: 'Despesa', income: 'Receita', both: 'Despesa e receita' } as const;
  const parentSelected = parents.find(c=>c.id===parentId);
  const parentOptions = parents.filter(c=>!c.parentId && ((c.isActive && supportsCategoryType(c.type,type)) || c.id===parentId));
  const typeOptions = (['expense','income','both'] as const).filter(t=>!child || (parentSelected && supportsCategoryType(parentSelected.type,t)));
  const dirty = name !== (category?.name ?? '') || type !== (category?.type ?? (parent && parent.type !== 'both' ? parent.type : initialType)) || parentId !== (category?.parentId ?? parent?.id ?? '') || color !== category?.color || icon !== category?.icon || favorite !== (category?.favorite ?? false) || sortOrder !== (category?.sortOrder?.toString() ?? '');
  const close = () => requestDiscard(dirty,onRequestClose,busy);
  const footer = <>
    {error ? <AppText color="expense" accessibilityLiveRegion="polite">{error}</AppText> : null}
    <AppButton title={child?'Salvar subcategoria':'Salvar categoria'} fullWidth isLoading={busy} disabled={!name.trim() || (child&&!parentId) || (sortOrder!==''&&!/^\d{1,4}$/.test(sortOrder))} onPress={() => onSave({
      color, icon, favorite:favorite||undefined, sortOrder:sortOrder===''?undefined:Number(sortOrder),
      id: category?.id ?? createId(child?'subcategory':'category'), name: name.trim(), type, ...(child?{parentId}:{}),
      isDefault: category?.isDefault ?? false, isActive: category?.isActive ?? true,
      createdAt: category?.createdAt ?? new Date().toISOString(),
    })} />
    <AppButton title="Cancelar" variant="ghost" fullWidth disabled={busy} onPress={close} />
  </>;
  return <FinancialFormSheet visible={visible} title={child ? category ? 'Editar subcategoria' : 'Nova subcategoria' : category ? 'Editar categoria' : 'Nova categoria'} busy={busy} onClose={close} footer={footer}>
    <AppText color="muted">{child ? 'A classificação detalhada é opcional nos lançamentos. A categoria principal é mantida nos relatórios.' : 'Defina o nome e os lançamentos em que a categoria ficará disponível.'}</AppText>
    <FormTextInput label="Nome" maxLength={50} editable={!busy} onChangeText={setName} value={name} placeholder={child?'Ex.: Farmácia':'Ex.: Despesas da casa'} />
    {child && (lockedParent ? <><AppText variant="caption">Categoria principal</AppText><AppText>{parentSelected?.name} · vinculada a registros</AppText></> : <ChoiceField label="Categoria principal" value={parentId} options={parentOptions} onChange={id=>{if(!busy)setParentId(id);}}/>)}
    <AppText variant="caption">Tipo</AppText>
    {lockedType ? <AppText color="muted">{labels[type]} · tipo protegido para preservar os vínculos.</AppText> :
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {typeOptions.map(value => <FilterChip key={value} label={labels[value]} selected={type === value} onPress={() => { if (!busy) setType(value); }} />)}
      </View>}
    <AppCard style={{gap:10,padding:12}}>
      <AppText variant="subtitle">Personalização</AppText>
      <View style={[styles.preview,{backgroundColor:theme.colors.surfaceSecondary,borderColor:theme.colors.border}]}>
        <CategoryMark category={{id:category?.id??'',parentId:parentId||undefined,color,icon}} parent={parentSelected}/>
        <View style={{flex:1,minWidth:0}}>
          <AppText style={{fontWeight:'600'}}>{name.trim()||'Nome da classificação'}</AppText>
          <AppText variant="caption" color="muted">{child?parentSelected?.name??'Subcategoria':labels[type]} · Prévia</AppText>
        </View>
        {favorite&&<Ionicons name="star" size={20} color={theme.colors.warning}/>}
      </View>
      <AppButton title="Cor" description={color?'Personalizada':'Padrão do aplicativo'} leadingIcon="color-palette-outline" variant="outline" fullWidth accessibilityState={{expanded:palette==='color'}} disabled={busy} onPress={()=>setPalette(palette==='color'?null:'color')}/>
      {palette==='color'&&<>
        <FilterChip label="Cor padrão" selected={!color} onPress={()=>{if(!busy)setColor(undefined);}}/>
        <View style={styles.palette}>
          {CATEGORY_COLORS.map(c=><Pressable key={c} accessibilityRole="button" accessibilityLabel={`Cor ${c}`} accessibilityState={{selected:color===c,disabled:busy}} disabled={busy} onPress={()=>setColor(c)} style={[styles.tile,{borderWidth:color===c?2:1,borderColor:color===c?theme.colors.primary:theme.colors.inputBorder}]}>
            <View style={{width:30,height:30,borderRadius:15,backgroundColor:c,alignItems:'center',justifyContent:'center'}}>{color===c&&<Ionicons name="checkmark" size={20} color={categoryGlyphColor(c)}/>}</View>
          </Pressable>)}
        </View>
      </>}
      <AppButton title="Ícone" description={icon?'Personalizado':'Padrão da categoria'} leadingIcon="pricetags-outline" variant="outline" fullWidth accessibilityState={{expanded:palette==='icon'}} disabled={busy} onPress={()=>setPalette(palette==='icon'?null:'icon')}/>
      {palette==='icon'&&<>
        <FilterChip label="Ícone padrão" selected={!icon} onPress={()=>{if(!busy)setIcon(undefined);}}/>
        <View style={styles.palette}>
          {CATEGORY_ICONS.map(i=><Pressable key={i} accessibilityRole="button" accessibilityLabel={`Ícone ${i}`} accessibilityState={{selected:icon===i,disabled:busy}} disabled={busy} onPress={()=>setIcon(i)} style={[styles.tile,{backgroundColor:icon===i?theme.colors.accentSurface:theme.colors.surface,borderWidth:icon===i?2:1,borderColor:icon===i?theme.colors.primary:theme.colors.inputBorder}]}><Ionicons name={i} size={24} color={theme.colors.primary}/></Pressable>)}
        </View>
      </>}
      <Pressable accessibilityRole="checkbox" accessibilityState={{checked:favorite,disabled:busy}} disabled={busy} onPress={()=>setFavorite(v=>!v)} style={styles.favorite}>
        <Ionicons name={favorite?'star':'star-outline'} size={22} color={favorite?theme.colors.warning:theme.colors.muted}/>
        <View style={{flex:1,minWidth:0}}><AppText style={{fontWeight:'600'}}>Favorita</AppText><AppText variant="caption" color="muted">Mostrar nos atalhos dos seletores</AppText></View>
        <Ionicons name={favorite?'checkbox-outline':'square-outline'} size={24} color={theme.colors.primary}/>
      </Pressable>
      <FormTextInput label="Ordem de exibição (opcional)" placeholder="0 a 9999 · vazio = alfabética" keyboardType="number-pad" maxLength={4} editable={!busy} value={sortOrder} onChangeText={setSortOrder}/>
      <AppText variant="caption" color="muted">Menores números aparecem primeiro dentro do grupo; opções sem ordem ficam em ordem alfabética.</AppText>
    </AppCard>
  </FinancialFormSheet>;
}

const styles = StyleSheet.create({
  preview: {flexDirection:'row',alignItems:'center',gap:10,padding:12,borderWidth:1,borderRadius:12},
  palette: {flexDirection:'row',flexWrap:'wrap',gap:8},
  tile: {width:48,height:48,borderRadius:10,alignItems:'center',justifyContent:'center'},
  favorite: {minHeight:48,flexDirection:'row',alignItems:'center',gap:10},
});
