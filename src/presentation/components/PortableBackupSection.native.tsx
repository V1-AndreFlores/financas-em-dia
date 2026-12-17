import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, StyleSheet } from 'react-native';

import { captureRecoveryBackup, restoreExternalRecoveryBackup } from '../../application/store';
import type { LocalRecoveryBackup } from '../../domain/entities/AppSnapshot';
import { discardAndroidBackupSelection, getAndroidBackupStatus, getSelectedAndroidBackup, selectAndroidBackup, shareAndroidBackup, subscribeAndroidBackup } from '../../infrastructure/backup/androidBackupFiles.native';
import { decryptPortableBackup, encryptPortableBackup, isRecoveryKey, type PortableBackupExport } from '../../infrastructure/backup/portableBackup';
import { AppButton } from './AppButton';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { FormTextInput } from './FormTextInput';

export function PortableBackupSection({ disabled }: { disabled: boolean }) {
  if (Platform.OS !== 'android') return null;
  return <AndroidBackupSection disabled={disabled} />;
}

function AndroidBackupSection({ disabled }: { disabled: boolean }) {
  const status = useSyncExternalStore(subscribeAndroidBackup, getAndroidBackupStatus);
  const [mode, setMode] = useState<'export' | 'import' | null>(null);
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState<PortableBackupExport | null>(null);
  const [key, setKey] = useState('');
  const [preview, setPreview] = useState<LocalRecoveryBackup | null>(null);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const mounted = useRef(false);
  const pending = useRef(false);
  const generation = useRef(0);

  const reset = () => {
    setMode(null); setPrepared(null); setKey(''); setPreview(null); setMessage('');
  };
  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        generation.current += 1;
        // Não manter chave, prévia descriptografada ou modal após sair do app.
        reset(); setNotice('');
      }
    });
    return () => { mounted.current = false; generation.current += 1; subscription.remove(); };
  }, []);

  const run = async (operation: (active: () => boolean) => Promise<void>, errorMessage: string) => {
    if (pending.current || disabled || AppState.currentState !== 'active') return;
    pending.current = true;
    const current = generation.current;
    const active = () => mounted.current && generation.current === current && AppState.currentState === 'active';
    setBusy(true); setMessage('');
    try { await operation(active); }
    catch { if (active()) { setMessage(errorMessage); setNotice(errorMessage); } }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  };
  const close = () => {
    if (pending.current) return;
    if (mode === 'import') discardAndroidBackupSelection();
    reset();
  };
  const choose = () => void run(async (active) => {
    reset(); setNotice('');
    const selected = await selectAndroidBackup();
    if (active()) setNotice(selected ? 'Arquivo selecionado. Toque em Continuar importação.' : 'Seleção cancelada.');
  }, 'Não foi possível ler o arquivo. Selecione um backup compatível de até 24 MiB, disponível localmente.');
  const startImport = () => {
    setNotice('');
    if (getSelectedAndroidBackup()) { setMode('import'); setMessage(''); }
    else choose();
  };
  const prepare = () => void run(async (active) => {
    const result = await encryptPortableBackup(captureRecoveryBackup());
    if (active()) setPrepared(result);
  }, 'Não foi possível preparar o backup protegido.');
  const share = () => void run(async (active) => {
    if (!prepared) return;
    const content = prepared.content;
    // A chave não acompanha o arquivo e não é preservada ao abrir o seletor.
    reset();
    await shareAndroidBackup(content, active);
    if (active()) setNotice('Compartilhamento encerrado. Confira no destino se o arquivo foi salvo.');
  }, 'Não foi possível compartilhar o backup. Gere uma nova cópia e guarde a nova chave.');
  const open = () => void run(async (active) => {
    const content = getSelectedAndroidBackup();
    if (!content) { reset(); setNotice('A seleção expirou. Selecione o arquivo novamente.'); return; }
    const result = await decryptPortableBackup(content, key);
    if (active()) { discardAndroidBackupSelection(); setPreview(result); setKey(''); }
  }, 'Não foi possível validar o backup. Confira a chave e a integridade do arquivo.');
  const restore = () => void run(async (active) => {
    if (!preview || !active()) return;
    const result = await restoreExternalRecoveryBackup(preview);
    if (active()) {
      reset();
      setNotice(result.warnings ? 'Dados restaurados. Confira a configuração dos lembretes.' : 'Dados restaurados. O bloqueio do dispositivo foi preservado.');
    }
  }, 'A restauração não foi confirmada. Confira os dados atuais antes de tentar novamente.');

  const unavailable = disabled || busy || status === 'selecting' || status === 'sharing';
  return (
    <AppCard style={styles.section}>
      <AppText variant="subtitle">Backup externo</AppText>
      <AppText color="muted">Salve uma cópia criptografada e guarde a chave separadamente. Salve fora do aplicativo, em uma pasta ou serviço seguro. Verifique o arquivo antes de desinstalar. O aplicativo não envia backups automaticamente.</AppText>
      <AppButton title="Criar backup criptografado" variant="secondary" disabled={unavailable} onPress={() => { discardAndroidBackupSelection(); setNotice(''); setMode('export'); }} fullWidth />
      <AppButton title={status === 'selected' ? 'Continuar importação' : 'Restaurar backup criptografado'} variant="secondary" disabled={unavailable} onPress={startImport} fullWidth />
      {status === 'selected' ? <>
        <AppText color="muted">Arquivo selecionado. Após desbloquear, continue a importação em até 5 minutos.</AppText>
        <AppButton title="Descartar seleção" variant="ghost" disabled={unavailable} onPress={() => { discardAndroidBackupSelection(); setNotice(''); }} fullWidth />
      </> : null}
      {status === 'selecting' || status === 'sharing' ? <AppText color="muted">Aguardando o seletor do Android…</AppText> : null}
      {notice ? <AppText accessibilityLiveRegion="polite">{notice}</AppText> : status === 'selection-error' ? <AppText color="expense">Não foi possível ler o arquivo. Selecione um backup compatível de até 24 MiB, disponível localmente.</AppText> : status === 'share-error' ? <AppText color="expense">Não foi possível compartilhar o backup. Gere uma nova cópia.</AppText> : status === 'share-finished' ? <AppText color="muted">Compartilhamento encerrado. Confira no destino se o arquivo foi salvo.</AppText> : null}
      <FinancialFormSheet visible={mode !== null} title={mode === 'export' ? 'Exportar backup' : 'Importar backup'} busy={busy} onClose={close}>
          {mode === 'export' ? prepared ? <>
            <AppText color="muted">Guarde a chave em local seguro, separado do arquivo. Sem ela, não será possível restaurar os dados. Guarde a chave antes de sair desta tela; se sair, será necessário gerar outra cópia. Não é o PIN do aplicativo.</AppText>
            <AppText selectable style={styles.key}>{prepared.recoveryKey}</AppText>
            <AppButton title="Guardei a chave: compartilhar" disabled={busy} onPress={share} fullWidth />
          </> : <>
            <AppText color="muted">Contém seus dados financeiros e configurações, sem PIN ou credenciais. Será gerada uma nova chave aleatória para esta cópia.</AppText>
            <AppButton title="Gerar chave e backup" disabled={busy} onPress={prepare} fullWidth />
          </> : mode === 'import' ? preview ? <>
            <AppText color="muted">Cópia de {new Date(preview.createdAt).toLocaleString('pt-BR')}. {preview.snapshot.transactions.length} lançamentos, {preview.snapshot.accounts.length} contas e {preview.snapshot.categories.length} categorias, {preview.snapshot.creditCards?.length ?? 0} cartões e {preview.snapshot.creditCardPurchases?.filter(p=>!p.consolidatedInvoice).length ?? 0} compras de cartão, {preview.snapshot.creditCardPurchases?.filter(p=>p.consolidatedInvoice).length ?? 0} faturas informadas e {preview.snapshot.creditCardPayments?.length ?? 0} pagamentos de fatura e {preview.snapshot.debts?.length ?? 0} dívidas e {preview.snapshot.incomeRecords?.length ?? 0} composições de renda e {preview.snapshot.budgets?.length ?? 0} orçamentos e {preview.snapshot.goals?.length ?? 0} metas.</AppText>
            <AppText accessibilityLiveRegion="polite" color="income">Backup validado. Nenhum dado foi substituído.</AppText>
            <AppText>Se confirmar, os dados atuais serão substituídos, sem mesclagem. O bloqueio e a cópia interna serão mantidos. Faça backup dos dados atuais antes de continuar.</AppText>
            <AppButton title="Concluir sem restaurar" variant="secondary" disabled={busy} onPress={() => { reset(); setNotice('Backup validado. Seus dados atuais não foram alterados.'); }} fullWidth />
            <AppButton title="Substituir dados atuais" variant="danger" disabled={busy} onPress={restore} fullWidth />
          </> : <>
            <AppText color="muted">Informe a chave associada ao arquivo selecionado. A chave não será armazenada.</AppText>
            <FormTextInput label="Chave de recuperação" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" importantForAutofill="no" editable={!busy} maxLength={80} />
            <AppButton title="Validar backup" disabled={busy || status !== 'selected' || !isRecoveryKey(key)} onPress={open} fullWidth />
            {status !== 'selected' ? <AppText color="muted">Seleção indisponível. Cancele e selecione novamente.</AppText> : null}
            <AppButton title="Selecionar outro arquivo" variant="secondary" disabled={busy} onPress={choose} fullWidth />
          </> : null}
          {busy ? <AppText color="muted" accessibilityLiveRegion="polite">Processando…</AppText> : null}
          {message ? <AppText color="expense" accessibilityLiveRegion="polite">{message}</AppText> : null}
          <AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} fullWidth />
      </FinancialFormSheet>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, marginBottom: 12 },
  key: { fontFamily: 'monospace', fontSize: 14, lineHeight: 21 },
});
