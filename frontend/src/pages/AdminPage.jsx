import { useState } from "react";
import AgreementStatus from "../components/AgreementStatus";
import BackupsPanel from "../components/BackupsPanel";
import { useApproveLoginRequest, useLoginRequests, useRejectLoginRequest } from "../hooks/queries";
import { formatDate } from "../lib/format";
import { usePermissions } from "../lib/permissions";
import { loginStatusLabels } from "../lib/labels";
import { ConfirmDialog, EmptyState, SkeletonRows, Spinner, StatusTag, useToast } from "../ui";

export default function AdminPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const canUsers = can("USERS_MANAGE");
  const requestsQuery = useLoginRequests({ enabled: canUsers });
  const requests = requestsQuery.data ?? [];
  const approveMutation = useApproveLoginRequest();
  const rejectMutation = useRejectLoginRequest();
  const [rejectId, setRejectId] = useState(null);

  // The id currently being acted on, so only that row shows a spinner
  const busyId = (approveMutation.isPending && approveMutation.variables)
    || (rejectMutation.isPending && rejectMutation.variables)
    || null;

  async function refresh() {
    const result = await requestsQuery.refetch();
    if (!result.isError) toast.info("Lista atualizada");
  }

  async function approve(request) {
    try {
      await approveMutation.mutateAsync(request.id);
      toast.success(`Acesso aprovado para ${request.email}`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function confirmReject() {
    try {
      await rejectMutation.mutateAsync(rejectId);
      setRejectId(null);
      toast.success("Solicitação rejeitada");
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <>
      {canUsers && (
      <>
      <section className="toolbar" style={{ gridTemplateColumns: "1fr auto" }}>
        <h2>Solicitações de Acesso</h2>
        <button className="btn" onClick={refresh} disabled={requestsQuery.isFetching}>
          {requestsQuery.isFetching && <Spinner />}{requestsQuery.isFetching ? "Atualizando..." : "Atualizar"}
        </button>
      </section>
      <p className="tab-intro">
        Quem você aprova entra com o perfil padrão. Ajuste o perfil e as permissões em Usuários.
      </p>

      <section className="table-section">
        {requestsQuery.isPending && <SkeletonRows rows={4} />}
        {requestsQuery.isError && (
          <div className="state-message error error-retry">
            <span>{requestsQuery.error.message}</span>
            <button type="button" className="btn btn-sm" onClick={() => requestsQuery.refetch()}>Tentar novamente</button>
          </div>
        )}
        {requestsQuery.isSuccess && !requests.length && (
          <EmptyState title="Nenhuma solicitação" hint="Novos pedidos de acesso aparecerão aqui." />
        )}
        {requestsQuery.isSuccess && requests.length > 0 && (
          <table className="records-table" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th>Email</th>
                <th>Código</th>
                <th>Solicitado em</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((req, i) => (
                <tr key={req.id} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Email">{req.email}</td>
                  <td data-label="Código" title="Visível só para o administrador do servidor">{req.code || "-"}</td>
                  <td data-label="Solicitado em">{formatDate(req.requestedAt)}</td>
                  <td data-label="Status"><StatusTag status={req.status} label={loginStatusLabels[req.status] || req.status} /></td>
                  <td className="actions-cell">
                    <div className="actions">
                      {req.status === "PENDING" ? (
                        <>
                          <button className="btn btn-primary btn-sm" onClick={() => approve(req)} disabled={busyId === req.id}>
                            {busyId === req.id && approveMutation.isPending ? <Spinner /> : "Aprovar"}
                          </button>
                          <button className="btn danger btn-sm" onClick={() => setRejectId(req.id)} disabled={busyId === req.id}>
                            Rejeitar
                          </button>
                        </>
                      ) : (
                        <span style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
                          {req.status === "APPROVED" ? "✓ Aprovado" : "✗ Rejeitado"}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <ConfirmDialog
        open={rejectId !== null}
        title="Rejeitar solicitação?"
        message="O usuário não receberá acesso ao sistema."
        confirmLabel="Rejeitar"
        busy={rejectMutation.isPending}
        onConfirm={confirmReject}
        onCancel={() => !rejectMutation.isPending && setRejectId(null)}
      />
      </>
      )}

      {can("BACKUPS_MANAGE") && <BackupsPanel />}
      {can("AGREEMENTS_GENERATE") && (
        <section className="admin-services">
          <h2>Serviços</h2>
          <AgreementStatus />
        </section>
      )}
    </>
  );
}
