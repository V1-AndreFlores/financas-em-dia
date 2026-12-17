import { useEffect, useRef, useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../application/navigation/AppNavigator';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { deleteLocalRecoveryBackup, loadLocalRecoveryBackup, replaceLocalData, saveLocalRecoveryBackup } from '../../application/store';
import { useAppDispatch, useAppSelector } from '../../application/store/hooks';
import type { AppLockMode, ThemePreference } from '../../domain/entities/Settings';
import {
  appLockModeChanged,
  financialMonthStartDayChanged,
  notificationSettingsChanged,
  themeChanged,
} from '../../features/settings/settingsSlice';
import { clearAndroidBackupArtifacts } from '../../infrastructure/backup/androidBackupFiles';
import { cleanupStatementFiles } from '../../infrastructure/reports/statementFiles';
import { notificationService } from '../../infrastructure/notifications/notificationService';
import { securityService } from '../../infrastructure/security/securityService';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AppButton } from '../components/AppButton';
import { AppCard } from '../components/AppCard';
import { AppDialog } from '../components/AppDialog';
import { AppHeader } from '../components/AppHeader';
import { AppScreen } from '../components/AppScreen';
import { AppText } from '../components/AppText';
import { CategorySettingsSection } from '../components/CategorySettingsSection';
import { IncomeSection } from '../components/IncomeSection';
import { FilterChip } from '../components/FilterChip';
import { FormTextInput } from '../components/FormTextInput';
import { PinSetupModal } from '../components/PinSetupModal';
import { PortableBackupSection } from '../components/PortableBackupSection';
import { SectionTitle } from '../components/SectionTitle';
import { DetailDisclosure, ModuleBack, ModuleMenu, useModulePage, type ModuleItem } from '../components/ModuleMenu';

const MODAL_TRANSITION_DELAY = 190;
const PRIVACY_POLICY_URL = 'https://v1-andreflores.github.io/politica-de-privacidade/financas-em-dia/';

interface FeedbackDialogState {
  title: string;
  message: string;
  actionTitle?: string;
}

type SettingsPage = 'income' | 'categories' | 'appearance' | 'cycle' | 'reminders' | 'security' | 'backup';
const financialMenu: readonly ModuleItem<SettingsPage>[] = [
  { id: 'categories', title: 'Categorias', icon: 'pricetags-outline' },
];
const preferencesMenu: readonly ModuleItem<SettingsPage>[] = [
  { id: 'appearance', title: 'Aparência', icon: 'color-palette-outline' },
  { id: 'cycle', title: 'Período financeiro', icon: 'calendar-outline' },
  { id: 'reminders', title: 'Lembretes', icon: 'notifications-outline' },
];
const legacyIncomeMenu: ModuleItem<SettingsPage> = { id: 'income', title: 'Histórico de receitas detalhadas', icon: 'document-text-outline' };
const securityMenu: readonly ModuleItem<SettingsPage>[] = [
  { id: 'security', tone: 'brand', title: 'Proteção do aplicativo', icon: 'lock-closed-outline' },
  { id: 'backup', tone: 'brand', title: 'Backup e restauração', icon: 'shield-checkmark-outline' },
];

