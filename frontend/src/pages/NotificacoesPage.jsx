import { useMemo, useState } from "react";
import { SendIcon } from "../components/icons";
import RoutinesPanel from "../components/RoutinesPanel";
import { useDiscardNotification, useNotifications, useSendNotification, useUpdateNotification } from "../hooks/queries";
import { useUrlState } from "../hooks/useUrlState";
import { formatDateTime as dateTime } from "../lib/format";
import { Button, ConfirmDialog, EmptyState, ErrorRetry, SkeletonRows, StatusTag, Tabs, useToast } from "../ui";

const statusInfo = {
  PENDING: { label: "Aguardando aprovação", tone: "warn" },
  FAILED: { label: "Falhou", tone: "bad" },
  SENT: { label: "Enviada", tone: "ok" },
  DISCARDED: { label: "Descartada", tone: "neutral" }
};

const kindLabels = {
  INVOICE_REQUEST: "Pedido de nota fiscal",
  REQUEST_APPROVED: "Transporte confirmado",
  REQUEST_REJECTED: "Pedido recusado",
  STOCK_EXPIRING: "Medicamentos vencendo",
  STOCK_LOW: "Estoque acabando",
  PAYMENT_REMINDER: "Lembrete de pagamento",
  TEAM_TO_PAY: "Equipe a pagar"
};

const filters = {
  TODO: { label: "Para revisar", test: (n) => n.status === "PENDING" || n.status === "FAILED" },
  SENT: { label: "Enviadas", test: (n) => n.status === "SENT" },
  DISCARDED: { label: "Descartadas", test: (n) => n.status === "DISCARDED" },
  ALL: { label: "Todas", test: () => true }
};

const emailOk = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((value || "").trim());


/** One message: editable while waiting; approving sends it. */
function NotificationCard({ notification, toast, onDiscard }) {
  const update = useUpdateNotification();
  const send = useSendNotification();
  const editable = notification.status === "PENDING" || notification.status === "FAILED";
  const initial = { recipient: notification.recipient, subject: notification.subject, body: notification.body };
  const [draft, setDraft] = useState(initial);
  const dirty = draft.recipient !== initial.recipient || draft.subject !== initial.subject || draft.body !== initial.body;
  const info = statusInfo[notification.status] || { label: notification.status, tone: "neutral" };
  const busy = update.isPending || send.isPending;

  async function save() {
    try {
      await update.mutateAsync({ id: notification.id, payload: draft });
      toast.success("Mensagem salva");
      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    }
  }

  async function approve() {
    if (!emailOk(draft.recipient)) {
      toast.error(`Informe um e-mail válido para ${notification.recipientName || "o destinatário"}.`);
      return;
    }
    if (dirty && !(await save())) return;
    try {
      const result = await send.mutateAsync(notification.id);
      if (result?.status === "SENT") toast.success(`Enviado para ${result.recipient}`);
      else toast.error(result?.error || "Não foi possível enviar.");
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <article className={`notification-card notification-${notification.status.toLowerCase()}`}>
      <header>
        <div>
          <strong>{notification.recipientName || "Sem nome"}</strong>
          <small className="muted">{kindLabels[notification.kind] || notification.kind} · e-mail · criada em {dateTime(notification.createdAt)}</small>
        </div>
        <StatusTag status={notification.status} label={info.label} tone={info.tone} />
      </header>

      {notification.status === "FAILED" && notification.error && (
        <p className="state-message error" role="alert">{notification.error}</p>
      )}

      {editable ? (
        <div className="editor-form notification-editor">
          <label>
            Para (e-mail)
            <input
              type="email"
              value={draft.recipient}
              onChange={(e) => setDraft({ ...draft, recipient: e.target.value })}
              maxLength={255}
              placeholder="email@exemplo.com"
              aria-invalid={draft.recipient && !emailOk(draft.recipient) ? "true" : undefined}
            />
            {!draft.recipient && <small className="field-hint field-warn">Sem e-mail em Pessoas: digite aqui (fica salvo na pessoa).</small>}
          </label>
          <label>
            Assunto
            <input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} maxLength={255} />
          </label>
          <label>
            Mensagem
            <textarea rows={14} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} maxLength={5000} />
          </label>
          <div className="form-actions">
            <Button onClick={() => onDiscard(notification)} disabled={busy}>Descartar</Button>
            {dirty && <Button onClick={save} busy={update.isPending} disabled={busy}>Salvar texto</Button>}
            <Button variant="primary" icon={SendIcon} onClick={approve} busy={send.isPending} busyLabel="Enviando..." disabled={busy}>
              {notification.status === "FAILED" ? "Tentar de novo" : "Aprovar e enviar"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="notification-sent">
          <p className="muted">
            {notification.status === "SENT" ? `Enviada para ${notification.recipient} em ${dateTime(notification.sentAt)}` : "Descartada"}
            {notification.reviewedBy ? ` · por ${notification.reviewedBy}` : ""}
          </p>
          <details>
            <summary>Ver mensagem</summary>
            <p><b>{notification.subject}</b></p>
            <pre className="notification-body">{notification.body}</pre>
          </details>
        </div>
      )}
    </article>
  );
}

