/** Limite de despesas bancárias por categoria e ciclo mensal explícito. */
export interface Budget {
  id: string;
  categoryId: string;
  cycleStart: string;
  limitInCents: number;
}
