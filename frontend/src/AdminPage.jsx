import { useEffect, useState } from "react";
import { ConfirmDialog, EmptyState, SkeletonRows, Spinner, StatusTag, useToast } from "./ui";

function formatDate(dateText) {
  if (!dateText) return "-";
  const date = new Date(dateText);
  if (Number.isNaN(date.getTime())) return dateText;
  return date.toLocaleDateString("pt-BR");
}

const statusLabels = { PENDING: "Pendente", APPROVED: "Aprovado", REJECTED: "Rejeitado" };

export default function AdminPage({ apiBase }) {
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState(null);
  const [rejectId, setRejectId] = useState(null);

  const sessionToken = localStorage.getItem("sessionToken");
  const authApiBase = apiBase.replace("/transport-requests", "");

  useEffect(() => {
    loadRequests();
  }, []);

  async function loadRequests({ manual = false } = {}) {
    try {
      if (manual) setRefreshing(true);
      setError("");
      const response = await fetch(`${authApiBase}/admin/login-requests/history`, {
        headers: { "Authorization": `Bearer ${sessionToken}` }
      });

      if (!response.ok) throw new Error("Falha ao carregar solicitações");
      setRequests(await response.json());
      if (manual) toast.info("Lista atualizada");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function approveRequest(id, email) {
    setActionLoading(id);
    try {
      const response = await fetch(`${authApiBase}/admin/login-requests/${id}/approve`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${sessionToken}` }
      });

      if (!response.ok) throw new Error("Falha ao aprovar");
      toast.success(`Acesso aprovado para ${email}`);
      await loadRequests();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionLoading(null);
    }
  }

  async function rejectRequest() {
    const id = rejectId;
    setActionLoading(id);
    try {
      const response = await fetch(`${authApiBase}/admin/login-requests/${id}/reject`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${sessionToken}` }
      });

      if (!response.ok) throw new Error("Falha ao rejeitar");
      setRejectId(null);
      toast.success("Solicitação rejeitada");
      await loadRequests();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionLoading(null);
    }
  }

  return (
    <div className="page-view">
      <section className="toolbar" style={{ gridTemplateColumns: "1fr auto" }}>
        <h2>Solicitações de Acesso</h2>
        <button className="btn" onClick={() => loadRequests({ manual: true })} disabled={refreshing}>
          {refreshing && <Spinner />}{refreshing ? "Atualizando..." : "Atualizar"}
        </button>
      </section>

      <section className={`table-section${refreshing ? " refreshing" : ""}`}>
        {loading && <SkeletonRows rows={4} />}
        {!loading && error && <p className="state-message error">{error}</p>}
        {!loading && !error && !requests.length && (
          <EmptyState title="Nenhuma solicitação" hint="Novos pedidos de acesso aparecerão aqui." />
        )}
        {!loading && !error && requests.length > 0 && (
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
                  <td data-label="Código">{req.code || "-"}</td>
                  <td data-label="Solicitado em">{formatDate(req.requestedAt)}</td>
                  <td data-label="Status"><StatusTag status={req.status} label={statusLabels[req.status] || req.status} /></td>
                  <td className="actions-cell">
                    <div className="actions">
                      {req.status === "PENDING" ? (
                        <>
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => approveRequest(req.id, req.email)}
                            disabled={actionLoading === req.id}
                          >
                            {actionLoading === req.id ? <Spinner /> : "Aprovar"}
                          </button>
                          <button
                            className="btn danger btn-sm"
                            onClick={() => setRejectId(req.id)}
                            disabled={actionLoading === req.id}
                          >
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
        busy={actionLoading !== null && actionLoading === rejectId}
        onConfirm={rejectRequest}
        onCancel={() => setRejectId(null)}
      />
    </div>
  );
}
