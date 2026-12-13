import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DeleteIcon, DocumentIcon, EditIcon } from "../components/icons";
import ClientRequestsPanel from "../components/ClientRequestsPanel";
import SortTh from "../components/SortTh";
import {
  useImportSheet, useMedications, usePendingClientRequests, usePeople, useSaveTransportRequest, useTransportRequests,
  useUndoableDeleteTransportRequest
} from "../hooks/queries";
import { useClearFilters, useUrlSort, useUrlState } from "../hooks/useUrlState";
import { documentWarning, formatDocument } from "../lib/documents";
import { dateSortKey, formatDate, money, sortList, todayIso } from "../lib/format";
import { openBalance, paidTotal, requestResult } from "../lib/finance";
import { paymentMethodLabels, paymentMethodOptions, roleLabels, roleOptions } from "../lib/labels";
import { expiryInfo, formatQty, medicationOptionLabel } from "../lib/medications";
import { findPersonByName } from "../lib/people";
import { usePermissions } from "../lib/permissions";
import { kindFilter, kindFilterLabels, kindOptions, useStatusCatalog } from "../lib/statuses";
import {
  AnimatedNumber, Button, EmptyState, ErrorRetry, Modal, MoneyInput, RowMenu, RowMenuItem, SkeletonRows, Stat, StatusTag, useDiscardGuard, useRowFlash, useToast
} from "../ui";

/** Tax is 6% of the value in the spreadsheet history; the form pre-fills it. */
const TAX_RATE = 0.06;
const autoTax = (amount) => (amount === "" ? "" : (Number(amount) * TAX_RATE).toFixed(2));

const emptyMember = () => ({ id: null, personName: "", role: "DRIVER", amount: "" });
const emptyMedication = () => ({ medicationId: "", quantity: "" });

const emptyPayment = (amount = "") => ({ paidOn: todayIso(), amount, method: "PIX", note: "" });

const emptyForm = {
  id: "",
  status: "",
  description: "",
  requester: "",
  requesterIdNumber: "",
  requesterEmail: "",
  serviceDate: "",
  serviceTime: "",
  pickupAddress: "",
  destinationAddress: "",
  patientName: "",
  patientSpecies: "",
  contact: "",
  amount: "",
  tax: "",
  extraCost: "",
  team: [emptyMember()],
  teamPaidOn: "",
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
    serviceTime: row?.serviceTime ? row.serviceTime.slice(0, 5) : "",
    pickupAddress: row?.pickupAddress ?? "",
    destinationAddress: row?.destinationAddress ?? "",
    patientName: row?.patientName ?? "",
    patientSpecies: row?.patientSpecies ?? "",
    contact: row?.contact ?? "",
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
    teamPaidOn: row?.teamPaidOn ?? "",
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
    serviceDate: form.serviceDate || null,
    serviceTime: form.serviceTime || null,
    pickupAddress: form.pickupAddress.trim(),
    destinationAddress: form.destinationAddress.trim(),
    patientName: form.patientName.trim(),
    patientSpecies: form.patientSpecies.trim(),
    contact: form.contact.trim(),
    amount: Number(form.amount || 0),
    tax: Number(form.tax || 0),
    extraCost: Number(form.extraCost || 0),
    team: form.team
      .filter((member) => member.personName.trim())
      .map((member) => ({
        id: member.id,
        personName: member.personName.trim(),
        role: member.role,
        amount: Number(member.amount || 0)
      })),
    teamPaidOn: form.teamPaidOn || null,
    medications: form.medications
      .filter((m) => m.medicationId && Number(m.quantity) > 0)
      .map((m) => ({ medicationId: Number(m.medicationId), quantity: Number(m.quantity) })),
    payments: form.payments
      .filter((p) => p.amount !== "" && Number(p.amount) > 0)
      .map((p) => ({ paidOn: p.paidOn || todayIso(), amount: Number(p.amount), method: p.method, note: p.note.trim() }))
  };
}

const sortTypes = { serviceDate: "date", amount: "number", tax: "number", result: "number" };
const defaultSort = { key: "serviceDate", type: "date", dir: "desc" };

