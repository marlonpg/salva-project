import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DeleteIcon, EditIcon, MoreIcon } from "../components/icons";
import SortTh from "../components/SortTh";
import {
  useImportSheet, useSaveTransportRequest, useSession, useTransportRequests, useUndoableDeleteTransportRequest
} from "../hooks/queries";
import { useClearFilters, useUrlSort, useUrlState } from "../hooks/useUrlState";
import { documentWarning, formatDocument } from "../lib/documents";
import { dateSortKey, formatDate, money, sortList } from "../lib/format";
import { requestResult } from "../lib/finance";
import { roleLabels, roleOptions } from "../lib/labels";
import { kindFilter, kindFilterLabels, kindOptions, useStatusCatalog } from "../lib/statuses";
import {
  AnimatedNumber, EmptyState, Modal, MoneyInput, SkeletonRows, Spinner, StatusTag, useDiscardGuard, useRowFlash, useToast
} from "../ui";

/** Tax is 6% of the value in the spreadsheet history; the form pre-fills it. */
const TAX_RATE = 0.06;
const autoTax = (amount) => (amount === "" ? "" : (Number(amount) * TAX_RATE).toFixed(2));

const emptyMember = () => ({ id: null, personName: "", role: "DRIVER", amount: "" });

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
  team: [emptyMember()]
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
      : [emptyMember()]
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
      }))
  };
}

const sortTypes = { serviceDate: "date", amount: "number", tax: "number", result: "number" };
const defaultSort = { key: "serviceDate", type: "date", dir: "desc" };

export default function SolicitacoesPage() {
  const toast = useToast();
  const { data: user } = useSession();
  const isAdmin = Boolean(user?.admin);

  const requestsQuery = useTransportRequests();
  const statuses = useStatusCatalog();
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
        || (row.requesterEmail || "").toLowerCase().includes(term);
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
    if (novoParam) openNewModal();
    const row = editarParam && rows.find((r) => String(r.id) === editarParam);
    if (row) openEditModal(row);
    setSearchParams((params) => { params.delete("novo"); params.delete("editar"); return params; }, { replace: true });
  }, [novoParam, editarParam, statuses.query.isSuccess, requestsQuery.isSuccess]);

  // Active statuses, plus the request's current one if it was deactivated since.
  const formStatusOptions = statuses.list.filter((s) => s.active || s.code === form.status);

  const isDirty = JSON.stringify(form) !== JSON.stringify(initialForm);

  function closeModal() {
    if (saveMutation.isPending) return;
    discard.guard(isDirty, () => setModalOpen(false));
  }

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  // Tax follows the value (6%) until someone types a different tax.
  const updateAmount = (amount) => setForm((current) => {
    const taxWasAuto = current.tax === "" || Number(current.tax).toFixed(2) === autoTax(current.amount || 0);
    return { ...current, amount, tax: taxWasAuto ? autoTax(amount) : current.tax };
  });

  // Known requesters (latest data wins) for autocomplete and auto-filling their CPF/email.
  const requesterDirectory = useMemo(() => {
    const directory = new Map();
    [...rows].sort((a, b) => dateSortKey(a.serviceDate).localeCompare(dateSortKey(b.serviceDate))).forEach((row) => {
      const name = (row.requester || "").trim();
      if (!name) return;
      const previous = directory.get(name.toLowerCase()) || {};
      directory.set(name.toLowerCase(), {
        name,
        idNumber: row.requesterIdNumber || previous.idNumber || "",
        email: row.requesterEmail || previous.email || ""
      });
    });
    return directory;
  }, [rows]);

  function updateRequester(value) {
    const known = requesterDirectory.get(value.trim().toLowerCase());
    setForm((current) => ({
      ...current,
      requester: value,
      requesterIdNumber: current.requesterIdNumber || known?.idNumber || "",
      requesterEmail: current.requesterEmail || known?.email || ""
    }));
  }

  const docWarning = documentWarning(form.requesterIdNumber);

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
        <button className="btn btn-primary" type="button" onClick={openNewModal}>+ Nova</button>
        {isAdmin && (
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
                  <td data-label="Descrição" className="description-cell">{row.description}</td>
                  <td data-label="Requerente" className="requester-cell">
                    <div>
                      <strong>{row.requester}</strong>
                      <span>{row.requesterIdNumber || "-"}</span>
                      <span>{row.requesterEmail || "-"}</span>
                    </div>
                  </td>
                  <td data-label="Valor" className="num">{money(row.amount)}</td>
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
                          <span>Editar</span>
                        </button>
                        <button className="row-menu-item danger-text" type="button" onClick={() => deleteRow(row)}>
                          <DeleteIcon />
                          <span>Excluir</span>
                        </button>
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
          <h2>{form.id ? "Editar Solicitação" : "Nova Solicitação"}</h2>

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
              list="known-requesters"
              autoComplete="off"
              onChange={(event) => updateRequester(event.target.value)}
              required
            />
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

          <div className="form-actions">
            <span className={`form-result${formResult < 0 ? " negative" : ""}`} aria-live="polite">
              Resultado <b>{money(formResult)}</b>
            </span>
            <button className="btn" type="button" onClick={closeModal} disabled={saveMutation.isPending}>Cancelar</button>
            <button className="btn btn-primary" type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Spinner />}{saveMutation.isPending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </Modal>

      {discard.dialog}

      <datalist id="known-requesters">
        {[...requesterDirectory.values()].map((r) => <option key={r.name} value={r.name} />)}
      </datalist>
      <datalist id="known-people">
        {memberOptions.map((name) => <option key={name} value={name} />)}
      </datalist>
    </>
  );
}
