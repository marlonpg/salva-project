import { useState } from "react";
import { useApproveRequest, usePendingClientRequests, useRejectRequest } from "../hooks/queries";
import { formatDate } from "../lib/format";
import { Button, FormActions, Modal, useToast } from "../ui";

/**
 * Transports clients asked for on the Agenda, waiting for an answer. Approving makes it a normal
 * transport; either answer prepares an e-mail in Notificações for the manager to send or discard.
 */
export default function ClientRequestsPanel({ onOpen }) {
  const toast = useToast();
  const pendingQuery = usePendingClientRequests();
  const approve = useApproveRequest();
  const reject = useRejectRequest();
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");
  const pending = pendingQuery.data ?? [];
  if (!pending.length) return null;

  async function approveRow(row) {
    try {
      await approve.mutateAsync({ id: row.id });
      toast.success("Pedido aprovado. O e-mail de confirmação está em Notificações para revisão.");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function confirmReject(event) {
    event.preventDefault();
    try {
      await reject.mutateAsync({ id: rejecting.id, reason });
      toast.success("Pedido recusado. O e-mail para o cliente está em Notificações para revisão.");
      setRejecting(null);
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <section className="client-requests" aria-label="Pedidos de clientes">
      <h2>Pedidos de clientes aguardando aprovação <span className="count-pill">{pending.length}</span></h2>
      <ul>
        {pending.map((row) => (
          <li key={row.id} className="client-request">
            <div className="client-request-when">
              <strong>{formatDate(row.serviceDate)}</strong>
              <span className="muted">{row.serviceTime ? `${row.serviceTime.slice(0, 5)} (preferido)` : "horário a combinar"}</span>
            </div>
            <div className="client-request-what">
              <strong>{[row.patientName, row.patientSpecies].filter(Boolean).join(" · ") || "Paciente não informado"}</strong>
              <span>{row.pickupAddress} → {row.destinationAddress}</span>
              <span className="muted">{row.requester} · {row.contact}</span>
              {row.description && row.description !== "Pedido pelo cliente" && <span className="muted">“{row.description}”</span>}
            </div>
            <div className="client-request-actions">
              <Button size="sm" onClick={() => onOpen(row)}>Abrir</Button>
              <Button size="sm" onClick={() => { setRejecting(row); setReason(""); }}>Recusar</Button>
              <Button size="sm" variant="primary" busy={approve.isPending && approve.variables?.id === row.id} onClick={() => approveRow(row)}>
                Aprovar
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="field-hint">
        Use “Abrir” para ajustar horário, equipe e valor antes de aprovar. Nenhum e-mail sai sem a sua revisão em Notificações.
      </p>

      <Modal open={rejecting != null} onClose={() => setRejecting(null)}>
        <form className="editor-form" onSubmit={confirmReject}>
          <h2>Recusar pedido</h2>
          <p>{rejecting && `${rejecting.requester} · ${formatDate(rejecting.serviceDate)}`}</p>
          <label>
            Motivo (vai no e-mail e aparece na agenda do cliente)
            <textarea rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
          </label>
          <FormActions onCancel={() => setRejecting(null)} busy={reject.isPending} submitLabel="Recusar pedido" busyLabel="Recusando..." />
        </form>
      </Modal>
    </section>
  );
}
