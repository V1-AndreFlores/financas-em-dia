import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { captureRecoveryBackup, restoreExternalRecoveryBackup } from '../../application/store';
import type { LocalRecoveryBackup } from '../../domain/entities/AppSnapshot';
import { downloadBackupFile, pickBackupFile } from '../../infrastructure/backup/backupFile';
import { decryptPortableBackup, encryptPortableBackup, isRecoveryKey, type PortableBackupExport } from '../../infrastructure/backup/portableBackup';
import { AppButton } from './AppButton';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { FormTextInput } from './FormTextInput';

export function PortableBackupSection({ disabled }: { disabled: boolean }) {
  const [mode, setMode] = useState<'export' | 'import' | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const picker = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [prepared, setPrepared] = useState<PortableBackupExport | null>(null);
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const [key, setKey] = useState('');
  const [preview, setPreview] = useState<LocalRecoveryBackup | null>(null);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; picker.current?.abort(); };
  }, []);

  const reset = () => {
    picker.current?.abort();
    setMode(null);
    setPrepared(null);
    setFile(null);
    setKey('');
    setPreview(null);
    setMessage('');
  };
  const close = () => { if (!pending.current) reset(); };
  const run = async (operation: () => Promise<void>, errorMessage: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    try { await operation(); }
    catch { if (mounted.current) setMessage(errorMessage); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  };

  const prepare = () => void run(async () => {
    const result = await encryptPortableBackup(captureRecoveryBackup());
    if (mounted.current) setPrepared(result);
  }, 'Não foi possível preparar o backup. Confira o armazenamento, os dados e a disponibilidade de criptografia no navegador.');

  const chooseFile = () => void run(async () => {
    const controller = new AbortController();
    picker.current = controller;
    const selected = await pickBackupFile(controller.signal);
    picker.current = null;
    if (mounted.current && selected) { setFile(selected); setKey(''); setPreview(null); }
  }, 'Não foi possível ler o arquivo. Selecione um backup de até 24 MiB.');

  const openFile = () => void run(async () => {
    if (!file) return;
    const result = await decryptPortableBackup(file.content, key);
    if (mounted.current) { setPreview(result); setKey(''); }
  }, 'Não foi possível abrir o backup. Confira a chave, a integridade do arquivo e sua versão.');

  const restore = () => void run(async () => {
    if (!preview) return;
    const result = await restoreExternalRecoveryBackup(preview);
    if (!mounted.current) return;
    reset();
    setNotice(result.warnings ? 'Dados restaurados. Confira os lembretes, pois a sincronização não foi concluída.' : 'Dados restaurados. O bloqueio deste dispositivo foi preservado.');
  }, 'A restauração não foi confirmada. Confira os dados atuais antes de tentar novamente.');

  return (
    <AppCard style={styles.section}>
      <AppText variant="subtitle">Backup externo</AppText>
      <AppText color="muted">Salve uma cópia criptografada e guarde a chave de recuperação separadamente. Salve fora do aplicativo e verifique o arquivo antes de desinstalar. O aplicativo não envia os arquivos pela internet.</AppText>
      <AppButton title="Criar backup criptografado" variant="secondary" disabled={disabled || busy} onPress={() => { setNotice(''); setMode('export'); }} fullWidth />
      <AppButton title="Restaurar backup criptografado" variant="secondary" disabled={disabled || busy} onPress={() => { setNotice(''); setMode('import'); }} fullWidth />
      {notice ? <AppText accessibilityLiveRegion="polite">{notice}</AppText> : null}
      <FinancialFormSheet visible={mode !== null} title={mode === 'export' ? 'Exportar backup' : 'Importar backup'} busy={busy} onClose={close}>
        {mode === 'export' ? prepared ? <>
          <AppText color="muted">Guarde esta chave fora do arquivo, em local seguro. Sem ela, não será possível restaurar os dados. Não é o PIN do aplicativo.</AppText>
          <AppText selectable style={styles.key}>{prepared.recoveryKey}</AppText>
          <AppButton title="Guardei a chave: baixar arquivo" disabled={busy} fullWidth onPress={() => {
            try { downloadBackupFile(prepared.content); reset(); setNotice('Download solicitado. Confira se o arquivo foi salvo pelo navegador.'); }
            catch { setMessage('Não foi possível iniciar o download.'); }
          }} />
        </> : <>
          <AppText color="muted">Contém seus dados financeiros e configurações, sem PIN ou credenciais. O arquivo será protegido com uma nova chave aleatória.</AppText>
          <AppButton title="Gerar chave e backup" disabled={busy} onPress={prepare} fullWidth />
        </> : mode === 'import' ? preview ? <>
          <AppText color="muted">Cópia de {new Date(preview.createdAt).toLocaleString('pt-BR')}. {preview.snapshot.transactions.length} lançamentos, {preview.snapshot.accounts.length} contas e {preview.snapshot.categories.length} categorias, {preview.snapshot.creditCards?.length ?? 0} cartões e {preview.snapshot.creditCardPurchases?.filter(p=>!p.consolidatedInvoice).length ?? 0} compras de cartão, {preview.snapshot.creditCardPurchases?.filter(p=>p.consolidatedInvoice).length ?? 0} faturas informadas e {preview.snapshot.creditCardPayments?.length ?? 0} pagamentos de fatura e {preview.snapshot.debts?.length ?? 0} dívidas e {preview.snapshot.incomeRecords?.length ?? 0} composições de renda e {preview.snapshot.budgets?.length ?? 0} orçamentos e {preview.snapshot.goals?.length ?? 0} metas.</AppText>
          <AppText accessibilityLiveRegion="polite" color="income">Backup validado. Nenhum dado foi substituído.</AppText>
          <AppText>Se confirmar, os dados atuais serão substituídos, sem mesclagem. O bloqueio e a cópia interna serão mantidos. Faça backup dos dados atuais antes de continuar.</AppText>
          <AppButton title="Concluir sem restaurar" variant="secondary" disabled={busy} onPress={() => { reset(); setNotice('Backup validado. Seus dados atuais não foram alterados.'); }} fullWidth />
          <AppButton title="Substituir dados atuais" variant="danger" disabled={busy} onPress={restore} fullWidth />
        </> : <>
          <AppButton title={file ? 'Selecionar outro arquivo' : 'Selecionar arquivo'} variant="secondary" disabled={busy} onPress={chooseFile} fullWidth />
          {file ? <AppText numberOfLines={2} color="muted">{file.name}</AppText> : null}
          <FormTextInput label="Chave de recuperação" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" importantForAutofill="no" editable={!busy} maxLength={80} />
          <AppButton title="Validar backup" disabled={busy || !file || !isRecoveryKey(key)} onPress={openFile} fullWidth />
        </> : null}
        {busy ? <AppText color="muted" accessibilityLiveRegion="polite">Processando…</AppText> : null}
        {message ? <AppText color="expense" accessibilityLiveRegion="polite">{message}</AppText> : null}
        {busy && mode === 'import' && !preview ? <AppButton title="Cancelar seleção" variant="ghost" disabled={!picker.current} onPress={() => picker.current?.abort()} fullWidth /> : null}
        <AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} fullWidth />
      </FinancialFormSheet>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, marginBottom: 12 },
  key: { fontFamily: 'monospace', fontSize: 14, lineHeight: 21 },
});
