import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { PlanningData } from '../../domain/services/financialPlanning';
import { buildFinancialAnalytics } from '../../domain/services/financialAnalytics';
import { formatCurrency } from '../../shared/utils/currency';
import { dashboardAll, dashboardChartGap, dashboardChoice, dashboardExpenseView, dashboardRingHit, dashboardRingLayout } from '../models/dashboardExpenses';
import { ringSamples, type CategoryAmount, type ReportMode } from '../models/reportPresentation';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { FilterChip } from './FilterChip';

const percent = (ratio: number) => `${(ratio * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const aggregate = '__aggregate__';

export function DashboardExpenses({ data, cycleStart, today, hidden }: { data: PlanningData; cycleStart: string; today: string; hidden: boolean }) {
  const { theme, resolvedMode } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const [mode, setMode] = useState<ReportMode>('forecast');
  const [detail, setDetail] = useState(false);
  const [group, setGroup] = useState(dashboardAll);
  const [leaf, setLeaf] = useState(dashboardAll);
  const [expanded, setExpanded] = useState(false);
  const [width, setWidth] = useState(0);
  const report = useMemo(() => {
    if (hidden) return null;
    try { return buildFinancialAnalytics(data, {endCycleStart: cycleStart, cycles: 1, asOf: today, scope: 'bank'}); }
    catch { return null; }
  }, [data, cycleStart, today, hidden]);
  const view = useMemo(() => report ? dashboardExpenseView(data.categories, report.paidCategoryDetails, report.pendingCategoryDetails, mode, detail, group, leaf) : null,
    [data.categories, report, mode, detail, group, leaf]);
  const palette = resolvedMode === 'dark' ? ['#53C2F1', '#61D9A4', '#F0C575', '#BDACFF', '#FF8585', '#AEC0D0'] : ['#17628F', '#196443', '#A36A13', '#7354B5', '#B13440', '#526577'];
  const chart = view?.chart;
  const selected = view?.selected;
  const amount = formatCurrency(selected?.amount ?? chart?.total ?? 0);
  const {sideBySide, diameter, innerDiameter, centerAmount, legendWidth} = dashboardRingLayout(width, fontScale, amount);
  const colors = chart?.rows.map((r, i) => r.id === aggregate ? theme.colors.muted : data.categories.find(c=>c.id===r.id)?.color ?? palette[i % palette.length]!) ?? [];
  const colorFor = (id: string) => colors[chart?.rows.findIndex(r=>r.id===id) ?? -1] ?? theme.colors.muted;
  const samples = chart ? ringSamples(chart.rows.map(r => r.amount), 120) : [];
  const selectRoot = (id: string) => { setGroup(id); setDetail(id !== dashboardAll); setLeaf(dashboardAll); setExpanded(false); };
  const selectRow = (r: CategoryAmount) => {
    if (r.id === aggregate) { setExpanded(v=>!v); return; }
    if (!view?.root) selectRoot(dashboardChoice(r.id));
    else setLeaf(value => value === dashboardChoice(r.id) ? dashboardAll : dashboardChoice(r.id));
  };
  const chooseMode = (next: ReportMode) => { setMode(next); setLeaf(dashboardAll); setExpanded(false); };
  const rows = expanded ? view?.rows ?? [] : chart?.rows ?? [];
  const ringRadius = diameter / 2;
  const innerRadius = innerDiameter / 2;
  const ringMid = (ringRadius + innerRadius) / 2;
  const tileWidth = Math.max(3, (2 * Math.PI * ringRadius / 120) + 1.5);
  const tileHeight = ringRadius - innerRadius + 8;
  return <AppCard style={styles.card}>
    <View style={styles.heading}>
      <Ionicons name="pie-chart-outline" color={theme.colors.primary} size={22} />
      <AppText accessibilityRole="header" variant="subtitle" style={styles.title}>Despesas por categoria</AppText>
    </View>
    {hidden ? <AppText variant="caption" color="muted">Valores e gráfico ocultos.</AppText> : !report || !view || !chart ? <AppText variant="caption" color="muted">Não foi possível calcular as despesas deste período.</AppText> : <>
      <View style={styles.filters}>
        <FilterChip label="Categoria" selected={!view.root} onPress={()=>selectRoot(dashboardAll)}/>
        <FilterChip label="Subcategoria" selected={!!view.root} onPress={()=>selectRoot(view.root ? dashboardChoice(view.root.id) : view.roots[0] ? dashboardChoice(view.roots[0].id) : dashboardAll)}/>
      </View>
      <ChoiceField label="Categoria" compact icon="filter-outline" value={view.root ? dashboardChoice(view.root.id) : dashboardAll}
        options={[{id:dashboardAll,name:'Todas'},...view.roots.map(r=>({id:dashboardChoice(r.id),name:r.name}))]} onChange={selectRoot}/>
      {view.root && <ChoiceField label="Subcategoria" compact value={selected ? dashboardChoice(selected.id) : dashboardAll}
        options={[{id:dashboardAll,name:'Todas'},...view.rows.map(r=>({id:dashboardChoice(r.id),name:r.name}))]} onChange={setLeaf}/>}
      <View style={styles.filters}>
        <FilterChip label="Pagas" selected={mode==='realized'} onPress={()=>chooseMode('realized')}/>
        <FilterChip label="Pagas e previstas" selected={mode==='forecast'} onPress={()=>chooseMode('forecast')}/>
      </View>
      {!chart.total ? <AppText variant="caption" color="muted" style={styles.empty}>Nenhuma despesa neste período.</AppText> : <>
        <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={[styles.chartLayout, sideBySide && styles.chartHorizontal]}>
          <View style={[styles.ringColumn, {width: sideBySide ? diameter : '100%'}]}>
            <Pressable accessible={false} focusable={false} onPress={e=>{
              const index = dashboardRingHit(e.nativeEvent.locationX, e.nativeEvent.locationY, diameter, innerDiameter, chart.rows.map(r=>r.amount));
              const row = index === null ? undefined : chart.rows[index];
              if (row) selectRow(row);
            }} style={{width:diameter,height:diameter}}>
              <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden={true} style={[styles.circle,{width:diameter,height:diameter,borderRadius:ringRadius}]}>
                {chart.rows.length === 1 ? <View style={[StyleSheet.absoluteFill,{borderRadius:ringRadius,borderWidth:ringRadius-innerRadius,borderColor:colors[0]}]}/> : <>
                  {samples.map((index,i)=>{
                    const angle = (i + .5) / samples.length * Math.PI * 2 - Math.PI / 2;
                    const dimmed = selected && chart.rows[index]?.id !== selected.id && chart.rows.some(r=>r.id===selected.id);
                    return <View key={i} style={{position:'absolute',left:ringRadius+Math.cos(angle)*ringMid-tileWidth/2,top:ringRadius+Math.sin(angle)*ringMid-tileHeight/2,width:tileWidth,height:tileHeight,transform:[{rotate:`${angle*180/Math.PI+90}deg`}],backgroundColor:colors[index],opacity:dimmed ? 0.36 : 1}}/>;
                  })}
                  <View style={{position:'absolute',width:innerDiameter,height:innerDiameter,borderRadius:innerRadius,backgroundColor:theme.colors.surface}}/>
                </>}
                <View style={{width:innerDiameter-8,alignItems:'center',gap:2}}>
                  {centerAmount && <AppText style={styles.centerAmount}>{amount}</AppText>}
                  {fontScale <= 1.3 && <AppText variant="caption" color="muted" style={styles.centerLabel}>{selected ? percent(selected.ratio) : view.root ? 'Total do grupo' : 'Total de despesas'}</AppText>}
                </View>
              </View>
            </Pressable>
            <View accessible accessibilityLabel={`${selected?.name ?? view.root?.name ?? 'Total de despesas'}: ${amount}${selected ? `, ${percent(selected.ratio)} do grupo` : ''}`} style={{alignItems:'center'}}>
              {!centerAmount && <AppText style={styles.centerAmount}>{amount}</AppText>}
              {selected ? <AppText variant="caption" color="muted" style={styles.centerLabel}>{selected.name}{fontScale > 1.3 ? ` · ${percent(selected.ratio)}` : ''}</AppText> : fontScale > 1.3 && <AppText variant="caption" color="muted" style={styles.centerLabel}>{view.root ? 'Total do grupo' : 'Total de despesas'}</AppText>}
              {selected && <AppText variant="caption" color="muted" style={styles.centerLabel}>Total do grupo: {formatCurrency(chart.total)}</AppText>}
            </View>
          </View>
          <View style={[styles.legend, {width:legendWidth}]}>
            {rows.map((r,i)=> <Pressable key={r.id} accessibilityRole="button" accessibilityState={{selected:selected?.id===r.id}} accessibilityLabel={`${r.name}: ${formatCurrency(r.amount)}, ${percent(r.ratio)}`} accessibilityHint={r.id===aggregate?'Exibe as categorias restantes':view.root?'Destaca esta subcategoria':'Abre as subcategorias'} onPress={()=>selectRow(r)}
              style={({pressed})=>[styles.legendRow,{borderTopWidth:i?StyleSheet.hairlineWidth:0,borderTopColor:theme.colors.border,backgroundColor:selected?.id===r.id?theme.colors.accentSurface:'transparent',opacity:pressed ? 0.7 : 1}]}>
              <View style={[styles.dot,{backgroundColor:colorFor(r.id)}]}/>
              <View style={styles.legendText}>
                <AppText variant="caption" style={styles.name}>{r.name}</AppText>
                <View style={styles.legendValues}><AppText variant="caption" style={styles.legendAmount}>{formatCurrency(r.amount)}</AppText><AppText variant="caption" color="muted" style={styles.legendPercent}>{percent(r.ratio)}</AppText></View>
              </View>
              {!view.root && r.id!==aggregate && <Ionicons name="chevron-forward" color={theme.colors.primary} size={14} allowFontScaling={false} style={styles.legendChevron}/>}
            </Pressable>)}
          </View>
        </View>
        {view.rows.length > chart.rows.length && <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpanded(v=>!v)} style={styles.action}>
          <AppText color="primary" variant="caption">{expanded?'Mostrar menos':view.root?'Ver todas as subcategorias':'Ver todas as categorias'}</AppText><Ionicons name={expanded?'chevron-up':'chevron-down'} color={theme.colors.primary} size={16}/>
        </Pressable>}
        {view.root && <Pressable accessibilityRole="button" onPress={()=>selectRoot(dashboardAll)} style={styles.action}><Ionicons name="arrow-back" color={theme.colors.primary} size={17}/><AppText color="primary" variant="caption">Voltar para categorias</AppText></Pressable>}
        <View style={[styles.insight,{backgroundColor:theme.colors.surfaceSecondary}]}><Ionicons name="trending-up-outline" color={theme.colors.primary} size={19}/><AppText variant="caption" style={{flex:1}}>{view.root?'Maior subcategoria':'Maior categoria'}: <AppText variant="caption" style={styles.name}>{view.rows[0]?.name}</AppText></AppText></View>
        <AppText variant="caption" color="muted" style={styles.note}>Despesas bancárias do ciclo. Faturas e parcelas entram em Outros; compras não são somadas novamente.</AppText>
      </>}
    </>}
  </AppCard>;
}

const styles = StyleSheet.create({
  card:{padding:12,gap:8,marginBottom:10},heading:{flexDirection:'row',alignItems:'center',gap:7,flexWrap:'wrap'},title:{flex:1,minWidth:125,fontSize:18,lineHeight:24},action:{minHeight:44,flexDirection:'row',alignItems:'center',gap:4,flexWrap:'wrap'},filters:{flexDirection:'row',gap:6,flexWrap:'wrap'},empty:{paddingVertical:12},chartLayout:{width:'100%',minWidth:0,gap:dashboardChartGap,alignItems:'center'},chartHorizontal:{flexDirection:'row',alignItems:'flex-start'},ringColumn:{alignItems:'center',gap:4,minWidth:0,flexShrink:0},circle:{overflow:'hidden',position:'relative',alignItems:'center',justifyContent:'center'},centerAmount:{fontSize:13,lineHeight:18,fontWeight:'700',fontVariant:['tabular-nums'],textAlign:'center'},centerLabel:{fontSize:11,lineHeight:15,textAlign:'center'},legend:{alignSelf:'stretch',minWidth:0,maxWidth:'100%',flexShrink:0,gap:0},legendRow:{width:'100%',minWidth:0,flexDirection:'row',alignItems:'center',gap:6,minHeight:44,paddingVertical:5},dot:{height:10,width:10,borderRadius:3,flexShrink:0},legendText:{flex:1,minWidth:0},name:{fontWeight:'600',flexShrink:1},legendValues:{width:'100%',minWidth:0,flexDirection:'row',flexWrap:'wrap',alignItems:'baseline',columnGap:5},legendAmount:{fontWeight:'700',fontVariant:['tabular-nums'],flexShrink:1,maxWidth:'100%'},legendPercent:{marginLeft:'auto',flexShrink:0,textAlign:'right'},legendChevron:{width:14,flexShrink:0,textAlign:'center'},insight:{borderRadius:10,padding:8,flexDirection:'row',alignItems:'center',gap:6},note:{fontSize:11,lineHeight:15},
});
