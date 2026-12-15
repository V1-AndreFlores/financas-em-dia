export type GoalKind = 'emergency' | 'home' | 'vehicle' | 'debt' | 'other';
export interface GoalContribution {
  id: string;
  date: string;
  kind: 'deposit' | 'withdrawal';
  amountInCents: number;
}
/** Informative earmarking; never a bank movement or an automatic transfer. */
export interface FinancialGoal {
  id: string;
  name: string;
  kind: GoalKind;
  startDate: string;
  deadline: string | null;
  targetInCents: number;
  monthlyInCents: number;
  contributions: GoalContribution[];
}
