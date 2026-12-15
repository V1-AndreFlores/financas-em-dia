import type { AppSnapshot, LocalRecoveryBackup } from '../entities/AppSnapshot';

export interface IAppDataRepository {
  load(): Promise<AppSnapshot | null>;
  save(snapshot: AppSnapshot): Promise<void>;
  clear(): Promise<void>;
  resetToFactory(snapshot: AppSnapshot): Promise<void>;
  loadRecoveryBackup(): Promise<LocalRecoveryBackup | null>;
  saveRecoveryBackup(backup: LocalRecoveryBackup): Promise<void>;
  deleteRecoveryBackup(): Promise<void>;
}
