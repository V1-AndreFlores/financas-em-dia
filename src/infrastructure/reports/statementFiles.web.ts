// Exportação de extrato limitada ao Android; navegador auxiliar permanece inalterado.
export function cleanupStatementFiles(_all = false): boolean { return true; }
export async function shareStatementFile(_build: () => string, _authorized: () => boolean): Promise<void> {
  throw new Error('Exportação disponível somente no Android.');
}
