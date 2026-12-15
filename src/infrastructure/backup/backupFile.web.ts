import { MAX_BACKUP_FILE_BYTES } from './portableBackup';

export function downloadBackupFile(content: string): void {
  const blob = new Blob([content], { type: 'application/octet-stream' });
  if (blob.size > MAX_BACKUP_FILE_BYTES) throw new Error('Arquivo muito grande.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `financas-em-dia-${new Date().toISOString().replace(/[:.]/g, '-')}.fedbackup`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Permite que o navegador conclua a leitura do Blob.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function pickBackupFile(signal: AbortSignal): Promise<{ name: string; content: string } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.fedbackup,application/octet-stream';
    input.style.display = 'none';
    const cleanup = () => {
      signal.removeEventListener('abort', cancel);
      input.remove();
    };
    const cancel = () => { cleanup(); resolve(null); };
    input.addEventListener('cancel', cancel, { once: true });
    input.addEventListener('change', async () => {
      try {
        const file = input.files?.[0];
        if (!file || signal.aborted) { resolve(null); return; }
        if (file.size === 0 || file.size > MAX_BACKUP_FILE_BYTES) throw new Error('Arquivo inválido ou superior a 24 MiB.');
        const content = await file.text();
        resolve(signal.aborted ? null : { name: file.name, content });
      } catch (error) { reject(error); } finally { cleanup(); }
    }, { once: true });
    if (signal.aborted) { resolve(null); return; }
    signal.addEventListener('abort', cancel, { once: true });
    document.body.appendChild(input);
    try { input.click(); } catch (error) { cleanup(); reject(error); }
  });
}
