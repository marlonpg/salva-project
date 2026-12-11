import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckIcon, DeleteIcon, EditIcon } from "../components/icons";
import {
  downloadInvoiceFile, useClientPendingInvoices, useDeleteInvoiceFile, useInvoices,
  useIssueClientInvoice, useUndoableDeleteInvoice, usePrepareInvoices, useUpdateInvoice, useUploadInvoiceFile
} from "../hooks/queries";
import { useUrlState } from "../hooks/useUrlState";
import { formatDate, money, todayIso } from "../lib/format";
import { currentMonthKey, monthLabel as financeMonthLabel, shiftMonth } from "../lib/finance";
import { usePermissions } from "../lib/permissions";
import { useStatusCatalog } from "../lib/statuses";
import {
  Button, EmptyState, ErrorRetry, FileAttachments, FormActions, Modal, MoneyInput, RowMenu, RowMenuItem, SkeletonRows, Stat, StatusTag, Tabs, useDiscardGuard, useToast
} from "../ui";

const teamStatus = {
  PENDING: { label: "Aguardando aprovação", tone: "warn", hint: "A mensagem está em Notificações esperando aprovação." },
  REQUESTED: { label: "Aguardando nota", tone: "info", hint: "Mensagem enviada; falta a pessoa mandar a nota." },
  RECEIVED: { label: "Recebida", tone: "ok", hint: "Nota recebida." },
  ISSUED: { label: "Emitida", tone: "ok", hint: "Nota emitida para o cliente." }
};

const teamFilters = {
  OPEN: { label: "Em aberto", test: (i) => i.status !== "RECEIVED" },
  PENDING: { label: "Aguardando aprovação", test: (i) => i.status === "PENDING" },
  REQUESTED: { label: "Aguardando nota", test: (i) => i.status === "REQUESTED" },
  RECEIVED: { label: "Recebidas", test: (i) => i.status === "RECEIVED" },
  ALL: { label: "Todas", test: () => true }
};

const today = todayIso;
const lastClosedMonth = () => shiftMonth(currentMonthKey(), -1);
/** "Dezembro de 2026" for a "YYYY-MM-DD" or "YYYY-MM" date. */
const monthLabel = (date) => (date ? financeMonthLabel(String(date).slice(0, 7)) : "-");

/** Opens/downloads an attached file (the API needs the session token, so not a plain link). */
async function openFile(invoiceId, file, toast) {
  try {
    const blob = await downloadInvoiceFile(invoiceId, file.id);
    const url = URL.createObjectURL(new File([blob], file.fileName, { type: file.contentType }));
    const a = document.createElement("a");
    a.href = url;
    if (file.contentType === "application/pdf") a.target = "_blank";
    else a.download = file.fileName;
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    toast.error(error.message);
  }
}

function FileLinks({ invoice, toast }) {
  if (!invoice.files?.length) return <span className="muted">-</span>;
  return (
    <span className="invoice-files">
      {invoice.files.map((f) => (
        <button key={f.id} type="button" className="link-btn" onClick={() => openFile(invoice.id, f, toast)} title={f.fileName}>
          {f.fileName.split(".").pop().toUpperCase()}
        </button>
      ))}
    </span>
  );
}

const INVOICE_FILE_TYPES = ".pdf,.xml,application/pdf,application/xml,text/xml";
const tooBig = (toast) => (file) => toast.error(`${file.name} passa de 10 MB`);

