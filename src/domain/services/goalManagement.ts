import type { FinancialGoal, GoalContribution, GoalKind } from '../entities/FinancialGoal';
import { addMonthsToIso, parseIsoDate } from '../../shared/utils/date';

export const GOAL_LABELS: Record<GoalKind, string> = { emergency: 'Reserva de emergência', home: 'Imóvel', vehicle: 'Veículo', debt: 'Quitação de dívida', other: 'Outra meta' };
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128 && v.trim() === v;
const date = (v: unknown): v is string => typeof v === 'string' && !!parseIsoDate(v);
const amount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000_000_000;
const record = (v: unknown, keys: string[]): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k => !keys.includes(k))) throw new Error('Registro de meta inválido.');
  return v as Record<string, unknown>;
};
export function validateGoals(value: unknown): FinancialGoal[] {
  if (!Array.isArray(value) || value.length > 1000) throw new Error('Metas inválidas ou limite excedido.');
  const ids = new Set<string>(), eventIds = new Set<string>();
  let count = 0;
  return value.map(raw => {
    const g = record(raw, ['id','name','kind','startDate','deadline','targetInCents','monthlyInCents','contributions']);
    if (!id(g.id) || ids.has(g.id) || typeof g.name !== 'string' || !g.name.trim() || g.name.trim() !== g.name || g.name.length > 120 || typeof g.kind !== 'string' || !Object.prototype.hasOwnProperty.call(GOAL_LABELS,g.kind) || !date(g.startDate) || (g.deadline !== null && (!date(g.deadline) || g.deadline < g.startDate)) || !amount(g.targetInCents) || g.targetInCents === 0 || !amount(g.monthlyInCents) || !Array.isArray(g.contributions)) throw new Error('Informe nome, tipo, datas e valores válidos para a meta.');
    const startDate = g.startDate;
    count += g.contributions.length;
    if (count > 50000) throw new Error('Limite de contribuições excedido.');
    const contributions = g.contributions.map((rawEvent: unknown): GoalContribution => {
      const e = record(rawEvent, ['id','date','kind','amountInCents']);
      if (!id(e.id) || eventIds.has(e.id) || !date(e.date) || e.date < startDate || (e.kind !== 'deposit' && e.kind !== 'withdrawal') || !amount(e.amountInCents) || e.amountInCents === 0) throw new Error('Contribuição inválida ou duplicada.');
      eventIds.add(e.id);
      return {id:e.id,date:e.date,kind:e.kind,amountInCents:e.amountInCents};
    });
    let balance = 0;
    // Stable sort preserves the recorded ordering for events on the same day.
    for (const e of [...contributions].sort((a,b)=>a.date.localeCompare(b.date))) {
      balance += e.kind === 'deposit' ? e.amountInCents : -e.amountInCents;
      if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('O valor acumulado não pode ficar negativo ou exceder o limite suportado.');
    }
    ids.add(g.id);
    return {id:g.id,name:g.name,kind:g.kind as GoalKind,startDate,deadline:g.deadline,targetInCents:g.targetInCents,monthlyInCents:g.monthlyInCents,contributions};
  });
}
export type GoalOperation = {type:'save'; draft: Omit<FinancialGoal,'contributions'>; initialContribution?: GoalContribution} | {type:'delete'; id:string} | {type:'contribute'; id:string; event:GoalContribution} | {type:'removeContribution'; id:string; eventId:string};
export function planGoalOperation(current: FinancialGoal[], operation: GoalOperation, today: string): FinancialGoal[] {
  if (!date(today)) throw new Error('Data de referência inválida.');
  if (operation.type === 'save') {
    const old = current.find(g=>g.id===operation.draft.id);
    if (operation.draft.startDate > today || (old && old.startDate !== operation.draft.startDate)) throw new Error('Preserve a data inicial da meta; não é permitido início futuro.');
    const initial = operation.initialContribution;
    if (initial !== undefined && (!initial || old || initial.kind !== 'deposit' || initial.date !== operation.draft.startDate || initial.date > today)) throw new Error('Valor inicial permitido apenas na criação da meta, na data de início.');
    const next = {...operation.draft,contributions:old?.contributions ?? (initial ? [initial] : [])};
    return validateGoals(old ? current.map(g=>g.id===old.id?next:g) : [...current,next]);
  }
  const old = current.find(g=>g.id===operation.id);
  if (!old) throw new Error('Meta não encontrada.');
  if (operation.type==='delete') return validateGoals(current.filter(g=>g.id!==old.id));
  let contributions: GoalContribution[];
  if (operation.type==='contribute') {
    if (operation.event.date>today) throw new Error('Informe uma contribuição já realizada, sem data futura.');
    contributions=[...old.contributions,operation.event];
  } else {
    if (!old.contributions.some(e=>e.id===operation.eventId)) throw new Error('Contribuição não encontrada.');
    contributions=old.contributions.filter(e=>e.id!==operation.eventId);
  }
  return validateGoals(current.map(g=>g.id===old.id?{...g,contributions}:g));
}
/** Calcula posições informativas, sem considerar juros ou modificar o caixa. Aportes mensais começam um mês após a referência. */
export function buildGoalProgress(goals: readonly FinancialGoal[], asOf: string) {
  if (!date(asOf)) throw new Error('Data de referência inválida.');
  return goals.filter(g=>g.startDate<=asOf).map(g=>{
    const accumulated=g.contributions.filter(e=>e.date<=asOf).sort((a,b)=>a.date.localeCompare(b.date)).reduce((sum,e)=>sum+(e.kind==='deposit'?e.amountInCents:-e.amountInCents),0);
    const remaining=Math.max(0,g.targetInCents-accumulated);
    let months: number | null=null;
    if (g.deadline && g.deadline>asOf) {
      const start=parseIsoDate(asOf)!, end=parseIsoDate(g.deadline)!;
      const difference=(end.getFullYear()-start.getFullYear())*12+end.getMonth()-start.getMonth();
      months=Math.max(0,difference-(addMonthsToIso(asOf,difference)>g.deadline?1:0));
    }
    const requiredMonthly=remaining===0?0:months && months>0?Math.ceil(remaining/months):null;
    const projectedMonths=remaining===0?0:g.monthlyInCents>0?Math.ceil(remaining/g.monthlyInCents):null;
    const projectedDate=projectedMonths!==null && projectedMonths<=1200 && projectedMonths>0?addMonthsToIso(asOf,projectedMonths):null;
    return {...g,accumulated,remaining,ratio:accumulated/g.targetInCents,requiredMonthly,projectedMonths,projectedDate:projectedDate && date(projectedDate)?projectedDate:null,
      status:remaining===0?'completed' as const:g.deadline && g.deadline<asOf?'overdue' as const:'active' as const};
  });
}
export const GOAL_STATUS = { completed:'Atingida', overdue:'Prazo vencido', active:'Em andamento' };
