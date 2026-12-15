// A manutenção de arquivos temporários Android não se aplica ao navegador.
export function cleanupAndroidBackupFiles(): boolean { return true; }
export function clearAndroidBackupArtifacts(): boolean { return true; }