export function SettingsScreen({ route, navigation }: BottomTabScreenProps<RootTabParamList, 'Ajustes'>) {
  const { page, open, close } = useModulePage<SettingsPage>();
  useEffect(() => {
    if (route.params?.module) {
      open(route.params.module);
      navigation.setParams({ module: undefined });
    }
  }, [route.params?.module, navigation, open]);
  const dispatch = useAppDispatch();
  const incomeRecords = useAppSelector(state => state.income.items);
  const settings = useAppSelector((state) => state.settings);

  const [financialDayInput, setFinancialDayInput] = useState(
    String(settings.financialMonthStartDay),
  );
  const [pinSetupVisible, setPinSetupVisible] = useState(false);
  const [feedbackDialog, setFeedbackDialog] =
    useState<FeedbackDialogState | null>(null);
  const [dataAction, setDataAction] = useState<'transactions' | 'factory' | 'restore' | 'backup' | 'deleteBackup' | null>(null);
  const [dataBusy, setDataBusy] = useState(false);
  const dataBusyRef = useRef(false);
  const [backupDate, setBackupDate] = useState<string | null>(null);
  const [backupReadFailed, setBackupReadFailed] = useState(false);

  const refreshBackup = async () => {
    try {
      const backup = await loadLocalRecoveryBackup();
      setBackupDate(backup?.createdAt ?? null);
      setBackupReadFailed(false);
    } catch {
      setBackupDate(null);
      setBackupReadFailed(true);
    }
  };

  useEffect(() => { void refreshBackup(); }, []);
  useEffect(() => {
    setFinancialDayInput(String(settings.financialMonthStartDay));
  }, [settings.financialMonthStartDay]);
  const feedbackTransitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (feedbackTransitionTimer.current) {
        clearTimeout(feedbackTransitionTimer.current);
      }
    },
    [],
  );

  const showFeedback = (
    title: string,
    message: string,
    actionTitle = 'Continuar',
  ) => {
    setFeedbackDialog({ title, message, actionTitle });
  };

  const showFeedbackAfterTransition = (title: string, message: string) => {
    if (feedbackTransitionTimer.current) {
      clearTimeout(feedbackTransitionTimer.current);
    }

    feedbackTransitionTimer.current = setTimeout(() => {
      showFeedback(title, message);
      feedbackTransitionTimer.current = null;
    }, MODAL_TRANSITION_DELAY);
  };

  const saveFinancialDay = () => {
    const day = Number(financialDayInput);

    if (!Number.isInteger(day) || day < 1 || day > 28) {
      showFeedback(
        'Dia inválido',
        'Informe um número inteiro entre 1 e 28.',
        'Corrigir',
      );
      return;
    }

    dispatch(financialMonthStartDayChanged(day));
    showFeedback('Ciclo atualizado', `O ciclo financeiro começará no dia ${day}.`);
  };

  const saveNotificationSettings = async (enabled: boolean) => {
    if (enabled) {
      const granted = await notificationService.requestPermission();

      if (!granted) {
        showFeedback(
          'Notificações não ativadas',
          Platform.OS === 'web'
            ? 'Os lembretes locais desta versão estão disponíveis no Android e iOS.'
            : 'A permissão foi negada. Você pode liberá-la nas configurações do aparelho.',
        );
        return;
      }
    }

    dispatch(
      notificationSettingsChanged({
        notificationsEnabled: enabled,
        notificationDaysBefore: settings.notificationDaysBefore,
        notificationHour: settings.notificationHour,
      }),
    );
  };

  const updateNotificationTiming = (daysBefore: number, hour: number) => {
    dispatch(
      notificationSettingsChanged({
        notificationsEnabled: settings.notificationsEnabled,
        notificationDaysBefore: daysBefore,
        notificationHour: hour,
      }),
    );
  };

  const enableBiometric = async () => {
    if (Platform.OS === 'web') {
      showFeedback(
        'Biometria indisponível',
        'A biometria é suportada apenas no aplicativo instalado no Android ou iOS.',
      );
      return;
    }

    if (!(await securityService.isBiometricAvailable())) {
      showFeedback(
        'Biometria não configurada',
        'Cadastre uma impressão digital ou reconhecimento facial nas configurações do aparelho.',
      );
      return;
    }

    if (!(await securityService.authenticateBiometric())) {
      showFeedback(
        'Autenticação cancelada',
        'A biometria não foi ativada porque a identidade não foi confirmada.',
      );
      return;
    }

    await securityService.clearPin();
    dispatch(appLockModeChanged('biometric'));
    showFeedback(
      'Biometria ativada',
      'O aplicativo será bloqueado ao abrir e quando retornar do segundo plano.',
    );
  };

  const disableAppLock = async () => {
    await securityService.clearPin();
    dispatch(appLockModeChanged('none'));
    showFeedback(
      'Proteção desativada',
      'O aplicativo não solicitará autenticação ao abrir.',
    );
  };

  const savePin = async (pin: string) => {
    await securityService.setPin(pin);
    dispatch(appLockModeChanged('pin'));
    setPinSetupVisible(false);
    showFeedback(
      'PIN ativado',
      'O PIN será solicitado ao abrir ou retornar ao aplicativo.',
    );
  };

  const confirmDataAction = async (backupFirst = false) => {
    if (!dataAction || dataBusyRef.current) return;
    dataBusyRef.current = true;
    setDataBusy(true);
    let title = '';
    let message = '';
    try {
      if (dataAction === 'backup') {
        await saveLocalRecoveryBackup();
        title = 'Cópia criada';
        message = 'A cópia de recuperação foi gravada neste dispositivo. Ela não substitui um backup externo.';
      } else if (dataAction === 'deleteBackup') {
        await deleteLocalRecoveryBackup();
        title = 'Cópia excluída';
        message = 'Os dados atuais não foram alterados.';
      } else {
        const result = await replaceLocalData(dataAction, backupFirst);
        title = dataAction === 'restore' ? 'Dados restaurados' : 'Dados redefinidos';
        message = dataAction === 'transactions'
          ? 'Os lançamentos, ajustes de saldo, registros de renda, dívidas, orçamentos e metas foram apagados. Contas, saldos iniciais, cartões, categorias e configurações foram preservados.'
          : dataAction === 'factory'
            ? 'Os cadastros e ajustes padrão foram restaurados. A cópia interna foi excluída.'
            : 'A cópia substituiu os dados atuais. O método de bloqueio deste dispositivo foi preservado.';
        if (dataAction === 'factory' && !clearAndroidBackupArtifacts()) message += ' A limpeza dos arquivos temporários não foi concluída.';
        if (!cleanupStatementFiles(true)) message += ' A limpeza dos extratos temporários não foi concluída.';
        if (result.warnings) message += ' A gravação foi concluída, mas a limpeza do PIN ou a atualização dos lembretes não foi concluída. Confira os ajustes.';
      }
    } catch {
      title = 'Não foi possível concluir';
      message = 'A operação não foi confirmada. Confira os dados atuais e a cópia de recuperação antes de tentar novamente.';
    } finally {
      await refreshBackup();
      dataBusyRef.current = false;
      setDataBusy(false);
      setDataAction(null);
      showFeedbackAfterTransition(title, message);
    }
  };

  const isReset = dataAction === 'transactions' || dataAction === 'factory';
  const dataTitle = dataAction === 'transactions' ? 'Apagar lançamentos?'
    : dataAction === 'factory' ? 'Apagar todos os dados e redefinir o aplicativo?'
      : dataAction === 'restore' ? 'Restaurar cópia de recuperação?'
        : dataAction === 'backup' ? 'Criar cópia de recuperação?' : 'Excluir cópia de recuperação?';
  const dataMessage = dataAction === 'transactions'
    ? 'Todos os lançamentos, ajustes de saldo, parcelas, recorrências, compras e pagamentos de cartão e registros de dívidas, renda, orçamentos e metas serão apagados. Os saldos iniciais das contas, cadastros e configurações serão mantidos.'
    : dataAction === 'factory'
      ? 'Lançamentos, cartões, compras, dívidas, renda, orçamentos, metas, contas personalizadas, categorias, PIN, ajustes e a cópia de recuperação interna serão apagados. Esta ação não pode ser desfeita.'
      : dataAction === 'restore'
        ? 'Os dados atuais serão substituídos pela cópia. O bloqueio atual será mantido. Esta ação não mescla os registros.'
        : dataAction === 'backup'
          ? 'A cópia contém informações financeiras e é gravada no armazenamento local do aplicativo, sem criptografia adicional. O aplicativo não envia a cópia pela internet. Substitui qualquer cópia anterior. Não protege contra desinstalação ou perda do aparelho.'
          : 'A cópia será excluída definitivamente. Os dados atuais serão preservados.';

  const setTheme = (preference: ThemePreference) => {
    dispatch(themeChanged(preference));
  };

  const openPrivacyPolicy = async () => {
    try {
      await Linking.openURL(PRIVACY_POLICY_URL);
    } catch {
      showFeedback('Política de privacidade', 'Não foi possível abrir a página. Verifique a conexão ou tente novamente.');
    }
  };

  const selectLockMode = (mode: AppLockMode) => {
    if (mode === 'none') {
      void disableAppLock();
    } else if (mode === 'biometric') {
      void enableBiometric();
    } else {
      setPinSetupVisible(true);
    }
  };

  return (
    <>
      <AppScreen key={page ?? 'menu'}>
        {page === null ? <>
          <AppHeader title="Ajustes" />
          <ModuleMenu title="Classificação" items={financialMenu} onSelect={open} />
          <ModuleMenu title="Aplicativo" items={preferencesMenu} onSelect={open} />
          <ModuleMenu title="Dados e segurança" items={incomeRecords.length ? [...securityMenu, legacyIncomeMenu] : securityMenu} onSelect={open} />
          <AppButton title="Política de privacidade" variant="secondary" onPress={() => void openPrivacyPolicy()} fullWidth />
          <AppText variant="caption" color="muted">Abre a política no navegador. Requer conexão com a internet.</AppText>
        </> : <>
          <ModuleBack label="Voltar aos ajustes" onPress={close} />
          <AppHeader title={[...financialMenu, ...preferencesMenu, ...securityMenu, legacyIncomeMenu].find(item => item.id === page)!.title} />
        </>}

        {page === 'appearance' && <>
        <SectionTitle title="Tema de exibição" description="Escolha o tema usado em todas as telas do aplicativo." />
        <AppCard style={styles.sectionCard}>
          <View style={styles.chips}>
            {(['light', 'dark'] as ThemePreference[]).map((preference) => (
              <FilterChip
                key={preference}
                label={preference === 'light' ? 'Claro' : 'Escuro'}
                selected={settings.theme === preference}
                onPress={() => setTheme(preference)}
              />
            ))}
          </View>
        </AppCard>
        </>}

        {page === 'cycle' && <>
        <SectionTitle
          title="Início do ciclo financeiro"
          description="Use um dia entre 1 e 28 para funcionar corretamente em todos os meses."
        />
        <AppCard style={styles.sectionCard}>
          <FormTextInput
            label="Dia do mês"
            keyboardType="number-pad"
            maxLength={2}
            onChangeText={(value) =>
              setFinancialDayInput(value.replace(/\D/g, ''))
            }
            placeholder="1"
            value={financialDayInput}
          />
          <View style={styles.chips}>
            {[1, 5, 10, 15, 20, 25].map((day) => (
              <FilterChip
                key={day}
                label={`Dia ${day}`}
                selected={Number(financialDayInput) === day}
                onPress={() => setFinancialDayInput(String(day))}
              />
            ))}
          </View>
          <AppText variant="caption" color="muted" style={styles.explanation}>
            A navegação por ciclos permite consultar meses anteriores e futuros sem alterar esta configuração.
          </AppText>
          <AppButton
            title="Salvar dia do ciclo"
            onPress={saveFinancialDay}
            fullWidth
          />
        </AppCard>
        </>}

        {page === 'reminders' && <>
        <SectionTitle
          title="Avisos de vencimento"
          description="Notificações locais para despesas pendentes próximas da data informada."
        />
        <AppCard style={styles.sectionCard}>
          <View style={styles.chips}>
            <FilterChip
              label="Desativados"
              selected={!settings.notificationsEnabled}
              onPress={() => void saveNotificationSettings(false)}
            />
            <FilterChip
              label="Ativados"
              selected={settings.notificationsEnabled}
              onPress={() => void saveNotificationSettings(true)}
            />
          </View>

          <AppText variant="caption" color="muted" style={styles.subLabel}>
            Avisar com antecedência
          </AppText>
          <View style={styles.chips}>
            {[0, 1, 2, 3, 5, 7].map((days) => (
              <FilterChip
                key={days}
                label={
                  days === 0 ? 'No dia' : `${days} dia${days > 1 ? 's' : ''} antes`
                }
                selected={settings.notificationDaysBefore === days}
                onPress={() =>
                  updateNotificationTiming(days, settings.notificationHour)
                }
              />
            ))}
          </View>

          <AppText variant="caption" color="muted" style={styles.subLabel}>
            Horário
          </AppText>
          <View style={styles.chips}>
            {[8, 9, 12, 18, 20].map((hour) => (
              <FilterChip
                key={hour}
                label={`${String(hour).padStart(2, '0')}:00`}
                selected={settings.notificationHour === hour}
                onPress={() =>
                  updateNotificationTiming(
                    settings.notificationDaysBefore,
                    hour,
                  )
                }
              />
            ))}
          </View>
          <AppText variant="caption" color="muted">
            São agendados até 64 lembretes futuros. Alterações nos lançamentos reprogramam os avisos automaticamente.
          </AppText>
        </AppCard>
        </>}

        {page === 'security' && <>
        <SectionTitle
          title="Método de bloqueio"
          description="A biometria ou o PIN bloqueiam a interface; os dados financeiros continuam armazenados localmente."
        />
        <AppCard style={styles.sectionCard}>
          <View style={styles.chips}>
            <FilterChip
              label="Sem bloqueio"
              selected={settings.appLockMode === 'none'}
              onPress={() => selectLockMode('none')}
            />
            <FilterChip
              label="Biometria"
              selected={settings.appLockMode === 'biometric'}
              onPress={() => selectLockMode('biometric')}
            />
            <FilterChip
              label="PIN"
              selected={settings.appLockMode === 'pin'}
              onPress={() => selectLockMode('pin')}
            />
          </View>
          {settings.appLockMode === 'pin' ? (
            <AppButton
              title="Alterar PIN"
              variant="secondary"
              onPress={() => setPinSetupVisible(true)}
              fullWidth
            />
          ) : null}
        </AppCard>
        </>}

        {page === 'income' && <>
        <IncomeSection />
        </>}

        {page === 'categories' && <CategorySettingsSection />}

        {page === 'backup' && <>
        <PortableBackupSection disabled={dataBusy} />
        <DetailDisclosure title="Gerenciamento avançado de dados">
        <SectionTitle title="Cópia de recuperação local" />
        <AppCard style={styles.sectionCard}>
          <AppText color="muted" style={styles.explanation}>
            {backupReadFailed ? 'Cópia de recuperação inválida ou indisponível.' : backupDate
              ? `Última cópia local: ${new Date(backupDate).toLocaleString('pt-BR')}`
              : 'Nenhuma cópia de recuperação local.'}
          </AppText>
          <AppText color="muted" style={styles.explanation}>
            A cópia fica no dispositivo e não protege contra desinstalação ou perda do aparelho.
          </AppText>
          <View style={styles.dataActions}>
            <AppButton title="Criar cópia de recuperação" variant="secondary" disabled={dataBusy}
              onPress={() => setDataAction('backup')} fullWidth />
            <AppButton title="Restaurar cópia de recuperação" variant="secondary" disabled={dataBusy || !backupDate || backupReadFailed}
              onPress={() => setDataAction('restore')} fullWidth />
          </View>
        </AppCard>
        <SectionTitle title="Limpeza e exclusão" description="Operações definitivas. Verifique seu backup antes de continuar." />
        <AppCard style={styles.sectionCard}>
          <View style={styles.dataActions}>
            <AppButton title="Excluir cópia de recuperação" variant="danger" disabled={dataBusy || (!backupDate && !backupReadFailed)}
              onPress={() => setDataAction('deleteBackup')} fullWidth />
            <AppButton title="Apagar somente lançamentos" variant="danger" disabled={dataBusy}
              onPress={() => setDataAction('transactions')} fullWidth />
            <AppButton title="Apagar todos os dados e redefinir" variant="danger" disabled={dataBusy}
              onPress={() => setDataAction('factory')} fullWidth />
          </View>
        </AppCard>
        </DetailDisclosure>
        </>}

      </AppScreen>

      <PinSetupModal
        visible={pinSetupVisible}
        onRequestClose={() => setPinSetupVisible(false)}
        onSave={savePin}
        onValidationError={(title, message) =>
          showFeedback(title, message, 'Corrigir')
        }
      />

      <AppDialog
        visible={dataAction !== null}
        title={dataBusy ? 'Processando…' : dataTitle}
        message={dataBusy ? 'Aguarde a conclusão da gravação local.' : dataMessage}
        onRequestClose={() => { if (!dataBusyRef.current) setDataAction(null); }}
        actions={[
          ...(dataAction === 'transactions' ? [{
            title: 'Criar/substituir cópia e apagar',
            variant: 'secondary' as const,
            disabled: dataBusy,
            onPress: () => void confirmDataAction(true),
          }] : []),
          {
            title: dataAction === 'factory' ? 'Restaurar e apagar cópia' : isReset ? 'Apagar sem criar nova cópia' : dataAction === 'restore' ? 'Substituir dados atuais' : dataAction === 'backup' ? 'Criar/substituir cópia' : 'Excluir cópia',
            variant: dataAction === 'backup' ? 'primary' : 'danger',
            disabled: dataBusy,
            onPress: () => void confirmDataAction(),
          },
          { title: 'Cancelar', variant: 'ghost', disabled: dataBusy, onPress: () => { if (!dataBusyRef.current) setDataAction(null); } },
        ]}
      />

      <AppDialog
        visible={feedbackDialog !== null}
        title={feedbackDialog?.title ?? ''}
        message={feedbackDialog?.message}
        onRequestClose={() => setFeedbackDialog(null)}
        actions={[
          {
            title: feedbackDialog?.actionTitle ?? 'Entendi',
            onPress: () => setFeedbackDialog(null),
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  dataActions: {
    gap: 10,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  explanation: {
    marginBottom: 16,
  },
  list: {
    marginTop: 16,
    gap: 10,
  },
  listContent: {
    flex: 1,
    marginRight: 8,
  },
  listLabel: {
    fontWeight: '600',
  },
  listRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 84,
    paddingVertical: 8,
  },
  rowActions: {
    alignItems: 'stretch',
    gap: 6,
    minWidth: 100,
  },
  sectionCard: {
    marginBottom: 12,
  },
  subLabel: {
    marginBottom: 8,
  },
});