export default function SolicitacoesPage() {
  const toast = useToast();
  const { can, me } = usePermissions();
  const canEdit = can("REQUESTS_EDIT");
  // without these the server sends only the user's own transports, without values
  const seesAll = can("REQUESTS_VIEW_ALL");
  const seesMoney = can("FINANCE_VIEW");
  const editsAll = canEdit && seesAll && seesMoney;
  const myPersonId = me?.personId ?? null;
  const myShare = (row) => (row.team || [])
    .filter((m) => myPersonId != null && m.personId === myPersonId)
    .reduce((sum, m) => sum + Number(m.amount || 0), 0);
  const canTerms = can("AGREEMENTS_GENERATE");
  const canImport = can("IMPORT_SHEET");

  const today = todayIso();
  const requestsQuery = useTransportRequests();
  // clients' requests waiting for approval (only who edits everything answers them)
  const pendingQuery = usePendingClientRequests({ enabled: editsAll });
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
        || ["patientName", "patientSpecies", "pickupAddress", "destinationAddress", "contact"]
          .some((field) => (row[field] || "").toLowerCase().includes(term))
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
    mine: filteredRows.reduce((sum, row) => sum + myShare(row), 0),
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
    if (editarParam && (!requestsQuery.isSuccess || (editsAll && pendingQuery.isPending))) return;
    if (novoParam && canEdit) openNewModal();
    const row = editarParam && [...rows, ...(pendingQuery.data ?? [])].find((r) => String(r.id) === editarParam);
    if (row) openEditModal(row);
    setSearchParams((params) => { params.delete("novo"); params.delete("editar"); return params; }, { replace: true });
  }, [novoParam, editarParam, statuses.query.isSuccess, requestsQuery.isSuccess, pendingQuery.isPending]);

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
      {editsAll && <ClientRequestsPanel onOpen={openEditModal} />}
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
        {canEdit && seesAll && <Button variant="primary" onClick={openNewModal}>+ Nova solicitação</Button>}
        {canImport && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              style={{ display: "none" }}
              onChange={(e) => e.target.files?.[0] && handleImportSheet(e.target.files[0])}
            />
            <Button onClick={() => fileInputRef.current?.click()} busy={importMutation.isPending} busyLabel="Importando...">Importar CSV</Button>
          </>
        )}
      </section>

      {importResult && (
        <div className={`state-message import-result ${importResult.errors?.length ? "error" : "success"}`}>
          <strong>Importação:</strong> {importResult.imported} criadas, {importResult.skipped} puladas
          {importResult.errors?.length > 0 && (
            <details>
              <summary>{importResult.errors.length} erro(s)</summary>
              <ul>
                {importResult.errors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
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
          <Button size="sm" onClick={clearFilters}>Limpar filtros</Button>
        </div>
      )}

      {seesMoney ? (
        <section className="stats">
          <Stat label="Itens" value={totals.count} />
          <Stat label="Valor total" value={totals.amount} format={money} />
          <Stat label="Imposto total" value={totals.tax} format={money} />
          <Stat label="Resultado" value={totals.result} format={money} tone="accent" />
          <div className="stat">
            <span>{memberFilter === "ALL" ? "Pago ao membro" : `Pago a ${memberFilter}`}</span>
            <b>{memberFilter === "ALL" ? "-" : <AnimatedNumber value={memberPaidTotal} format={money} />}</b>
          </div>
        </section>
      ) : (
        <section className="stats">
          <Stat label={seesAll ? "Transportes" : "Meus transportes"} value={totals.count} />
          <Stat label="Meu valor" value={totals.mine} format={money} tone="accent" />
        </section>
      )}

      <section className="table-section">
        {requestsQuery.isPending && <SkeletonRows />}
        <ErrorRetry query={requestsQuery} />
        {requestsQuery.isSuccess && !filteredRows.length && (
          hasFilters
            ? <EmptyState title="Nenhum resultado para esses filtros" hint="Tente outros filtros ou limpe a busca." />
            : seesAll
              ? <EmptyState title="Nenhuma solicitação ainda" hint="Crie a primeira com o botão “+ Nova solicitação”." />
              : <EmptyState title="Nenhum transporte seu ainda" hint="Aparecem aqui os transportes em que você está na equipe." />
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
                {seesMoney ? (
                  <>
                    <SortTh label="Valor" field="amount" type="number" sort={sort} setSort={setSort} />
                    <SortTh label="Imposto" field="tax" type="number" sort={sort} setSort={setSort} />
                    <SortTh label="Resultado" field="result" type="number" sort={sort} setSort={setSort} />
                  </>
                ) : <th className="num">Meu valor</th>}
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, i) => (
                <tr key={row.id} data-row-id={row.id} className={flashId === row.id ? "row-flash" : undefined} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Nº" className="row-num">{rowNumbers.get(row.id)}</td>
                  <td data-label="Data">{formatDate(row.serviceDate)}</td>
                  <td data-label="Status">
                    <StatusTag status={row.status} label={statuses.label(row.status)} tone={statuses.tone(row.status)} />
                    {seesMoney && !row.teamPaidOn && row.team?.length > 0 && row.serviceDate && row.serviceDate < today && (
                      <span className="team-unpaid">Equipe a pagar</span>
                    )}
                  </td>
                  <td data-label="Descrição" className="description-cell">
                    {row.description || <span className="muted">Sem descrição</span>}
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
                      <strong>{row.requester || "-"}</strong>
                      <span>{row.requesterIdNumber || "-"}</span>
                      <span>{row.requesterEmail || "-"}</span>
                    </div>
                  </td>
                  {seesMoney ? (<>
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
                  </>) : (
                    <td data-label="Meu valor" className="num">{myShare(row) ? money(myShare(row)) : "-"}</td>
                  )}
                  <td className="actions-cell">
                    <RowMenu label={`solicitação ${rowNumbers.get(row.id)}`}>
                        <RowMenuItem icon={EditIcon} onClick={() => openEditModal(row)}>{canEdit ? "Editar" : "Ver detalhes"}</RowMenuItem>
                        {canTerms && (
                          <RowMenuItem icon={DocumentIcon} as={Link} to={`/termos?solicitacao=${row.id}`}>Gerar termo</RowMenuItem>
                        )}
                        {canEdit && seesAll && (
                          <RowMenuItem icon={DeleteIcon} danger onClick={() => deleteRow(row)}>Excluir</RowMenuItem>
                        )}
                      </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={modalOpen} onClose={closeModal}>
        <form className="editor-form" onSubmit={saveRow}>
          <h2>{!canEdit ? "Solicitação" : form.id ? "Editar solicitação" : "Nova solicitação"}</h2>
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
            <input value={form.description} onChange={(event) => updateForm("description", event.target.value)} maxLength={500} />
          </label>

          {canEdit && !editsAll && (
            <p className="field-hint">Você pode alterar status, descrição, data, horário, paciente, endereços, contato e medicação. Requerente, equipe e valores ficam com a administração.</p>
          )}
          <fieldset className="form-fieldset" disabled={!editsAll}>
          <label>
            Requerente
            <input
              value={form.requester}
              list="known-people"
              autoComplete="off"
              onChange={(event) => updateRequester(event.target.value)}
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
              />
              {docWarning && <small className="field-hint field-warn" role="alert">{docWarning}</small>}
            </label>
            <label>
              Email
              <input
                type="email"
                value={form.requesterEmail}
                onChange={(event) => updateForm("requesterEmail", event.target.value)}
              />
            </label>
          </div>
          </fieldset>

          <div className="grid-2">
            <label>
              Data do serviço
              <input type="date" value={form.serviceDate} onChange={(event) => updateForm("serviceDate", event.target.value)} />
            </label>
            <label>
              Horário
              <input type="time" value={form.serviceTime} onChange={(event) => updateForm("serviceTime", event.target.value)} />
            </label>
          </div>

          <div className="grid-2">
            <label>
              Paciente
              <input value={form.patientName} onChange={(event) => updateForm("patientName", event.target.value)} maxLength={120} placeholder="Nome do animal" />
            </label>
            <label>
              Espécie
              <input value={form.patientSpecies} onChange={(event) => updateForm("patientSpecies", event.target.value)} maxLength={60} list="species-options" />
              <datalist id="species-options">
                {["Cão", "Gato", "Ave", "Coelho", "Roedor", "Réptil", "Equino"].map((s) => <option key={s} value={s} />)}
              </datalist>
            </label>
          </div>

          <div className="grid-2">
            <label>
              Origem (buscar em)
              <input value={form.pickupAddress} onChange={(event) => updateForm("pickupAddress", event.target.value)} maxLength={500} />
            </label>
            <label>
              Destino (levar para)
              <input value={form.destinationAddress} onChange={(event) => updateForm("destinationAddress", event.target.value)} maxLength={500} />
            </label>
          </div>

          <label>
            Contato (WhatsApp ou e-mail)
            <input value={form.contact} onChange={(event) => updateForm("contact", event.target.value)} maxLength={255} />
          </label>

          {seesMoney && (
            <label>
              Valor
              <MoneyInput value={form.amount} onChange={updateAmount} />
            </label>
          )}

          {seesMoney && <div className="grid-2">
            <label>
              Imposto
              <MoneyInput value={form.tax} onChange={(value) => updateForm("tax", value)} />
              {form.amount !== "" && Number(form.tax).toFixed(2) === autoTax(form.amount) && (
                <small className="field-hint">6% do valor, preenchido automaticamente</small>
              )}
            </label>
            <label>
              Custos extras
              <MoneyInput value={form.extraCost} onChange={(value) => updateForm("extraCost", value)} />
            </label>
          </div>}

          <div className="team-block">
          <fieldset className="form-fieldset" disabled={!editsAll}>
            <div className="team-header">
              <h3>Equipe</h3>
              {editsAll && <Button size="sm" onClick={addTeamMember}>+ Adicionar membro</Button>}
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
                  />
                  <select aria-label="Função" value={member.role} onChange={(event) => updateTeamMember(index, "role", event.target.value)}>
                    {roleOptions.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
                  </select>
                  {seesMoney || member.amount !== ""
                    ? <MoneyInput aria-label="Valor do membro" value={member.amount} onChange={(value) => updateTeamMember(index, "amount", value)} />
                    : <span className="muted team-hidden-amount">-</span>}
                  {editsAll && <Button variant="danger-outline" onClick={() => removeTeamMember(index)}>Remover</Button>}
                </div>
              ))}
            </div>
            {(seesMoney || form.teamPaidOn) && (
              <div className="team-paid">
                <label>
                  Equipe paga em
                  <input type="date" value={form.teamPaidOn} onChange={(event) => updateForm("teamPaidOn", event.target.value)} />
                </label>
                {editsAll && !form.teamPaidOn && (
                  <Button size="sm" onClick={() => updateForm("teamPaidOn", todayIso())}>Marcar como paga hoje</Button>
                )}
                {!form.teamPaidOn && <small className="field-hint">Ainda não paga.</small>}
              </div>
            )}
          </fieldset>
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
                          />
                          <span>{entry?.med.unit || ""}</span>
                        </div>
                        <Button variant="danger-outline" onClick={() => removeMedication(index)}>Remover</Button>
                        {warning && <small className="field-hint field-warn med-warning" role="alert">{warning}</small>}
                      </div>
                    );
                  })}
                </div>
                <Button size="sm" onClick={addMedication}>+ Adicionar medicamento</Button>
              </>
            )}
          </div>

          {seesMoney && <div className="team-block pay-block">
            <div className="team-header">
              <h3>Pagamentos recebidos</h3>
              <Button size="sm" onClick={addPayment}>+ Registrar pagamento</Button>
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
                    />
                    <MoneyInput aria-label="Valor recebido" value={payment.amount} onChange={(value) => updatePayment(index, "amount", value)} />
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
                    <Button variant="danger-outline" onClick={() => removePayment(index)}>Remover</Button>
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
                <Button size="sm" onClick={() => updateForm("status", doneStatus.code)}>Mudar para “{doneStatus.label}”</Button>
              </div>
            )}
          </div>}

          </fieldset>

          <div className="form-actions">
            {seesMoney && (
              <span className={`form-result${formResult < 0 ? " negative" : ""}`} aria-live="polite">
                Resultado <b>{money(formResult)}</b>
              </span>
            )}
            <Button onClick={closeModal} disabled={saveMutation.isPending}>{canEdit ? "Cancelar" : "Fechar"}</Button>
            {canEdit && (
              <Button variant="primary" type="submit" busy={saveMutation.isPending} busyLabel="Salvando...">Salvar</Button>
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