/** Messages to review vs. the routines that prepare them. */
function PageTabs({ tab, setTab, todo }) {
  return (
    <Tabs
      label="Seção"
      value={tab}
      onChange={setTab}
      options={[
        { value: "mensagens", label: "Mensagens", count: todo },
        { value: "rotinas", label: "Rotinas" }
      ]}
    />
  );
}

export default function NotificacoesPage() {
  const toast = useToast();
  const query = useNotifications();
  const discard = useDiscardNotification();
  const [tab, setTab] = useUrlState("aba", "mensagens");
  const [filter, setFilter] = useUrlState("filtro", "TODO");
  const [confirmDiscard, setConfirmDiscard] = useState(null);
  const list = query.data ?? [];

  const filtered = useMemo(() => list.filter((filters[filter] || filters.TODO).test), [list, filter]);
  const counts = useMemo(() => Object.fromEntries(
    Object.entries(filters).map(([key, f]) => [key, list.filter(f.test).length])
  ), [list]);

  async function doDiscard() {
    try {
      await discard.mutateAsync(confirmDiscard.id);
      toast.success("Mensagem descartada");
      setConfirmDiscard(null);
    } catch (error) {
      toast.error(error.message);
    }
  }

  if (tab === "rotinas") {
    return (
      <>
        <PageTabs tab={tab} setTab={setTab} todo={counts.TODO} />
        <RoutinesPanel />
      </>
    );
  }

  return (
    <>
      <PageTabs tab={tab} setTab={setTab} todo={counts.TODO} />
      <Tabs
        label="Filtro"
        value={filter}
        onChange={setFilter}
        options={Object.entries(filters).map(([key, f]) => ({ value: key, label: f.label, count: counts[key] }))}
      />

      <section className="notification-list">
        {query.isPending && <SkeletonRows rows={3} />}
        <ErrorRetry query={query} />
        {query.isSuccess && !filtered.length && (
          filter === "TODO"
            ? <EmptyState title="Nada para revisar" hint="As mensagens preparadas pelas rotinas e pelos pedidos de clientes aparecem aqui." />
            : <EmptyState title="Nenhuma mensagem aqui" />
        )}
        {filtered.map((n) => (
          <NotificationCard key={`${n.id}-${n.status}`} notification={n} toast={toast} onDiscard={setConfirmDiscard} />
        ))}
      </section>

      <ConfirmDialog
        open={Boolean(confirmDiscard)}
        title="Descartar esta mensagem?"
        message={confirmDiscard
          ? `A mensagem para ${confirmDiscard.recipientName || "o destinatário"} não será enviada.${confirmDiscard.kind === "INVOICE_REQUEST" ? " A nota continua em Notas fiscais." : ""}`
          : ""}
        confirmLabel="Descartar"
        busy={discard.isPending}
        onConfirm={doDiscard}
        onCancel={() => setConfirmDiscard(null)}
      />
    </>
  );
}
