import { useRef, useState } from 'react';
import { View } from 'react-native';
import type { Account } from '../../domain/entities/Account';
import type { BalanceAdjustmentDraft } from '../../domain/services/balanceAdjustments';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr } from '../../shared/utils/date';
import { AppText } from './AppText';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { FinancialFormSheet } from './FinancialFormSheet';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { MoneyValue } from './MoneyValue';

export function BalanceAdjustmentForm({session,onSave,onClose}: {session:{account:Account;balance:number;date:string};onSave:(draft:BalanceAdjustmentDraft)=>Promise<void>;onClose:()=>void}) {
  const [amount,setAmount] = useState(Math.abs(session.balance));
  const [negative,setNegative] = useState(session.balance < 0);
  const [reason,setReason] = useState('');
  const [review,setReview] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const guard=useRef(false);
  const target=negative?-amount:amount, difference=target-session.balance;
  const valid=Number.isSafeInteger(target)&&Number.isSafeInteger(difference)&&difference!==0&&!!reason.trim();
  const close=()=>requestDiscard(target!==session.balance||!!reason,onClose,guard.current);
  async function save(){
    if(guard.current||!valid||!review)return;
    guard.current=true;setBusy(true);setError('');
    try{await onSave({id:createId('balance-adjustment'),date:session.date,targetBalanceInCents:target,reason:reason.trim(),createdAt:new Date().toISOString()});}
    catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível ajustar o saldo.');}
    finally{guard.current=false;setBusy(false);}
  }
  return <FinancialFormSheet visible title={review?'Confirmar ajuste':'Ajustar saldo atual'} onClose={close} busy={busy} footer={<>
    {!!error&&<AppText accessibilityRole="alert" color="expense">{error}</AppText>}
    <AppButton title={review?'Confirmar ajuste':'Revisar ajuste'} disabled={!valid} isLoading={busy} fullWidth onPress={()=>review?void save():setReview(true)} />
    <AppButton title={review?'Voltar':'Cancelar'} variant="ghost" disabled={busy} fullWidth onPress={()=>review?setReview(false):close()} />
  </>}>
    <AppText variant="subtitle">{session.account.name}</AppText>
    <AppText variant="caption" color="muted">Hoje, {isoDateToBr(session.date)} · saldo registrado no aplicativo</AppText>
    <MoneyValue variant="title" value={formatCurrency(session.balance)} />
    {!review?<>
      <AppText color="muted">Confira se todos os pagamentos e recebimentos de hoje já foram registrados. Use o ajuste apenas para uma diferença ainda não explicada. Não inclua limite de crédito.</AppText>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><FilterChip label="Saldo positivo" selected={!negative} onPress={()=>setNegative(false)}/><FilterChip label="Saldo negativo" selected={negative} onPress={()=>setNegative(true)}/></View>
      <MoneyInput label="Saldo real da conta" valueInCents={amount} onChangeValue={setAmount} />
      <FormTextInput label="Motivo do ajuste" placeholder="Ex.: diferença de saldo conferida" value={reason} onChangeText={setReason} maxLength={120}/>
    </>:<><AppText>Saldo informado: {formatCurrency(target)}</AppText><AppText>Motivo: {reason.trim()}</AppText></>}
    <AppText variant="caption" color="muted">Diferença a registrar</AppText>
    <MoneyValue value={formatCurrency(difference)} variant="subtitle" color={difference<0?'expense':'primary'}/>
    <AppText variant="caption" color="muted">O ajuste modifica o saldo a partir de hoje, sem criar receita ou despesa nem alterar lançamentos ou saldo inicial. Se corrigir um lançamento antigo depois, confira o saldo novamente.</AppText>
  </FinancialFormSheet>;
}
