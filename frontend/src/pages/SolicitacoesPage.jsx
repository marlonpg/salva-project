import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DeleteIcon, DocumentIcon, EditIcon, MoreIcon } from "../components/icons";
import SortTh from "../components/SortTh";
import {
  useImportSheet, useMedications, usePeople, useSaveTransportRequest, useTransportRequests,
  useUndoableDeleteTransportRequest
} from "../hooks/queries";
import { useClearFilters, useUrlSort, useUrlState } from "../hooks/useUrlState";
import { documentWarning, formatDocument } from "../lib/documents";
import { dateSortKey, formatDate, money, sortList } from "../lib/format";
import { openBalance, paidTotal, requestResult } from "../lib/finance";
import { paymentMethodLabels, paymentMethodOptions, roleLabels, roleOptions } from "../lib/labels";
import { expiryInfo, formatQty, medicationOptionLabel } from "../lib/medications";
import { findPersonByName } from "../lib/people";
import { usePermissions } from "../lib/permissions";
import { kindFilter, kindFilterLabels, kindOptions, useStatusCatalog } from "../lib/statuses";
import {
  AnimatedNumber, EmptyState, Modal, MoneyInput, SkeletonRows, Spinner, StatusTag, useDiscardGuard, useRowFlash, useToast
} from "../ui";

/** Tax is 6% of the value in the spreadsheet history; the form pre-fills it. */
const TAX_RATE = 0.06;
const autoTax = (amount) => (amount === "" ? "" : (Number(amount) * TAX_RATE).toFixed(2));

const emptyMember = () => ({ id: null, personName: "", role: "DRIVER", amount: "" });
const emptyMedication = () => ({ medicationId: "", quantity: "" });

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const emptyPayment = (amount = "") => ({ paidOn: todayIso(), amount, method: "PIX", note: "" });

const emptyForm = {
  id: "",
  status: "",
  description: "",
  requester: "",
  requesterIdNumber: "",
  requesterEmail: "",
  serviceDate: "",
  amount: "",
  tax: "",
  extraCost: "",
  team: [emptyMember()],
  medications: [],
  payments: []
};

function normalizeForm(row) {
  return {
    id: row?.id ?? "",
    status: row?.status ?? "",
    description: row?.description ?? "",
    requester: row?.requester ?? "",
    requesterIdNumber: row?.requesterIdNumber ?? "",
    requesterEmail: row?.requesterEmail ?? "",
    serviceDate: row?.serviceDate ?? "",
    amount: row?.amount ?? "",
    tax: row?.tax ?? "",
    extraCost: row?.extraCost ?? "",
    team: row?.team?.length
      ? row.team.map((member) => ({
          id: member.id ?? null,
          personName: member.personName ?? "",
          role: member.role ?? "DRIVER",
          amount: member.amount ?? ""
        }))
      : [emptyMember()],
    medications: (row?.medications || []).map((m) => ({ medicationId: String(m.medicationId), quantity: String(m.quantity) })),
    payments: (row?.payments || []).map((p) => ({
      paidOn: p.paidOn ?? "", amount: p.amount ?? "", method: p.method ?? "PIX", note: p.note ?? ""
    }))
  };
}

function toPayload(form) {
  return {
    status: form.status,
    description: form.description.trim(),
    requester: form.requester.trim(),
    requesterIdNumber: form.requesterIdNumber.trim(),
    requesterEmail: form.requesterEmail.trim(),
    serviceDate: form.serviceDate,
    amount: Number(form.amount),
    tax: Number(form.tax),
    extraCost: Number(form.extraCost || 0),
    team: form.team
      .filter((member) => member.personName.trim())
      .map((member) => ({
        id: member.id,
        personName: member.personName.trim(),
        role: member.role,
        amount: Number(member.amount)
      })),
    medications: form.medications
      .filter((m) => m.medicationId)
      .map((m) => ({ medicationId: Number(m.medicationId), quantity: Number(m.quantity) })),
    payments: form.payments
      .filter((p) => p.amount !== "" && Number(p.amount) > 0)
      .map((p) => ({ paidOn: p.paidOn, amount: Number(p.amount), method: p.method, note: p.note.trim() }))
  };
}

