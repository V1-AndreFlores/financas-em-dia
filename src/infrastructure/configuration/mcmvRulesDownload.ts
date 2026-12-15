import { MCMV_MAX_JSON_BYTES, MCMV_RULES_URL, parseMcmvRules, type McmvRules } from '../../domain/services/mcmvRules';

export type McmvFetch = (url: string, options: {
  method: 'GET'; credentials: 'omit'; redirect: 'error'; headers: Record<string, string>; signal: AbortSignal;
}) => Promise<Pick<Response, 'status' | 'url' | 'redirected' | 'headers' | 'body'>>;
export const MCMV_DOWNLOAD_TIMEOUT_MS = 10000;

/** Fixed public endpoint, no user inputs, credentials or request body. Bound decoded bytes before parsing. */
export async function downloadMcmvRules(fetchPublic: McmvFetch, timeoutMs = MCMV_DOWNLOAD_TIMEOUT_MS): Promise<McmvRules> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Tempo limite da consulta habitacional.'));
    }, timeoutMs);
  });
  const download = async (): Promise<McmvRules> => {
    const response = await fetchPublic(MCMV_RULES_URL, {
      method: 'GET', credentials: 'omit', redirect: 'error', headers: { Accept: 'application/json' }, signal: controller.signal,
    });
    // Cancel rejected bodies explicitly: abort alone may not dispose a buffered
    // stream, especially after a response is returned by a transport adapter.
    const rejectResponse = (message: string): never => {
      if (response.body && !response.body.locked) void response.body.cancel().catch(() => {});
      throw new Error(message);
    };
    if (controller.signal.aborted || response.status !== 200 || response.redirected || response.url !== MCMV_RULES_URL) rejectResponse('Resposta habitacional não autorizada.');
    const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    const length = response.headers.get('content-length');
    if (mime !== 'application/json' || (length !== null && (!/^\d+$/.test(length) || Number(length) > MCMV_MAX_JSON_BYTES)) || !response.body) return rejectResponse('Formato habitacional não autorizado.');
    const reader = response.body.getReader();
    const cancelRead = () => { void reader.cancel().catch(() => {}); };
    controller.signal.addEventListener('abort', cancelRead);
    let total = 0;
    const pieces: string[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (controller.signal.aborted) throw new Error('Consulta habitacional cancelada.');
        if (done) break;
        total += value.byteLength;
        if (total > MCMV_MAX_JSON_BYTES) throw new Error('Limite dos parâmetros habitacionais excedido.');
        // The V1 wire format is ASCII, including escaped Unicode. Reject malformed bytes before decoding.
        for (const byte of value) if (byte !== 9 && byte !== 10 && byte !== 13 && (byte < 32 || byte > 126)) throw new Error('Codificação habitacional inválida.');
        for (let offset = 0; offset < value.length; offset += 8192) pieces.push(String.fromCharCode(...value.subarray(offset, offset + 8192)));
      }
      return parseMcmvRules(pieces.join(''));
    } catch (cause) {
      // Do not await cancellation: a broken transport must not extend the deadline.
      cancelRead();
      throw cause;
    } finally {
      controller.signal.removeEventListener('abort', cancelRead);
      reader.releaseLock();
    }
  };
  try {
    return await Promise.race([download(), deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    controller.abort();
  }
}
