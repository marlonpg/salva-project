import { useCreateBackup, useBackups } from "../hooks/queries";
import { EmptyState, SkeletonRows, Spinner, useToast } from "../ui";

function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function dateTime(instant) {
  return new Date(instant).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function relativeAge(instant) {
  const hours = (Date.now() - new Date(instant).getTime()) / 36e5;
  if (hours < 1) return "há poucos minutos";
  if (hours < 24) return `há ${Math.floor(hours)} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

/** Backup status, history and a manual "backup now" action. */
export default function BackupsPanel() {
  const toast = useToast();
  const backupsQuery = useBackups();
  const createBackup = useCreateBackup();
  const backups = backupsQuery.data ?? [];
  const latest = backups[0];
  const stale = !latest || Date.now() - new Date(latest.createdAt).getTime() > 2 * 24 * 36e5;

  async function backupNow() {
    try {
      const file = await createBackup.mutateAsync();
      toast.success(`Backup criado (${fileSize(file.sizeBytes)})`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <section className="backups-panel">
      <div className="toolbar" style={{ gridTemplateColumns: "1fr auto" }}>
        <div>
          <h2>Backups do banco de dados</h2>
          {backupsQuery.isSuccess && (
            <p className={`backup-status ${stale ? "stale" : "ok"}`}>
              {latest
                ? <>Último backup {relativeAge(latest.createdAt)} · {dateTime(latest.createdAt)}</>
                : "Nenhum backup ainda"}
              {stale && " — faça um backup agora"}
            </p>
          )}
        </div>
        <button className="btn btn-primary" onClick={backupNow} disabled={createBackup.isPending}>
          {createBackup.isPending && <Spinner />}{createBackup.isPending ? "Criando..." : "Fazer backup agora"}
        </button>
      </div>

      <div className="table-section">
        {backupsQuery.isPending && <SkeletonRows rows={3} />}
        {backupsQuery.isError && (
          <div className="state-message error error-retry">
            <span>{backupsQuery.error.message}</span>
            <button type="button" className="btn btn-sm" onClick={() => backupsQuery.refetch()}>Tentar novamente</button>
          </div>
        )}
        {backupsQuery.isSuccess && !backups.length && (
          <EmptyState title="Nenhum backup ainda" hint="Backups automáticos rodam todo dia às 3h e ao iniciar o sistema." />
        )}
        {backupsQuery.isSuccess && backups.length > 0 && (
          <table className="records-table" style={{ minWidth: 520 }}>
            <thead>
              <tr><th>Arquivo</th><th>Criado em</th><th>Tamanho</th></tr>
            </thead>
            <tbody>
              {backups.map((backup, i) => (
                <tr key={backup.name} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Arquivo">{backup.name}</td>
                  <td data-label="Criado em">{dateTime(backup.createdAt)}</td>
                  <td data-label="Tamanho" className="num">{fileSize(backup.sizeBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="backup-hint">
        Os arquivos ficam na pasta <code>backups/</code> do projeto (os 14 mais recentes são mantidos).
        Para cópia fora deste computador, sincronize essa pasta com Google Drive ou OneDrive.
      </p>
    </section>
  );
}