const sortTypes = { serviceDate: "date", amount: "number", tax: "number", result: "number" };
const defaultSort = { key: "serviceDate", type: "date", dir: "desc" };

export default function SolicitacoesPage() {
  const toast = useToast();
  const { can } = usePermissions();
  const canEdit = can("REQUESTS_EDIT");
  const canTerms = can("AGREEMENTS_GENERATE");
  const canImport = can("IMPORT_SHEET");

  const requestsQuery = useTransportRequests();
  const statuses = useStatusCatalog();
  const medicationsQuery = useMedications();
  const stock = medicationsQuery.data ?? [];
  const peopleQuery = usePeople();
  const people = peopleQuery.data ?? [];
  const { matches: statusMatches } = statuses;
  const rows = useMemo(
    () => (requestsQuery.data ?? []).map((row) => ({ ...row, result: requestResult(row) })),
    [requestsQuery.data]
  );
  const saveMutation = useSaveTransportRequest();
  const removeRequest = useUndoableDeleteTransportRequest();
  const importMutation = useImportSheet();
  const discard = useDiscardGuard();
  const [flashId, flashRow] = useRowFlash();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useUrlState("q");
  const [statusFilter, setStatusFilter] = useUrlState("status", "ALL");
  const [startDate, setStartDate] = useUrlState("from");
  const [endDate, setEndDate] = useUrlState("to");
  const [memberFilter, setMemberFilter] = useUrlState("member", "ALL");
  const [sort, setSort] = useUrlSort(defaultSort, sortTypes);
  const clearFilters = useClearFilters();
  const hasFilters = Boolean(search || startDate || endDate) || statusFilter !== "ALL" || memberFilter !== "ALL";

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [initialForm, setInitialForm] = useState(emptyForm);
  const [importResult, setImportResult] = useState(null);
  const fileInputRef = useRef(null);

  // Stable sequence number per record: oldest service date = 1 ... newest = N.
  // Computed over ALL rows, so it doesn't change with sorting or filters.
  const rowNumbers = useMemo(() => {
    const chronological = [...rows].sort((a, b) =>
      dateSortKey(a.serviceDate).localeCompare(dateSortKey(b.serviceDate))
      || Number(a.id || 0) - Number(b.id || 0));
    return new Map(chronological.map((row, index) => [row.id, index + 1]));
  }, [rows]);

  const memberOptions = useMemo(() => {
    const names = rows.flatMap((row) => (row.team || []).map((member) => member.personName?.trim() || ""));
    return [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const member = memberFilter.trim().toLowerCase();
    return sortList(rows, sort).filter((row) => {
      const date = row.serviceDate || "";
      const matchesStart = !startDate || (date && date >= startDate);
      const matchesEnd = !endDate || (date && date <= endDate);
      const matchesMember = memberFilter === "ALL"
        || (row.team || []).some((m) => (m.personName || "").trim().toLowerCase() === member);
      const matchesText = !term
        || (row.description || "").toLowerCase().includes(term)
        || (row.requester || "").toLowerCase().includes(term)
        || (row.requesterIdNumber || "").toLowerCase().includes(term)
        || (row.requesterEmail || "").toLowerCase().includes(term)
        || (row.medications || []).some((m) => (m.medicationName || "").toLowerCase().includes(term));
      const matchesStatus = statusMatches(row.status, statusFilter);
      return matchesText && matchesStatus && matchesStart && matchesEnd && matchesMember;
    });
  }, [rows, search, statusFilter, startDate, endDate, memberFilter, sort, statusMatches]);

  const memberPaidTotal = useMemo(() => {
    if (memberFilter === "ALL") return 0;
    const member = memberFilter.trim().toLowerCase();
    return filteredRows.reduce((sum, row) => sum + (row.team || [])
      .filter((m) => (m.personName || "").trim().toLowerCase() === member)
      .reduce((memberSum, m) => memberSum + Number(m.amount || 0), 0), 0);
  }, [filteredRows, memberFilter]);

  const totals = useMemo(() => ({
    count: filteredRows.length,
    amount: filteredRows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    tax: filteredRows.reduce((sum, row) => sum + Number(row.tax || 0), 0),
    result: filteredRows.reduce((sum, row) => sum + row.result, 0)
  }), [filteredRows]);

  /* ---------- form ---------- */

  const formResult = requestResult(form);

  function openForm(next) {
    setForm(next);
    setInitialForm(next);
    setModalOpen(true);
  }

  // The first active status (in the order set on the Status page) is the default for new requests.
  function openNewModal() {
    openForm({ ...emptyForm, status: statuses.active[0]?.code ?? "" });
  }

  function openEditModal(row) {
    openForm(normalizeForm(row));
  }

  // Deep links from the Ctrl+K palette: ?novo=1 opens a blank form, ?editar=<id> opens that request.
  const novoParam = searchParams.get("novo");
  const editarParam = searchParams.get("editar");
  useEffect(() => {
    if (!novoParam && !editarParam) return;
    if (novoParam && !statuses.query.isSuccess) return;
    if (editarParam && !requestsQuery.isSuccess) return;
    if (novoParam && canEdit) openNewModal();
    const row = editarParam && rows.find((r) => String(r.id) === editarParam);
    if (row) openEditModal(row);
    setSearchParams((params) => { params.delete("novo"); params.delete("editar"); return params; }, { replace: true });
  }, [novoParam, editarParam, statuses.query.isSuccess, requestsQuery.isSuccess]);

  // Active statuses, plus the request's current one if it was deactivated since.
  const formStatusOptions = statuses.list.filter((s) => s.active || s.code === form.status);

  const isDirty = JSON.stringify(form) !== JSON.stringify(initialForm);

  function closeModal() {
    if (saveMutation.isPending) return;
    discard.guard(canEdit && isDirty, () => setModalOpen(false));
  }

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  // Tax follows the value (6%) until someone types a different tax.
  const updateAmount = (amount) => setForm((current) => {
    const taxWasAuto = current.tax === "" || Number(current.tax).toFixed(2) === autoTax(current.amount || 0);
    return { ...current, amount, tax: taxWasAuto ? autoTax(amount) : current.tax };
  });

  // The people directory feeds autocomplete and fills the requester's document/email.
  const activePeople = useMemo(() => people.filter((p) => p.active), [people]);

  function updateRequester(value) {
    const known = findPersonByName(people, value);
    setForm((current) => ({
      ...current,
      requester: value,
      requesterIdNumber: current.requesterIdNumber || known?.document || "",
      requesterEmail: current.requesterEmail || known?.email || ""
    }));
  }

  const isNewPerson = (name) => peopleQuery.isSuccess && name.trim().length > 1 && !findPersonByName(people, name);

  const docWarning = documentWarning(form.requesterIdNumber);

  /* ---------- payments received ---------- */

  const formPaid = paidTotal(form);
  const formOpen = openBalance(form);
  const updatePayment = (index, field, value) => setForm((current) => ({
    ...current,
    payments: current.payments.map((p, i) => (i === index ? { ...p, [field]: value } : p))
  }));
  // a new payment line starts with today's date and whatever is still open
  const addPayment = () => setForm((current) => ({
    ...current,
    payments: [...current.payments, emptyPayment(openBalance(current) > 0 ? openBalance(current).toFixed(2) : "")]
  }));
  const removePayment = (index) => setForm((current) => ({
    ...current,
    payments: current.payments.filter((_, i) => i !== index)
  }));
  const overpaid = Number(form.amount || 0) > 0 && formPaid > Number(form.amount) + 0.004;
  // fully paid but the status still says payment is pending: offer the first "done" status
  const doneStatus = statuses.active.find((s) => s.kind === "DONE");
  const suggestDone = Number(form.amount || 0) > 0 && formOpen < 0.005 && form.payments.length > 0
    && statuses.kind(form.status) === "PAYMENT_PENDING" && doneStatus;

  /* ---------- medications used ---------- */

  const usesMedication = form.medications.length > 0;
  const setUsesMedication = (yes) => setForm((current) => ({
    ...current,
    medications: yes ? (current.medications.length ? current.medications : [emptyMedication()]) : []
  }));
  const updateMedication = (index, field, value) => setForm((current) => ({
    ...current,
    medications: current.medications.map((m, i) => (i === index ? { ...m, [field]: value } : m))
  }));
  const addMedication = () => setForm((current) => ({ ...current, medications: [...current.medications, emptyMedication()] }));
  const removeMedication = (index) => setForm((current) => ({
    ...current,
    medications: current.medications.filter((_, i) => i !== index)
  }));

  // Stock this request may use: what's available plus what this request already had (when editing).
  const stockForForm = useMemo(() => {
    const ownUsage = new Map();
    (initialForm.medications || []).forEach((m) => {
      ownUsage.set(m.medicationId, (ownUsage.get(m.medicationId) || 0) + Number(m.quantity || 0));
    });
    return new Map(stock.map((med) => [String(med.id), {
      med,
      available: Number(med.availableQuantity) + (ownUsage.get(String(med.id)) || 0)
    }]));
  }, [stock, initialForm]);

  /** Warning for one medication line: over stock (summing all lines of the same medication) or expired. */
  function medicationWarning(line) {
    const entry = stockForForm.get(line.medicationId);
    if (!entry) return null;
    const total = form.medications
      .filter((m) => m.medicationId === line.medicationId)
      .reduce((sum, m) => sum + Number(m.quantity || 0), 0);
    if (total > entry.available) return `Só há ${formatQty(entry.available, entry.med.unit)} disponíveis.`;
    if (expiryInfo(entry.med.expiryDate).state === "expired") return "Atenção: este lote está vencido.";
    return null;
  }

  // Picker: medications with stock (or already on this request); expired ones last.
  const medicationChoices = [...stockForForm.values()]
    .filter(({ med, available }) => available > 0 || form.medications.some((m) => m.medicationId === String(med.id)))
    .sort((a, b) => Number(expiryInfo(a.med.expiryDate).state === "expired") - Number(expiryInfo(b.med.expiryDate).state === "expired")
      || a.med.name.localeCompare(b.med.name, "pt-BR"));

  const updateTeamMember = (index, field, value) => setForm((current) => ({
    ...current,
    team: current.team.map((member, i) => (i === index ? { ...member, [field]: value } : member))
  }));

  const addTeamMember = () => setForm((current) => ({ ...current, team: [...current.team, emptyMember()] }));

  const removeTeamMember = (index) => setForm((current) => ({
    ...current,
    team: current.team.length === 1 ? [emptyMember()] : current.team.filter((_, i) => i !== index)
  }));

  async function saveRow(event) {
    event.preventDefault();
    const isEdit = Boolean(form.id);
    try {
      const saved = await saveMutation.mutateAsync({ id: form.id || null, payload: toPayload(form) });
      setModalOpen(false);
      if (saved?.id) flashRow(saved.id);
      toast.success(isEdit ? "Solicitação atualizada" : "Solicitação criada");
    } catch (error) {
      toast.error(`Falha ao salvar: ${error.message}`);
    }
  }

  function deleteRow(row) {
    removeRequest(row, {
      toast,
      message: `Solicitação nº ${rowNumbers.get(row.id)} excluída`,
      errorMessage: "Falha ao excluir solicitação. Ela foi restaurada."
    });
  }

  async function handleImportSheet(file) {
    if (!file) return;
    setImportResult(null);
    try {
      const result = await importMutation.mutateAsync(file);
      setImportResult(result);
      if (result.errors?.length) {
        toast.error(`Importação concluída com ${result.errors.length} erro(s)`);
      } else {
        toast.success(`Importação concluída: ${result.imported} criadas`);
      }
    } catch (error) {
      setImportResult({ imported: 0, skipped: 0, errors: [error.message] });
      toast.error(error.message);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  /* ---------- render ---------- */

  return (
    <>
      <section className="toolbar">
        <input
          type="search"
          aria-label="Buscar"
          placeholder="Buscar por descrição ou requerente"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select aria-label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="ALL">Todos os status</option>
          <optgroup label="Por tipo">
            {kindOptions.map((kind) => (
              <option key={kind} value={kindFilter(kind)}>{kindFilterLabels[kind]}</option>
            ))}
          </optgroup>
          <optgroup label="Status">
            {statuses.list.map((status) => (
              <option key={status.code} value={status.code}>
                {status.label}{status.active ? "" : " (desativado)"}
              </option>
            ))}
          </optgroup>
        </select>
        {canEdit && <button className="btn btn-primary" type="button" onClick={openNewModal}>+ Nova</button>}
        {canImport && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              style={{ display: "none" }}
              onChange={(e) => e.target.files?.[0] && handleImportSheet(e.target.files[0])}
            />
            <button className="btn" type="button" onClick={() => fileInputRef.current?.click()} disabled={importMutation.isPending}>
              {importMutation.isPending && <Spinner />}{importMutation.isPending ? "Importando..." : "Importar CSV"}
            </button>
          </>
        )}
      </section>

      {importResult && (
        <div className={`state-message ${importResult.errors?.length ? "error" : "success"}`} style={{ marginBottom: 12 }}>
          <strong>Importação:</strong> {importResult.imported} criadas, {importResult.skipped} puladas
          {importResult.errors?.length > 0 && (
            <details style={{ marginTop: "0.5rem", cursor: "pointer" }}>
              <summary>{importResult.errors.length} erro(s)</summary>
              <ul style={{ marginTop: "0.5rem", paddingLeft: "1.5rem" }}>
                {importResult.errors.slice(0, 5).map((err, i) => (
                  <li key={i} style={{ fontSize: "0.9rem" }}>{err}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <section className="period-filters">
        <label>
          Data inicial
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label>
          Data final
          <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </label>
        <label>
          Membro
          <select value={memberFilter} onChange={(event) => setMemberFilter(event.target.value)}>
            <option value="ALL">Todos os membros</option>
            {memberOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </section>

      {hasFilters && (
        <div className="filter-bar">
          <span>{filteredRows.length} de {rows.length} solicitações</span>
          <button type="button" className="btn btn-sm" onClick={clearFilters}>Limpar filtros</button>
        </div>
      )}

      <section className="stats">
        <div className="stat"><span>Itens</span><b><AnimatedNumber value={totals.count} /></b></div>
        <div className="stat"><span>Valor total</span><b><AnimatedNumber value={totals.amount} format={money} /></b></div>
        <div className="stat"><span>Imposto total</span><b><AnimatedNumber value={totals.tax} format={money} /></b></div>
        <div className="stat stat-accent"><span>Resultado</span><b><AnimatedNumber value={totals.result} format={money} /></b></div>
        <div className="stat">
          <span>{memberFilter === "ALL" ? "Pago ao membro" : `Pago a ${memberFilter}`}</span>
          <b>{memberFilter === "ALL" ? "-" : <AnimatedNumber value={memberPaidTotal} format={money} />}</b>
        </div>
      </section>

      <section className="table-section">
        {requestsQuery.isPending && <SkeletonRows />}
        {requestsQuery.isError && (
          <div className="state-message error error-retry">
            <span>{requestsQuery.error.message}</span>
            <button type="button" className="btn btn-sm" onClick={() => requestsQuery.refetch()}>Tentar novamente</button>
          </div>
        )}
        {requestsQuery.isSuccess && !filteredRows.length && (
          hasFilters
            ? <EmptyState title="Nenhum resultado para esses filtros" hint="Tente outros filtros ou limpe a busca." />
            : <EmptyState title="Nenhuma solicitação ainda" hint="Crie a primeira com o botão “+ Nova”." />
        )}
        {requestsQuery.isSuccess && filteredRows.length > 0 && (
          <table className="records-table">
            <thead>
              <tr>
                <th title="Ordem cronológica: 1 = mais antiga">Nº</th>
                <SortTh label="Data" field="serviceDate" type="date" sort={sort} setSort={setSort} />
                <th>Status</th>
                <th>Descrição</th>
                <th>Requerente</th>
                <SortTh label="Valor" field="amount" type="number" sort={sort} setSort={setSort} />
                <SortTh label="Imposto" field="tax" type="number" sort={sort} setSort={setSort} />
                <SortTh label="Resultado" field="result" type="number" sort={sort} setSort={setSort} />
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, i) => (
                <tr key={row.id} data-row-id={row.id} className={flashId === row.id ? "row-flash" : undefined} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Nº" className="row-num">{rowNumbers.get(row.id)}</td>
                  <td data-label="Data">{formatDate(row.serviceDate)}</td>
                  <td data-label="Status"><StatusTag status={row.status} label={statuses.label(row.status)} tone={statuses.tone(row.status)} /></td>
                  <td data-label="Descrição" className="description-cell">
                    {row.description}
                    {row.medications?.length > 0 && (
                      <span className="med-chips" title="Medicação utilizada">
                        {row.medications.map((m) => (
                          <span key={m.id} className="med-chip">💊 {m.medicationName} · {formatQty(m.quantity, m.unit)}</span>
                        ))}
                      </span>
                    )}
                  </td>
                  <td data-label="Requerente" className="requester-cell">
                    <div>
                      <strong>{row.requester}</strong>
                      <span>{row.requesterIdNumber || "-"}</span>
                      <span>{row.requesterEmail || "-"}</span>
                    </div>
                  </td>
                  <td data-label="Valor" className="num amount-cell">
                    {money(row.amount)}
                    {row.payments?.length > 0 && (openBalance(row) > 0.004
                      ? <small className="pay-chip pay-partial" title="Pagamentos registrados">recebido {money(paidTotal(row))} · falta {money(openBalance(row))}</small>
                      : <small className="pay-chip pay-full" title="Pagamentos registrados">✓ recebido</small>)}
                  </td>
                  <td data-label="Imposto" className="num">{money(row.tax)}</td>
                  <td data-label="Resultado" className={`num result-cell${row.result < 0 ? " negative" : ""}`} title="Valor − imposto − equipe − custos extras">
                    {money(row.result)}
                  </td>
                  <td className="actions-cell">
                    <details className="row-menu">
                      <summary className="btn icon-btn menu-trigger" aria-label={`Mais ações para solicitação ${rowNumbers.get(row.id)}`} title="Mais ações">
                        <MoreIcon />
                      </summary>
                      <div className="row-menu-panel">
                        <button className="row-menu-item" type="button" onClick={() => openEditModal(row)}>
                          <EditIcon />
                          <span>{canEdit ? "Editar" : "Ver detalhes"}</span>
                        </button>
                        {canTerms && (
                          <Link className="row-menu-item" to={`/termos?solicitacao=${row.id}`}>
                            <DocumentIcon />
                            <span>Gerar termo</span>
                          </Link>
                        )}
                        {canEdit && (
                          <button className="row-menu-item danger-text" type="button" onClick={() => deleteRow(row)}>
                            <DeleteIcon />
                            <span>Excluir</span>
                          </button>
                        )}
                      </div>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={modalOpen} onClose={closeModal}>
        <form className="editor-form" onSubmit={saveRow}>
          <h2>{!canEdit ? "Solicitação" : form.id ? "Editar Solicitação" : "Nova Solicitação"}</h2>
          {/* view-only users get the same form with every field disabled */}
          <fieldset className="form-fieldset" disabled={!canEdit}>

          <label>
            Status
            <select value={form.status} onChange={(event) => updateForm("status", event.target.value)} required>
              {!form.status && <option value="" disabled>Escolha um status</option>}
              {formStatusOptions.map((status) => (
                <option key={status.code} value={status.code}>
                  {status.label}{status.active ? "" : " (desativado)"}
                </option>
              ))}
            </select>
          </label>

          <label>
            Descrição
            <input value={form.description} onChange={(event) => updateForm("description", event.target.value)} maxLength={500} required />
          </label>

          <label>
            Requerente
            <input
              value={form.requester}
              list="known-people"
              autoComplete="off"
              onChange={(event) => updateRequester(event.target.value)}
              required
            />
            {isNewPerson(form.requester) && (
              <small className="field-hint">Nome novo: será cadastrado em Pessoas ao salvar.</small>
            )}
          </label>

          <div className="grid-2">
            <label>
              CPF/RG/CNPJ
              <input
                value={form.requesterIdNumber}
                onChange={(event) => updateForm("requesterIdNumber", event.target.value)}
                onBlur={(event) => updateForm("requesterIdNumber", formatDocument(event.target.value))}
                maxLength={64}
                inputMode="text"
                aria-invalid={docWarning ? "true" : undefined}
                required
              />
              {docWarning && <small className="field-hint field-warn" role="alert">{docWarning}</small>}
            </label>
            <label>
              Email
              <input
                type="email"
                value={form.requesterEmail}
                onChange={(event) => updateForm("requesterEmail", event.target.value)}
                required
              />
            </label>
          </div>

          <div className="grid-2">
            <label>
              Data do serviço
              <input type="date" value={form.serviceDate} onChange={(event) => updateForm("serviceDate", event.target.value)} required />
            </label>
            <label>
              Valor
              <MoneyInput value={form.amount} onChange={updateAmount} required />
            </label>
          </div>

          <div className="grid-2">
            <label>
              Imposto
              <MoneyInput value={form.tax} onChange={(value) => updateForm("tax", value)} required />
              {form.amount !== "" && Number(form.tax).toFixed(2) === autoTax(form.amount) && (
                <small className="field-hint">6% do valor, preenchido automaticamente</small>
              )}
            </label>
            <label>
              Custos extras
              <MoneyInput value={form.extraCost} onChange={(value) => updateForm("extraCost", value)} />
            </label>
          </div>

          <div className="team-block">
            <div className="team-header">
              <h3>Equipe</h3>
              <button className="btn btn-sm" type="button" onClick={addTeamMember}>+ Adicionar membro</button>
            </div>
            <div className="team-rows">
              {form.team.map((member, index) => (
                <div className="team-row" key={`${member.id || "new"}-${index}`}>
                  <input
                    aria-label="Nome da pessoa"
                    placeholder="Nome da pessoa"
                    list="known-people"
                    autoComplete="off"
                    value={member.personName}
                    onChange={(event) => updateTeamMember(index, "personName", event.target.value)}
                    required
                  />
                  <select aria-label="Função" value={member.role} onChange={(event) => updateTeamMember(index, "role", event.target.value)}>
                    {roleOptions.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
                  </select>
                  <MoneyInput
                    aria-label="Valor do membro"
                    value={member.amount}
                    onChange={(value) => updateTeamMember(index, "amount", value)}
                    required
                  />
                  <button className="btn danger" type="button" onClick={() => removeTeamMember(index)}>Remover</button>
                </div>
              ))}
            </div>
          </div>

          <div className="team-block med-block">
            <div className="team-header">
              <h3>Medicação utilizada?</h3>
              <div className="segmented" role="radiogroup" aria-label="Medicação utilizada?">
                <button type="button" role="radio" aria-checked={!usesMedication} className={!usesMedication ? "active" : ""} onClick={() => setUsesMedication(false)}>Não</button>
                <button type="button" role="radio" aria-checked={usesMedication} className={usesMedication ? "active" : ""} onClick={() => setUsesMedication(true)}>Sim</button>
              </div>
            </div>
            {usesMedication && (
              <>
                {!stock.length && medicationsQuery.isSuccess && (
                  <p className="field-hint field-warn">Nenhum medicamento no estoque. Cadastre-os na aba Estoque.</p>
                )}
                <div className="team-rows">
                  {form.medications.map((line, index) => {
                    const entry = stockForForm.get(line.medicationId);
                    const warning = medicationWarning(line);
                    return (
                      <div className="med-row" key={index}>
                        <select
                          aria-label="Medicamento"
                          value={line.medicationId}
                          onChange={(e) => updateMedication(index, "medicationId", e.target.value)}
                          required
                        >
                          <option value="" disabled>Escolha o medicamento</option>
                          {medicationChoices.map(({ med, available }) => (
                            <option key={med.id} value={String(med.id)}>
                              {medicationOptionLabel(med, available)}{expiryInfo(med.expiryDate).state === "expired" ? " · VENCIDO" : ""}
                            </option>
                          ))}
                        </select>
                        <div className="qty-input">
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            step="0.01"
                            aria-label="Quantidade usada"
                            placeholder="Qtd."
                            value={line.quantity}
                            onChange={(e) => updateMedication(index, "quantity", e.target.value)}
                            required
                          />
                          <span>{entry?.med.unit || ""}</span>
                        </div>
                        <button className="btn danger" type="button" onClick={() => removeMedication(index)}>Remover</button>
                        {warning && <small className="field-hint field-warn med-warning" role="alert">{warning}</small>}
                      </div>
                    );
                  })}
                </div>
                <button className="btn btn-sm" type="button" onClick={addMedication}>+ Adicionar medicamento</button>
              </>
            )}
          </div>

          <div className="team-block pay-block">
            <div className="team-header">
              <h3>Pagamentos recebidos</h3>
              <button className="btn btn-sm" type="button" onClick={addPayment}>+ Registrar pagamento</button>
            </div>
            {Number(form.amount || 0) > 0 && (
              <div className="pay-summary" aria-live="polite">
                <span className="pay-track" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, (formPaid / Number(form.amount)) * 100)}%` }} />
                </span>
                <span>
                  Recebido <b>{money(formPaid)}</b> de {money(form.amount)}
                  {formOpen > 0.004 ? <> · falta <b>{money(formOpen)}</b></> : form.payments.length > 0 && " · quitado ✓"}
                </span>
              </div>
            )}
            {form.payments.length > 0 && (
              <div className="team-rows">
                {form.payments.map((payment, index) => (
                  <div className="pay-row" key={index}>
                    <input
                      type="date"
                      aria-label="Data do pagamento"
                      value={payment.paidOn}
                      onChange={(e) => updatePayment(index, "paidOn", e.target.value)}
                      required
                    />
                    <MoneyInput aria-label="Valor recebido" value={payment.amount} onChange={(value) => updatePayment(index, "amount", value)} required />
                    <select aria-label="Forma de pagamento" value={payment.method} onChange={(e) => updatePayment(index, "method", e.target.value)}>
                      {paymentMethodOptions.map((m) => <option key={m} value={m}>{paymentMethodLabels[m]}</option>)}
                    </select>
                    <input
                      aria-label="Observação do pagamento"
                      placeholder="Obs. (opcional)"
                      value={payment.note}
                      onChange={(e) => updatePayment(index, "note", e.target.value)}
                      maxLength={500}
                    />
                    <button className="btn danger" type="button" onClick={() => removePayment(index)}>Remover</button>
                  </div>
                ))}
              </div>
            )}
            {overpaid && (
              <small className="field-hint field-warn" role="alert">Os pagamentos passam do valor do serviço ({money(form.amount)}).</small>
            )}
            {suggestDone && (
              <div className="pay-suggest">
                <span>Valor recebido por completo, mas o status ainda é “{statuses.label(form.status)}”.</span>
                <button type="button" className="btn btn-sm" onClick={() => updateForm("status", doneStatus.code)}>
                  Mudar para “{doneStatus.label}”
                </button>
              </div>
            )}
          </div>

          </fieldset>

          <div className="form-actions">
            <span className={`form-result${formResult < 0 ? " negative" : ""}`} aria-live="polite">
              Resultado <b>{money(formResult)}</b>
            </span>
            <button className="btn" type="button" onClick={closeModal} disabled={saveMutation.isPending}>{canEdit ? "Cancelar" : "Fechar"}</button>
            {canEdit && (
              <button className="btn btn-primary" type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending && <Spinner />}{saveMutation.isPending ? "Salvando..." : "Salvar"}
              </button>
            )}
          </div>
        </form>
      </Modal>

      {discard.dialog}

      <datalist id="known-people">
        {activePeople.map((p) => <option key={p.id} value={p.name} />)}
      </datalist>
    </>
  );
}
