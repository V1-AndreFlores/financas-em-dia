import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AppSnapshot, LocalRecoveryBackup } from '../../domain/entities/AppSnapshot';
import type { IAppDataRepository } from '../../domain/repositories/IAppDataRepository';
import { parsePersistedSnapshot } from '../seed/preparePersistedSnapshot';
import { STORAGE_KEYS } from '../../shared/constants/storage';

export class AsyncStorageAppDataRepository implements IAppDataRepository {
  async load(): Promise<AppSnapshot | null> {
    const value = await AsyncStorage.getItem(STORAGE_KEYS.appSnapshot);

    if (value === null) {
      return null;
    }

    return parsePersistedSnapshot(value);
  }

  async save(snapshot: AppSnapshot): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.appSnapshot, JSON.stringify(snapshot));
  }

  async clear(): Promise<void> {
    await AsyncStorage.removeItem(STORAGE_KEYS.appSnapshot);
  }

  async resetToFactory(snapshot: AppSnapshot): Promise<void> {
    // AsyncStorage não oferece uma transação entre chaves; remove primeiro a
    // cópia para não expor dados anteriores depois da desativação do bloqueio.
    // O snapshot ativo foi persistido pelo serviço antes desta operação.
    await this.deleteRecoveryBackup();
    await this.save(snapshot);
  }

  async loadRecoveryBackup(): Promise<LocalRecoveryBackup | null> {
    const value = await AsyncStorage.getItem(STORAGE_KEYS.recoveryBackup);
    return value === null ? null : JSON.parse(value) as LocalRecoveryBackup;
  }

  async saveRecoveryBackup(backup: LocalRecoveryBackup): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.recoveryBackup, JSON.stringify(backup));
  }

  async deleteRecoveryBackup(): Promise<void> {
    await AsyncStorage.removeItem(STORAGE_KEYS.recoveryBackup);
  }
}
