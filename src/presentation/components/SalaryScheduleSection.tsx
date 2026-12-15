import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/AppThemeProvider';
import { salaryCashSummary, salaryFirstPaymentPreview, salaryMonthLabel } from '../models/salaryPresentation';
import { EntryOptions } from './EntryOptions';
import { commitSalarySchedule, editTransactionScope } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { FinancialTransaction } from '../../domain/entities/Transaction';
import { isSalaryTransaction, salaryMonthTransactions, salaryRecurringGroups, type SalaryScheduleDraft } from '../../domain/services/salarySchedule';
import { addMonthsToIso, brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { formatCurrency } from '../../shared/utils/currency';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { SalaryFormSheet } from './SalaryFormSheet';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { DetailDisclosure } from './ModuleMenu';

const frequencyLabels = { weekly:'Semanal', biweekly:'A cada 14 dias', monthly:'Mensal', yearly:'Anual' } as const;
type PaymentForm = { day: string; amountInCents: number };
type Form = { kind:'create'; source:string; month:string; accountId:string; payments:PaymentForm[]; reviewed:boolean }
  | { kind:'confirm'|'adjust'; item:FinancialTransaction; date:string; amountInCents:number };
export function SalaryScheduleSection({ month, setMonth }: { month: string; setMonth: Dispatch<SetStateAction<string>> }) {
  const items = useAppSelector(s=>s.transactions.items);
  const accounts = useAppSelector(s=>s.accounts.items);
  const categories = useAppSelector(s=>s.categories.items);
  const income = useAppSelector(s=>s.income.items);
  const today = todayIsoDate();
  const [form,setForm] = useState<Form|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const locked = useRef(false);
  const expected = useRef({items,accounts,categories,income});
  const { theme } = useAppTheme();
  const eligible = accounts.filter(a=>a.isActive && a.type!=='benefit');
  const startMonths = Array.from({length:13},(_,i)=>addMonthsToIso(`${today.slice(0,7)}-01`,i).slice(0,7)).map(id=>({id,name:salaryMonthLabel(id)}));
  const current = useMemo(()=>salaryMonthTransactions(items,month,categories),[items,month,categories]);
  const groups = useMemo(()=>salaryRecurringGroups(items,categories),[items,categories]);
  const ownCurrent = current.filter(t=>accounts.some(a=>a.id===t.accountId && a.type!=='benefit'));
  const totals = salaryCashSummary(ownCurrent);
  const nextPending = items.filter(t=>isSalaryTransaction(t,categories) && t.status==='pending' && t.date>=today && accounts.some(a=>a.id===t.accountId && a.type!=='benefit')).sort((a,b)=>a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
  function open(next:Form) {
    if (locked.current) return;
    expected.current={items,accounts,categories,income}; setError(''); setMessage(''); setForm(next);
  }
  function close() { if (!locked.current) {setForm(null);setError('');} }
  function update(patch:Partial<Extract<Form,{kind:'create'}>>) {
    if (!locked.current) setForm(f=>f?.kind==='create'?{...f,...patch,reviewed:false}:f);
  }
  function changePayment(i:number, patch:Partial<PaymentForm>) {
    if(form?.kind==='create') update({payments:form.payments.map((p,j)=>i===j?{...p,...patch}:p)});
  }
  function draft():SalaryScheduleDraft {
    if(form?.kind!=='create') throw new Error('Cadastro não iniciado.');
    return {source:form.source,month:form.month,accountId:form.accountId,payments:form.payments.map(p=>({day:Number(p.day),amountInCents:p.amountInCents}))};
  }
  async function submit() {
    if (!form || locked.current) return;
    locked.current=true;setBusy(true);setError('');
    try {
      const e=expected.current;
      let warnings=false;
      if(form.kind==='create') {
        if(!form.reviewed) throw new Error('Confirme que estes recebimentos ainda não estão cadastrados.');
        const d=draft();
        ({warnings}=await commitSalarySchedule({type:'create',draft:d},e.items,e.accounts,e.categories,e.income));
        setMonth(d.month);
      } else if(form.kind==='confirm') {
        const date=brDateToIso(form.date);
        if(!date) throw new Error('Informe a data em que recebeu.');
        ({warnings}=await commitSalarySchedule({type:'confirm',id:form.item.id,date,amountInCents:form.amountInCents},e.items,e.accounts,e.categories,e.income));
        setMonth(date.slice(0,7));
      } else {
        if (!Number.isSafeInteger(form.amountInCents) || form.amountInCents<=0 || form.amountInCents>1_000_000_000_000) throw new Error('Informe um valor positivo válido.');
        if(form.item.date<todayIsoDate() || form.item.status!=='pending') throw new Error('Selecione uma ocorrência futura pendente.');
        ({warnings}=await editTransactionScope({...form.item,amountInCents:form.amountInCents},'following',e.items,e.accounts,e.categories));
      }
      setForm(null);setMessage(warnings?'Salvo. Os lembretes não puderam ser sincronizados.':'Salvo com sucesso.');
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível salvar.');}
    finally {locked.current=false;setBusy(false);}
  }
  return <>
    <AppCard emphasis style={styles.card}>
      <View style={styles.heading}>
        <View style={[styles.icon, {backgroundColor:theme.colors.accentSurface}]}><Ionicons name="briefcase-outline" size={26} color={theme.colors.primary}/></View>
        <View style={styles.grow}>
          <AppText variant="subtitle">Salário do mês</AppText>
          <AppText variant="caption" color="muted">Lançamentos salariais por data de crédito</AppText>
        </View>
      </View>
      <AppText variant="hero">{formatCurrency(totals.total)}</AppText>
      <View style={styles.metrics}>
        <View style={[styles.metric,{backgroundColor:theme.colors.surfaceSecondary,borderColor:theme.colors.border}]}>
          <AppText variant="caption" color="muted">Recebido</AppText>
          <AppText variant="subtitle" color="income">{formatCurrency(totals.received)}</AppText>
        </View>
        <View style={[styles.metric,{backgroundColor:theme.colors.surfaceSecondary,borderColor:theme.colors.border}]}>
          <AppText variant="caption" color="muted">A receber</AppText>
          <AppText variant="subtitle" color="primary">{formatCurrency(totals.pending)}</AppText>
        </View>
      </View>
      {!!nextPending && <AppText variant="caption" color="muted">Próxima previsão cadastrada: {isoDateToBr(nextPending.date)} · {formatCurrency(nextPending.amountInCents)}</AppText>}
      {!ownCurrent.length && <AppText variant="caption" color="muted">Nenhum lançamento salarial neste mês. Avance o ciclo em Lançamentos para estender as recorrências existentes.</AppText>}
      <AppButton title={groups.length?'Adicionar outra recorrência':'Configurar salário recorrente'} onPress={()=>open({kind:'create',source:'',month:month<today.slice(0,7)?today.slice(0,7):month,accountId:eligible.length===1?eligible[0]!.id:'',payments:[{day:'31',amountInCents:0}],reviewed:false})} disabled={!eligible.length || month > addMonthsToIso(today,12).slice(0,7)} fullWidth/>
      {!eligible.length && <AppText color="muted">Cadastre uma conta bancária ou carteira ativa primeiro.</AppText>}
      {month > addMonthsToIso(today,12).slice(0,7) && <AppText color="muted">Selecione um mês até 12 meses à frente para iniciar uma recorrência.</AppText>}
      {income.some(r=>!r.complement && r.month===month) && <AppText variant="caption" color="muted">Já há holerites neste mês de referência. Confira os créditos antes de criar previsões.</AppText>}
      {items.some(t=>t.type==='income' && !t.transferId && t.recurring?.isOpenEnded && !isSalaryTransaction(t,categories)) && <AppText variant="caption" color="muted">Se outra receita recorrente já representa seu salário, ajuste a categoria em Lançamentos em vez de duplicá-la.</AppText>}
      {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    </AppCard>
    {!!ownCurrent.length && <AppCard style={styles.card}>
      <View style={styles.heading}><Ionicons name="calendar-outline" size={24} color={theme.colors.primary}/><AppText variant="subtitle" style={styles.grow}>Recebimentos do mês</AppText></View>
      {ownCurrent.map(t=><View key={t.id} style={[styles.item,{borderTopWidth:1,borderTopColor:theme.colors.border}]}>
        <View style={styles.receiptRow}>
          <View style={styles.receiptIdentity}>
            <View style={[styles.icon,{backgroundColor:theme.colors.accentSurface}]}><Ionicons name={t.status==='paid'?'checkmark-circle-outline':'time-outline'} size={24} color={t.status==='paid'?theme.colors.income:theme.colors.primary}/></View>
            <View style={styles.grow}>
              <AppText style={styles.strong}>{t.description}</AppText>
              <AppText variant="caption" color="muted">{isoDateToBr(t.date)} · {accounts.find(a=>a.id===t.accountId)?.name ?? 'Conta'}</AppText>
              <AppText variant="caption" color={t.status==='paid'?'income':'primary'}>{t.status==='paid'?'Recebido':'Previsto'}</AppText>
            </View>
          </View>
          <AppText variant="subtitle" style={styles.receiptAmount} color={t.status==='paid'?'income':'primary'}>{formatCurrency(t.amountInCents)}</AppText>
        </View>
        {t.status==='pending' && <AppButton title="Confirmar recebimento" variant="outline" leadingIcon="checkmark-circle-outline" onPress={()=>open({kind:'confirm',item:t,date:isoDateToBr(today),amountInCents:t.amountInCents})}/>}
      </View>)}
    </AppCard>}
    {!!groups.length && <DetailDisclosure title={`Recebimentos automáticos (${groups.length})`}>
      <AppCard style={styles.card}>
        <AppText variant="caption" color="muted">As recorrências existentes geram previsões, não novos créditos recebidos.</AppText>
        {groups.map(t=>{
          const template=t.recurring?.template??t;
          const next=items.filter(x=>x.recurring?.groupId===t.recurring?.groupId && x.status==='pending' && x.date>=today && isSalaryTransaction(x,categories)).sort((a,b)=>a.date.localeCompare(b.date))[0];
          return <View key={t.recurring!.groupId} style={[styles.item,{borderTopWidth:1,borderTopColor:theme.colors.border}]}>
            <View style={styles.heading}><Ionicons name="repeat-outline" size={24} color={theme.colors.primary}/><AppText style={[styles.grow,styles.strong]}>{template.description}</AppText></View>
            <AppText variant="subtitle">{formatCurrency(template.amountInCents)}</AppText>
            <AppText variant="caption" color="muted">{frequencyLabels[t.recurring!.frequency]} · {next?`Próximo: ${isoDateToBr(next.date)}`:'Sem ocorrência futura cadastrada'}</AppText>
            {next && <AppButton title="Reajustar próximos valores" variant="outline" leadingIcon="create-outline" onPress={()=>open({kind:'adjust',item:next,date:isoDateToBr(next.date),amountInCents:next.amountInCents})}/>}
          </View>;
        })}
        <AppText variant="caption" color="muted">Para alterar datas ou encerrar a série, use Lançamentos. Se necessário, avance o ciclo para gerar novas previsões.</AppText>
      </AppCard>
    </DetailDisclosure>}
    <SalaryFormSheet visible={form!==null} onClose={close} busy={busy} bodyKey={form?.kind} title={form?.kind==='create'?'Configurar salário':form?.kind==='confirm'?'Confirmar recebimento':'Reajustar salário'}>
      {form && <>
          {form.kind==='create' ? <>
            <FormTextInput label="Empresa ou fonte de renda" leadingIcon="briefcase-outline" compact value={form.source} onChangeText={source=>update({source})} maxLength={50} editable={!busy}/>
            <ChoiceField label="Conta de recebimento" icon="wallet-outline" compact value={form.accountId} options={eligible} onChange={accountId=>update({accountId})}/>
            <ChoiceField label="Começar no mês" icon="calendar-outline" compact value={form.month} options={startMonths} onChange={month=>update({month})}/>
            <EntryOptions label="Recebimentos por mês" value={form.payments.length===1?'one':'two'} options={[{id:'one',label:'Uma vez'},{id:'two',label:'Duas vezes'}]} onChange={value=>{
              if(value==='one' && form.payments.length!==1) update({payments:[form.payments[1]??form.payments[0]??{day:'31',amountInCents:0}]});
              if(value==='two' && form.payments.length!==2) update({payments:[{day:'15',amountInCents:0},form.payments[0]??{day:'31',amountInCents:0}]});
            }}/>
            {form.payments.map((p,i)=>{
              const preview=salaryFirstPaymentPreview(form.month,p.day);
              return <AppCard key={i} style={styles.formPayment}>
                <View style={styles.heading}><Ionicons name="calendar-outline" size={24} color={theme.colors.primary}/><AppText variant="subtitle" style={styles.grow}>{form.payments.length===1?'Pagamento mensal':`Recebimento ${i+1}`}</AppText></View>
                <MoneyInput label="Valor líquido previsto" emphasis tone="income" compact valueInCents={p.amountInCents} onChangeValue={amountInCents=>changePayment(i,{amountInCents})}/>
                <FormTextInput label="Dia do mês (1 a 31)" leadingIcon="calendar-outline" compact value={p.day} onChangeText={day=>changePayment(i,{day:day.replace(/\D/g,'')})} keyboardType="number-pad" maxLength={2} editable={!busy}/>
                <AppButton title="Último dia do mês" variant="outline" leadingIcon="calendar-outline" disabled={busy} onPress={()=>changePayment(i,{day:'31'})}/>
                {!!preview && <AppText variant="caption" color="muted">Primeira previsão: {isoDateToBr(preview)}</AppText>}
              </AppCard>;
            })}
            <AppText variant="caption" color="muted">Dia 31 significa último dia do mês, não último dia útil. Os recebimentos serão previstos, nunca baixados automaticamente.</AppText>
            <AppCard emphasis style={styles.formPayment}><AppText color="muted">Total líquido mensal previsto</AppText><AppText variant="title" color="income">{formatCurrency(form.payments.reduce((s,p)=>s+p.amountInCents,0))}</AppText></AppCard>
            <AppText variant="caption">Se já cadastrou salário em Lançamentos ou no detalhamento, não crie uma segunda previsão. Use as existentes.</AppText>
            <FilterChip label={form.reviewed?'Conferido: são novos recebimentos':'Confirmo que são novos recebimentos'} selected={form.reviewed} onPress={()=>{if(!locked.current)setForm(f=>f?.kind==='create'?{...f,reviewed:!f.reviewed}:f);}}/>
          </> : <>
            <AppText variant="subtitle">{form.item.description}</AppText>
            {form.kind==='confirm' && <AppText color="muted" variant="caption">Previsto para {isoDateToBr(form.item.date)} · {formatCurrency(form.item.amountInCents)}</AppText>}
            <MoneyInput emphasis tone="income" compact label={form.kind==='confirm'?'Valor recebido':'Novo valor previsto'} valueInCents={form.amountInCents} onChangeValue={amountInCents=>{if(!locked.current)setForm(f=>f&&f.kind!=='create'?{...f,amountInCents}:f);}}/>
            {form.kind==='confirm'?<DateInput label="Data em que recebeu" leadingIcon="calendar-outline" compact value={form.date} onChangeText={date=>{if(!locked.current)setForm(f=>f&&f.kind!=='create'?{...f,date}:f);}} editable={!busy}/>:<AppText color="muted">Altera a partir de {isoDateToBr(form.item.date)}, mantendo os recebimentos já realizados.</AppText>}
          </>}
          {!!error && <AppText color="expense" accessibilityRole="alert">{error}</AppText>}
          <AppButton title={form.kind==='create'?'Salvar recorrência':form.kind==='confirm'?'Confirmar valor recebido':'Salvar reajuste'} onPress={()=>void submit()} isLoading={busy} disabled={form.kind==='create'&&!form.reviewed} fullWidth/>
          <AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} fullWidth/>
      </>}
    </SalaryFormSheet>
  </>;
}
const styles=StyleSheet.create({
  card:{gap:10,marginBottom:12}, heading:{flexDirection:'row',alignItems:'center',gap:10},
  icon:{width:42,height:42,borderRadius:12,alignItems:'center',justifyContent:'center'}, grow:{flex:1,minWidth:0},
  strong:{fontWeight:'600'}, metrics:{flexDirection:'row',flexWrap:'wrap',gap:8},
  metric:{flexGrow:1,flexBasis:136,minWidth:0,borderWidth:1,borderRadius:12,padding:10,gap:4},
  item:{gap:6,paddingVertical:10}, formPayment:{gap:8},
  receiptRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,justifyContent:'flex-end'},
  receiptIdentity:{flexDirection:'row',alignItems:'center',gap:8,flexGrow:1,flexBasis:150,minWidth:0},
  receiptAmount:{textAlign:'right',maxWidth:'100%',flexShrink:1,fontVariant:['tabular-nums']},
});