/** Files of a saved invoice: uploaded / removed right away. */
function FilesEditor({ invoice, toast }) {
  const upload = useUploadInvoiceFile();
  const removeFile = useDeleteInvoiceFile();

  async function add(chosen) {
    for (const file of chosen) {
      try {
        await upload.mutateAsync({ id: invoice.id, file });
        toast.success(`${file.name} anexado`);
      } catch (error) {
        toast.error(error.message);
      }
    }
  }

  async function remove(file) {
    try {
      await removeFile.mutateAsync({ id: invoice.id, fileId: file.key });
      toast.success(`${file.name} removido`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <FileAttachments
      legend="Arquivos da nota (PDF e XML)"
      accept={INVOICE_FILE_TYPES}
      files={(invoice.files ?? []).map((f) => ({ key: f.id, name: f.fileName, size: f.sizeBytes, onOpen: () => openFile(invoice.id, f, toast) }))}
      onAdd={add}
      onRemove={remove}
      onReject={tooBig(toast)}
      busy={upload.isPending || removeFile.isPending}
    />
  );
}

/* ---------------------------------------------------------------- Equipe */

function TeamTab() {
  const toast = useToast();
  const { can } = usePermissions();
  const invoicesQuery = useInvoices("FROM_TEAM");
  const invoices = invoicesQuery.data ?? [];
  const prepare = usePrepareInvoices();
  const update = useUpdateInvoice();
  const removeInvoice = useUndoableDeleteInvoice("FROM_TEAM");
  const discard = useDiscardGuard();

  const [filter, setFilter] = useUrlState("situacao", "OPEN");
  const [month, setMonth] = useUrlState("mes", "");
  const [prepareOpen, setPrepareOpen] = useState(false);
  const [prepareMonth, setPrepareMonth] = useState(lastClosedMonth());
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [initialForm, setInitialForm] = useState(null);

  const months = useMemo(
    () => [...new Set(invoices.map((i) => String(i.periodStart).slice(0, 7)))].sort().reverse(),
    [invoices]
  );
  const filtered = useMemo(() => {
    const test = (teamFilters[filter] || teamFilters.OPEN).test;
    return invoices.filter((i) => test(i) && (!month || String(i.periodStart).startsWith(month)));
  }, [invoices, filter, month]);

  const stats = useMemo(() => {
    const of = (status) => invoices.filter((i) => i.status === status);
    const sum = (list) => list.reduce((total, i) => total + Number(i.amount || 0), 0);
    return {
      pending: of("PENDING").length,
      requested: of("REQUESTED").length,
      requestedTotal: sum(of("REQUESTED")),
      received: of("RECEIVED").length
    };
  }, [invoices]);

  async function runPrepare(event) {
    event.preventDefault();
    try {
      const r = await prepare.mutateAsync(prepareMonth);
      setPrepareOpen(false);
      setMonth(prepareMonth);
      setFilter("ALL");
      const parts = [`${r.created} nova${r.created === 1 ? "" : "s"}`];
      if (r.alreadyPrepared) parts.push(`${r.alreadyPrepared} já existia${r.alreadyPrepared === 1 ? "" : "m"}`);
      if (r.withoutEmail) parts.push(`${r.withoutEmail} sem e-mail`);
      toast.success(`${monthLabel(prepareMonth)}: ${parts.join(", ")}`);
      if (r.unlinkedRows) {
        toast.error(`${r.unlinkedRows} linha(s) de equipe no mês não estão ligadas a ninguém em Pessoas e ficaram de fora.`);
      }
    } catch (error) {
      toast.error(error.message);
    }
  }

  function openEdit(invoice) {
    const next = {
      status: invoice.status,
      number: invoice.number ?? "",
      issuedOn: invoice.issuedOn ?? "",
      amount: invoice.amount == null ? "" : Number(invoice.amount).toFixed(2),
      notes: invoice.notes ?? ""
    };
    setEditing(invoice.id);
    setForm(next);
    setInitialForm(next);
  }

  const current = editing ? invoices.find((i) => i.id === editing) : null;
  const closeEdit = () => {
    if (update.isPending) return;
    discard.guard(JSON.stringify(form) !== JSON.stringify(initialForm), () => setEditing(null));
  };
  const setField = (field, value) => setForm((f) => {
    const next = { ...f, [field]: value };
    // typing the number of a nota means it arrived
    if (field === "number" && value.trim() && f.status !== "RECEIVED" && !f.number.trim()) {
      next.status = "RECEIVED";
      if (!f.issuedOn) next.issuedOn = today();
    }
    return next;
  });

  async function save(event) {
    event.preventDefault();
    try {
      await update.mutateAsync({
        id: editing,
        payload: { ...form, issuedOn: form.issuedOn || null, amount: form.amount === "" ? null : Number(form.amount) }
      });
      setEditing(null);
      toast.success("Nota atualizada");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function markReceived(invoice) {
    try {
      await update.mutateAsync({
        id: invoice.id,
        payload: { status: "RECEIVED", number: invoice.number, issuedOn: invoice.issuedOn || today(), amount: invoice.amount, notes: invoice.notes }
      });
      toast.success(`Nota de ${invoice.personName} marcada como recebida`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  function remove(invoice) {
    removeInvoice(invoice, {
      toast,
      message: `Nota de ${invoice.personName} (${monthLabel(invoice.periodStart)}) excluída`,
      errorMessage: "Falha ao excluir. A nota foi restaurada."
    });
  }

  return (
    <>
      <section className="toolbar">
        <select aria-label="Situação" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {Object.entries(teamFilters).map(([key, f]) => <option key={key} value={key}>{f.label}</option>)}
        </select>
        <select aria-label="Mês" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">Todos os meses</option>
          {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <Button variant="primary" onClick={() => { setPrepareMonth(lastClosedMonth()); setPrepareOpen(true); }}>Preparar mês</Button>
      </section>

      <section className="stats">
        <Stat label="Aguardando aprovação" value={stats.pending} tone="warn">
          {stats.pending > 0 && can("NOTIFICATIONS_MANAGE") && <Link to="/notificacoes" className="stat-link">Revisar mensagens</Link>}
        </Stat>
        <Stat label="Aguardando nota" value={stats.requested} />
        <Stat label="Valor aguardando nota" value={stats.requestedTotal} format={money} />
        <Stat label="Recebidas" value={stats.received} />
      </section>

      <section className="table-section">
        {invoicesQuery.isPending && <SkeletonRows />}
        <ErrorRetry query={invoicesQuery} />
        {invoicesQuery.isSuccess && !filtered.length && (
          invoices.length
            ? <EmptyState title="Nada com esses filtros" hint="Troque a situação ou o mês." />
            : <EmptyState title="Nenhuma nota da equipe ainda" hint="No dia 1º de cada mês o sistema prepara o mês anterior. Use “Preparar mês” para fazer agora." />
        )}
        {invoicesQuery.isSuccess && filtered.length > 0 && (
          <table className="records-table invoice-table">
            <thead>
              <tr>
                <th>Pessoa</th>
                <th>Mês</th>
                <th className="num">Transportes</th>
                <th className="num">Valor</th>
                <th>Situação</th>
                <th>Nota</th>
                <th>Arquivos</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i, n) => {
                const st = teamStatus[i.status] || { label: i.status, tone: "neutral" };
                return (
                  <tr key={i.id} style={{ "--i": Math.min(n, 12) }}>
                    <td data-label="Pessoa"><strong>{i.personName}</strong></td>
                    <td data-label="Mês">{monthLabel(i.periodStart)}</td>
                    <td data-label="Transportes" className="num">{i.transportCount}</td>
                    <td data-label="Valor" className="num">{money(i.amount)}</td>
                    <td data-label="Situação">
                      <span title={st.hint}><StatusTag status={i.status} label={st.label} tone={st.tone} /></span>
                      {i.notificationStatus === "FAILED" && <small className="field-warn">Falha no envio</small>}
                    </td>
                    <td data-label="Nota">
                      {i.number ? <>Nº {i.number}{i.issuedOn && <small className="muted"> · {formatDate(i.issuedOn)}</small>}</> : <span className="muted">-</span>}
                    </td>
                    <td data-label="Arquivos"><FileLinks invoice={i} toast={toast} /></td>
                    <td className="actions-cell">
                      <RowMenu label={i.personName}>
                          <RowMenuItem icon={EditIcon} onClick={() => openEdit(i)}>Registrar nota / arquivos</RowMenuItem>
                          {i.status !== "RECEIVED" && (
                            <RowMenuItem icon={CheckIcon} onClick={() => markReceived(i)}>Marcar como recebida</RowMenuItem>
                          )}
                          <RowMenuItem icon={DeleteIcon} danger onClick={() => remove(i)}>Excluir</RowMenuItem>
                        </RowMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={prepareOpen} onClose={() => !prepare.isPending && setPrepareOpen(false)}>
        <form className="editor-form" onSubmit={runPrepare}>
          <h2>Preparar mês</h2>
          <p className="muted">
            Soma o que cada pessoa da equipe recebeu nos transportes do mês (pela data do serviço) e prepara
            o e-mail pedindo a nota fiscal. Nada é enviado agora: as mensagens ficam em Notificações para aprovação.
            Quem já foi preparado nesse mês não é alterado.
          </p>
          <label>
            Mês
            <input type="month" value={prepareMonth} max={lastClosedMonth()} onChange={(e) => setPrepareMonth(e.target.value)} required />
          </label>
          <FormActions onCancel={() => setPrepareOpen(false)} busy={prepare.isPending} submitLabel="Preparar" busyLabel="Preparando..." disabled={!prepareMonth} />
        </form>
      </Modal>

      <Modal open={Boolean(current && form)} onClose={closeEdit}>
        {current && form && (
          <form className="editor-form" onSubmit={save}>
            <h2>{current.personName} · {monthLabel(current.periodStart)}</h2>
            <p className="muted">{current.transportCount} transporte(s) no período.</p>
            <div className="grid-2">
              <label>
                Situação
                <select value={form.status} onChange={(e) => setField("status", e.target.value)}>
                  {["PENDING", "REQUESTED", "RECEIVED"].map((s) => <option key={s} value={s}>{teamStatus[s].label}</option>)}
                </select>
              </label>
              <label>
                Valor
                <MoneyInput value={form.amount} onChange={(v) => setField("amount", v)} />
              </label>
            </div>
            <div className="grid-2">
              <label>
                Número da nota
                <input value={form.number} onChange={(e) => setField("number", e.target.value)} maxLength={64} />
              </label>
              <label>
                Data de emissão
                <input type="date" value={form.issuedOn} onChange={(e) => setField("issuedOn", e.target.value)} />
              </label>
            </div>
            <label>
              Observações
              <textarea rows={2} value={form.notes} onChange={(e) => setField("notes", e.target.value)} maxLength={1000} />
            </label>
            <FilesEditor invoice={current} toast={toast} />
            <FormActions onCancel={closeEdit} busy={update.isPending} />
          </form>
        )}
      </Modal>

      {discard.dialog}
    </>
  );
}

/* ---------------------------------------------------------------- Clientes */

function ClientTab() {
  const toast = useToast();
  const catalog = useStatusCatalog();
  const pendingQuery = useClientPendingInvoices();
  const issuedQuery = useInvoices("TO_CLIENT");
  const issue = useIssueClientInvoice();
  const upload = useUploadInvoiceFile();
  const update = useUpdateInvoice();
  const removeInvoice = useUndoableDeleteInvoice("TO_CLIENT");
  const pending = pendingQuery.data ?? [];
  const issued = issuedQuery.data ?? [];

  const doneStatus = catalog.active.find((s) => s.kind === "DONE")?.code ?? "";
  const [issuing, setIssuing] = useState(null);
  const [form, setForm] = useState(null);
  const [files, setFiles] = useState([]);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState(null);

  function openIssue(request) {
    setIssuing(request);
    setForm({
      number: "",
      issuedOn: today(),
      amount: request.amount == null ? "" : Number(request.amount).toFixed(2),
      notes: "",
      newStatus: doneStatus
    });
    setFiles([]);
  }

  async function saveIssue(event) {
    event.preventDefault();
    try {
      const created = await issue.mutateAsync({
        requestId: issuing.requestId,
        number: form.number,
        issuedOn: form.issuedOn || null,
        amount: form.amount === "" ? null : Number(form.amount),
        notes: form.notes,
        newStatus: form.newStatus || null
      });
      for (const file of files) {
        try {
          await upload.mutateAsync({ id: created.id, file });
        } catch (error) {
          toast.error(`${file.name}: ${error.message}`);
        }
      }
      setIssuing(null);
      toast.success("Nota registrada");
    } catch (error) {
      toast.error(error.message);
    }
  }

  function openEdit(invoice) {
    setEditing(invoice.id);
    setEditForm({
      number: invoice.number ?? "",
      issuedOn: invoice.issuedOn ?? "",
      amount: invoice.amount == null ? "" : Number(invoice.amount).toFixed(2),
      notes: invoice.notes ?? ""
    });
  }

  async function saveEdit(event) {
    event.preventDefault();
    try {
      await update.mutateAsync({
        id: editing,
        payload: { ...editForm, status: "ISSUED", issuedOn: editForm.issuedOn || null, amount: editForm.amount === "" ? null : Number(editForm.amount) }
      });
      setEditing(null);
      toast.success("Nota atualizada");
    } catch (error) {
      toast.error(error.message);
    }
  }

  function remove(invoice) {
    removeInvoice(invoice, {
      toast,
      message: `Nota ${invoice.number ? `nº ${invoice.number} ` : ""}excluída`,
      errorMessage: "Falha ao excluir. A nota foi restaurada."
    });
  }

  const editingInvoice = editing ? issued.find((i) => i.id === editing) : null;
  const busy = issue.isPending || upload.isPending;

  return (
    <>
      <section className="table-section">
        <h3 className="section-title">A emitir <small className="muted">solicitações com status de NF pendente</small></h3>
        {pendingQuery.isPending && <SkeletonRows rows={3} />}
        {pendingQuery.isError && <div className="state-message error">{pendingQuery.error.message}</div>}
        {pendingQuery.isSuccess && !pending.length && (
          <EmptyState title="Nenhuma nota a emitir" hint="Aparecem aqui as solicitações com um status do tipo “Aguardando nota fiscal”." />
        )}
        {pending.length > 0 && (
          <table className="records-table invoice-table">
            <thead>
              <tr><th>Data</th><th>Solicitação</th><th>Requerente</th><th className="num">Valor</th><th>Status</th><th>Ações</th></tr>
            </thead>
            <tbody>
              {pending.map((r, n) => (
                <tr key={r.requestId} style={{ "--i": Math.min(n, 12) }}>
                  <td data-label="Data">{formatDate(r.serviceDate)}</td>
                  <td data-label="Solicitação">{r.description || <span className="muted">Sem descrição</span>}</td>
                  <td data-label="Requerente">{r.requester || <span className="muted">-</span>}</td>
                  <td data-label="Valor" className="num">{money(r.amount)}</td>
                  <td data-label="Status"><StatusTag status={r.statusCode} label={r.statusLabel} tone={catalog.tone(r.statusCode)} /></td>
                  <td className="actions-cell">
                    <Button size="sm" onClick={() => openIssue(r)}>Registrar nota</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="table-section">
        <h3 className="section-title">Emitidas</h3>
        {issuedQuery.isPending && <SkeletonRows rows={3} />}
        {issuedQuery.isSuccess && !issued.length && <EmptyState title="Nenhuma nota registrada ainda" />}
        {issued.length > 0 && (
          <table className="records-table invoice-table">
            <thead>
              <tr><th>Emissão</th><th>Número</th><th>Cliente</th><th>Solicitação</th><th className="num">Valor</th><th>Arquivos</th><th>Ações</th></tr>
            </thead>
            <tbody>
              {issued.map((i, n) => (
                <tr key={i.id} style={{ "--i": Math.min(n, 12) }}>
                  <td data-label="Emissão">{formatDate(i.issuedOn)}</td>
                  <td data-label="Número">{i.number || <span className="muted">-</span>}</td>
                  <td data-label="Cliente">{i.personName || <span className="muted">-</span>}</td>
                  <td data-label="Solicitação">
                    {i.requestId
                      ? <>{i.requestDescription || "Sem descrição"}{i.requestServiceDate && <small className="muted"> · {formatDate(i.requestServiceDate)}</small>}</>
                      : <span className="muted">Excluída</span>}
                  </td>
                  <td data-label="Valor" className="num">{money(i.amount)}</td>
                  <td data-label="Arquivos"><FileLinks invoice={i} toast={toast} /></td>
                  <td className="actions-cell">
                    <RowMenu>
                        <RowMenuItem icon={EditIcon} onClick={() => openEdit(i)}>Editar / arquivos</RowMenuItem>
                        <RowMenuItem icon={DeleteIcon} danger onClick={() => remove(i)}>Excluir</RowMenuItem>
                      </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={Boolean(issuing && form)} onClose={() => !busy && setIssuing(null)}>
        {issuing && form && (
          <form className="editor-form" onSubmit={saveIssue}>
            <h2>Registrar nota emitida</h2>
            <p className="muted">
              {formatDate(issuing.serviceDate)} · {issuing.description || "Sem descrição"}{issuing.requester ? ` · ${issuing.requester}` : ""}
            </p>
            <div className="grid-2">
              <label>
                Número da nota
                <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} maxLength={64} />
              </label>
              <label>
                Data de emissão
                <input type="date" value={form.issuedOn} onChange={(e) => setForm({ ...form, issuedOn: e.target.value })} />
              </label>
            </div>
            <div className="grid-2">
              <label>
                Valor
                <MoneyInput value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} />
              </label>
              <label>
                Mudar o status da solicitação para
                <select value={form.newStatus} onChange={(e) => setForm({ ...form, newStatus: e.target.value })}>
                  <option value="">Não mudar ({issuing.statusLabel})</option>
                  {catalog.active.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
                </select>
              </label>
            </div>
            <label>
              Observações
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={1000} />
            </label>
            <FileAttachments
              legend="Arquivos da nota (PDF e XML)"
              emptyText="Opcional: anexe agora ou depois, em “Editar / arquivos”."
              accept={INVOICE_FILE_TYPES}
              files={files.map((file, index) => ({ key: `${index}-${file.name}`, name: file.name, size: file.size, file }))}
              onAdd={(chosen) => setFiles((current) => [...current, ...chosen])}
              onRemove={(entry) => setFiles((current) => current.filter((f) => f !== entry.file))}
              onReject={tooBig(toast)}
              busy={busy}
            />
            <FormActions onCancel={() => setIssuing(null)} busy={busy} submitLabel="Registrar" />
          </form>
        )}
      </Modal>

      <Modal open={Boolean(editingInvoice && editForm)} onClose={() => !update.isPending && setEditing(null)}>
        {editingInvoice && editForm && (
          <form className="editor-form" onSubmit={saveEdit}>
            <h2>Nota {editingInvoice.number ? `nº ${editingInvoice.number}` : "emitida"}</h2>
            <div className="grid-2">
              <label>
                Número da nota
                <input value={editForm.number} onChange={(e) => setEditForm({ ...editForm, number: e.target.value })} maxLength={64} />
              </label>
              <label>
                Data de emissão
                <input type="date" value={editForm.issuedOn} onChange={(e) => setEditForm({ ...editForm, issuedOn: e.target.value })} />
              </label>
            </div>
            <label>
              Valor
              <MoneyInput value={editForm.amount} onChange={(v) => setEditForm({ ...editForm, amount: v })} />
            </label>
            <label>
              Observações
              <textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} maxLength={1000} />
            </label>
            <FilesEditor invoice={editingInvoice} toast={toast} />
            <FormActions onCancel={() => setEditing(null)} busy={update.isPending} />
          </form>
        )}
      </Modal>

    </>
  );
}

export default function NotasFiscaisPage() {
  const [tab, setTab] = useUrlState("aba", "equipe");
  return (
    <>
      <Tabs
        label="Tipo de nota"
        value={tab}
        onChange={setTab}
        options={[{ value: "equipe", label: "Equipe (a receber)" }, { value: "clientes", label: "Clientes (a emitir)" }]}
      />
      {tab === "clientes" ? <ClientTab /> : <TeamTab />}
    </>
  );
}
