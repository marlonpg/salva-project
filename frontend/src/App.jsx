import { useEffect, useMemo, useState, useRef } from "react";
import LoginPage from "./LoginPage";
import AdminPage from "./AdminPage";
import {
  AnimatedNumber, ConfirmDialog, EmptyState, Modal, SkeletonRows, Spinner, StatusTag,
  useRowMenuDismiss, useToast
} from "./ui";

const queryApiBase = new URLSearchParams(window.location.search).get("apiBase");
if (queryApiBase) {
  localStorage.setItem("apiBaseOverride", queryApiBase);
}

const API_BASE = queryApiBase
  || localStorage.getItem("apiBaseOverride")
  || `${window.location.origin}/api/transport-requests`;


async function fetchWithAuth(url, options = {}) {
  const token = localStorage.getItem("sessionToken");
  const headers = options.headers || {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401) {
    localStorage.removeItem("sessionToken");
    window.location.reload();
    throw new Error("Session expired");
  }

  return response;
}

const statusLabels = {
  DONE: "Concluido",
  PENDING_PAYMENT: "Pagamento pendente",
  PENDING_PAYMENT_CLIENT: "Pagamento pendente (cliente)",
  PENDING_PAYMENT_HOSPITAL: "Pagamento pendente (hospital)",
  PENDING_NF: "NF pendente",
  PENDING_NF_VET: "NF pendente (vet)"
};

const emptyForm = {
  id: "",
  status: "DONE",
  description: "",
  requester: "",
  requesterIdNumber: "",
  requesterEmail: "",
  serviceDate: "",
  amount: "",
  tax: "",
  team: [{ id: null, personName: "", role: "DRIVER", amount: "" }]
};

const roleOptions = ["DRIVER", "VETERINARIAN", "REQUESTER", "ASSISTANT"];
const statusOptions = [
  "DONE",
  "PENDING_PAYMENT",
  "PENDING_PAYMENT_CLIENT",
  "PENDING_PAYMENT_HOSPITAL",
  "PENDING_NF",
  "PENDING_NF_VET"
];

function money(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDate(dateText) {
  if (!dateText) {
    return "-";
  }
  const date = new Date(`${dateText}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return dateText;
  }
  return date.toLocaleDateString("pt-BR");
}

/** Normalises a date to a sortable "YYYY-MM-DD" string (handles ISO strings, [y,m,d] arrays, dd-MM-yyyy). */
function dateSortKey(value) {
  if (!value) return "";
  if (Array.isArray(value)) {
    const [y, m, d] = value;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const text = String(value).trim();
  const br = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : text.slice(0, 10);
}

/** Sorts a copy of list by sort = { key, dir, type: "date" | "number" | "text" }; ties fall back to id desc. */
function sortList(list, sort) {
  const sign = sort.dir === "asc" ? 1 : -1;
  const value = (row) => {
    const raw = row[sort.key];
    if (sort.type === "date") return dateSortKey(raw);
    if (sort.type === "number") return Number(raw || 0);
    return String(raw ?? "").toLowerCase();
  };
  return [...list].sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    // rows without a value always go last, whatever the direction
    if (av === "" && bv !== "") return 1;
    if (bv === "" && av !== "") return -1;
    const cmp = typeof av === "number" ? av - bv : av.localeCompare(bv, "pt-BR");
    return cmp !== 0 ? cmp * sign : Number(b.id || 0) - Number(a.id || 0);
  });
}

function SortTh({ label, field, type, sort, onSort }) {
  const active = sort.key === field;
  return (
    <th aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className={`sort-btn${active ? " active" : ""}`} onClick={() => onSort(field, type)}>
        {label}
        <span className="sort-arrow" aria-hidden="true">{active ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}</span>
      </button>
    </th>
  );
}

function nextSort(current, key, type) {
  return current.key === key
    ? { ...current, dir: current.dir === "desc" ? "asc" : "desc" }
    : { key, type, dir: "desc" };
}

function EditIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25Zm14.71-9.04a1.003 1.003 0 0 0 0-1.42l-2.5-2.5a1.003 1.003 0 0 0-1.42 0l-1.96 1.96 3.75 3.75 2.13-1.79Z" fill="currentColor" />
    </svg>
  );
}

function DeleteIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6 7h12l-1 14H7L6 7Zm3-3h6l1 2h4v2H4V6h4l1-2Zm1 6v8h2v-8h-2Zm4 0v8h2v-8h-2Z" fill="currentColor" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17Z" fill="currentColor" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 7a1.75 1.75 0 1 1 0-3.5A1.75 1.75 0 0 1 12 7Zm0 6.75a1.75 1.75 0 1 1 0-3.5 1.75 1.75 0 0 1 0 3.5Zm0 6.75a1.75 1.75 0 1 1 0-3.5 1.75 1.75 0 0 1 0 3.5Z" fill="currentColor" />
    </svg>
  );
}

const expenseCategories = ["GASOLINA", "IPVA", "MEDICAMENTOS", "SEGURO", "OXIGENIO", "LIMPEZA", "CELULAR", "CONTADOR", "MATERIAIS", "OUTRO"];
const expenseTypes = ["UNICO", "MENSAL", "ANUAL"];

const emptyExpenseForm = {
  id: "",
  referencia: "",
  requerente: "",
  categoria: "GASOLINA",
  tipo: "UNICO",
  pago: false,
  valor: "",
  dataLancamento: "",
  occurrences: 1
};

function DespesasPage({ apiBase }) {
  const toast = useToast();
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoriaFilter, setCategoriaFilter] = useState("ALL");
  const [pagoFilter, setPagoFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyExpenseForm);
  const [sort, setSort] = useState({ key: "dataLancamento", type: "date", dir: "desc" });

  const expenseApiBase = apiBase.replace("/transport-requests", "") + "/expenses";

  async function loadExpenses() {
    try {
      setError("");
      const response = await fetchWithAuth(expenseApiBase);
      if (!response.ok) throw new Error("Falha ao carregar despesas");
      setExpenses(await response.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadExpenses();
  }, []);

  const filteredExpenses = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sortList(expenses, sort)
      .filter(exp => {
        const matchesStart = !startDate || (exp.dataLancamento && exp.dataLancamento >= startDate);
        const matchesEnd = !endDate || (exp.dataLancamento && exp.dataLancamento <= endDate);
        const matchesCategoria = categoriaFilter === "ALL" || exp.categoria === categoriaFilter;
        const matchesPago = pagoFilter === "ALL" || (pagoFilter === "SIM" ? exp.pago : !exp.pago);
        const matchesText = !term || exp.referencia.toLowerCase().includes(term) || (exp.requerente || "").toLowerCase().includes(term);
        return matchesStart && matchesEnd && matchesCategoria && matchesPago && matchesText;
      });
  }, [expenses, search, categoriaFilter, pagoFilter, startDate, endDate, sort]);

  const totals = useMemo(() => ({
    count: filteredExpenses.length,
    valor: filteredExpenses.reduce((sum, exp) => sum + Number(exp.valor || 0), 0),
    pago: filteredExpenses.filter(exp => exp.pago).reduce((sum, exp) => sum + Number(exp.valor || 0), 0),
    pendente: filteredExpenses.filter(exp => !exp.pago).reduce((sum, exp) => sum + Number(exp.valor || 0), 0)
  }), [filteredExpenses]);

  function openNewModal() {
    setForm(emptyExpenseForm);
    setModalOpen(true);
  }

  function openEditModal(exp) {
    setForm({
      id: exp.id ?? "",
      referencia: exp.referencia ?? "",
      requerente: exp.requerente ?? "",
      categoria: exp.categoria ?? "GASOLINA",
      tipo: exp.tipo ?? "UNICO",
      pago: exp.pago ?? false,
      valor: exp.valor ?? "",
      dataLancamento: exp.dataLancamento ?? "",
      occurrences: 1
    });
    setModalOpen(true);
  }

  function closeModal() {
    if (!saving) setModalOpen(false);
  }

  async function saveExpense() {
    const isEdit = Boolean(form.id);
    const url = isEdit ? `${expenseApiBase}/${form.id}` : expenseApiBase;

    try {
      setSaving(true);
      const response = await fetchWithAuth(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });

      if (!response.ok) throw new Error("Falha ao salvar despesa");
      setModalOpen(false);
      toast.success(isEdit ? "Despesa atualizada" : "Despesa criada");
      await loadExpenses();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function togglePago(exp) {
    const newPago = !exp.pago;
    // optimistic update: flip immediately, roll back on failure
    setExpenses(list => list.map(e => e.id === exp.id ? { ...e, pago: newPago } : e));
    try {
      const response = await fetchWithAuth(`${expenseApiBase}/${exp.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...exp, pago: newPago, occurrences: null })
      });
      if (!response.ok) throw new Error("Falha ao atualizar");
      toast.success(newPago ? "Marcada como paga" : "Marcada como pendente");
    } catch (err) {
      setExpenses(list => list.map(e => e.id === exp.id ? { ...e, pago: exp.pago } : e));
      toast.error(err.message);
    }
  }

  function openDeleteConfirm(id) {
    setPendingDeleteId(id);
    setConfirmOpen(true);
  }

  async function confirmDelete() {
    try {
      setDeleting(true);
      const response = await fetchWithAuth(`${expenseApiBase}/${pendingDeleteId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Falha ao excluir");
      setConfirmOpen(false);
      setPendingDeleteId(null);
      toast.success("Despesa excluída");
      await loadExpenses();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="page-view">
      <section className="toolbar">
        <input type="search" aria-label="Buscar" placeholder="Buscar por referência ou requerente" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Categoria" value={categoriaFilter} onChange={(e) => setCategoriaFilter(e.target.value)}>
          <option value="ALL">Todas as categorias</option>
          {expenseCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
        </select>
        <select aria-label="Status de pagamento" value={pagoFilter} onChange={(e) => setPagoFilter(e.target.value)}>
          <option value="ALL">Todos</option>
          <option value="SIM">Pago</option>
          <option value="NAO">Pendente</option>
        </select>
        <button className="btn btn-primary" onClick={openNewModal}>+ Nova Despesa</button>
      </section>

      <section className="period-filters">
        <label>Data inicial <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
        <label>Data final <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
      </section>

      <section className="stats">
        <div className="stat"><span>Total de despesas</span><b><AnimatedNumber value={totals.count} /></b></div>
        <div className="stat"><span>Valor total</span><b><AnimatedNumber value={totals.valor} format={money} /></b></div>
        <div className="stat stat-accent"><span>Total pago</span><b><AnimatedNumber value={totals.pago} format={money} /></b></div>
        <div className="stat stat-warn"><span>Total pendente</span><b><AnimatedNumber value={totals.pendente} format={money} /></b></div>
      </section>

      <section className="table-section">
        {loading && <SkeletonRows />}
        {!loading && error && <p className="state-message error">{error}</p>}
        {!loading && !error && !filteredExpenses.length && (
          <EmptyState title="Nenhuma despesa encontrada" hint="Ajuste os filtros ou crie uma nova despesa." />
        )}
        {!loading && !error && filteredExpenses.length > 0 && (
          <table className="records-table">
            <thead>
              <tr>
                <SortTh label="Data" field="dataLancamento" type="date" sort={sort} onSort={(k, t) => setSort(s => nextSort(s, k, t))} />
                <th>Referência</th><th>Requerente</th>
                <SortTh label="Categoria" field="categoria" type="text" sort={sort} onSort={(k, t) => setSort(s => nextSort(s, k, t))} />
                <th>Tipo</th>
                <SortTh label="Valor" field="valor" type="number" sort={sort} onSort={(k, t) => setSort(s => nextSort(s, k, t))} />
                <th>Status</th><th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpenses.map((exp, i) => (
                <tr key={exp.id} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Data">{formatDate(exp.dataLancamento)}</td>
                  <td data-label="Referência" className="description-cell">{exp.referencia}</td>
                  <td data-label="Requerente">{exp.requerente || "-"}</td>
                  <td data-label="Categoria">{exp.categoria}</td>
                  <td data-label="Tipo">{exp.tipo}</td>
                  <td data-label="Valor" className="num">{money(exp.valor)}</td>
                  <td data-label="Status"><StatusTag status={exp.pago ? "PAID" : "PENDING"} label={exp.pago ? "Pago" : "Pendente"} /></td>
                  <td className="actions-cell">
                    <details className="row-menu">
                      <summary className="btn icon-btn menu-trigger" aria-label={`Mais ações para despesa #${exp.id}`} title="Mais ações">
                        <MoreIcon />
                      </summary>
                      <div className="row-menu-panel">
                        <button className="row-menu-item" type="button" onClick={() => openEditModal(exp)}>
                          <EditIcon />
                          <span>Editar</span>
                        </button>
                        <button className="row-menu-item" type="button" onClick={() => togglePago(exp)}>
                          <CheckIcon />
                          <span>{exp.pago ? "Marcar pendente" : "Marcar pago"}</span>
                        </button>
                        <button className="row-menu-item danger-text" type="button" onClick={() => openDeleteConfirm(exp.id)}>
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
        <form className="editor-form" onSubmit={(e) => { e.preventDefault(); saveExpense(); }}>
          <h2>{form.id ? "Editar" : "Nova"} Despesa</h2>
          <input type="text" placeholder="Referência" aria-label="Referência" value={form.referencia} onChange={(e) => setForm({...form, referencia: e.target.value})} required />
          <input type="text" placeholder="Requerente (opcional)" aria-label="Requerente" value={form.requerente} onChange={(e) => setForm({...form, requerente: e.target.value})} />
          <div className="grid-2">
            <select aria-label="Categoria" value={form.categoria} onChange={(e) => setForm({...form, categoria: e.target.value})} required>
              {expenseCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
            <select aria-label="Tipo" value={form.tipo} onChange={(e) => setForm({...form, tipo: e.target.value})} required>
              {expenseTypes.map(type => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
          {form.tipo !== "UNICO" && (
            <input type="number" min="1" aria-label="Ocorrências" placeholder={form.tipo === "MENSAL" ? "Quantos meses?" : "Quantos anos?"} value={form.occurrences} onChange={(e) => setForm({...form, occurrences: parseInt(e.target.value) || 1})} />
          )}
          <div className="grid-2">
            <input type="number" step="0.01" aria-label="Valor" placeholder="Valor" value={form.valor} onChange={(e) => setForm({...form, valor: e.target.value})} required />
            <input type="date" aria-label="Data" value={form.dataLancamento} onChange={(e) => setForm({...form, dataLancamento: e.target.value})} required />
          </div>
          <label className="checkbox-label"><input type="checkbox" checked={form.pago} onChange={(e) => setForm({...form, pago: e.target.checked})} /> Pago?</label>
          <div className="form-actions">
            <button type="button" className="btn" onClick={closeModal} disabled={saving}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving && <Spinner />}{saving ? "Salvando..." : "Salvar"}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir despesa?"
        message="Esta ação não pode ser desfeita."
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

function normalizeForm(row) {
  return {
    id: row?.id ?? "",
    status: row?.status ?? "DONE",
    description: row?.description ?? "",
    requester: row?.requester ?? "",
    requesterIdNumber: row?.requesterIdNumber ?? "",
    requesterEmail: row?.requesterEmail ?? "",
    serviceDate: row?.serviceDate ?? "",
    amount: row?.amount ?? "",
    tax: row?.tax ?? "",
    team: row?.team?.length
      ? row.team.map((member) => ({
          id: member.id ?? null,
          personName: member.personName ?? "",
          role: member.role ?? "DRIVER",
          amount: member.amount ?? ""
        }))
      : [{ id: null, personName: "", role: "DRIVER", amount: "" }]
  };
}

/** Shows the login screen until there is a session; the main app (and its API calls) mount only after. */
export default function App() {
  if (!localStorage.getItem("sessionToken")) {
    return <LoginPage onSuccess={() => window.location.reload()} apiBase={API_BASE} />;
  }
  return <MainApp />;
}

function MainApp() {
  const toast = useToast();
  useRowMenuDismiss();
  const [activePage, setActivePage] = useState(() =>
    localStorage.getItem("activePage") || "solicitacoes"
  );
  const [currentUser, setCurrentUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [memberFilter, setMemberFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [sort, setSort] = useState({ key: "serviceDate", type: "date", dir: "desc" });
  const [importLoading, setImportLoading] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const fileInputRef = useRef(null);

  async function loadRows() {
    try {
      // skeleton only on first load; later reloads keep the table in place
      setError("");
      const response = await fetchWithAuth(API_BASE);
      if (!response.ok) {
        throw new Error("Falha ao carregar solicitacoes de transporte");
      }
      const data = await response.json();
      setRows(data);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleImportSheet(file) {
    if (!file) return;
    setImportLoading(true);
    setImportResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const authApiBase = API_BASE.replace("/transport-requests", "");
      const response = await fetchWithAuth(`${authApiBase}/import/sheet`, {
        method: "POST",
        body: formData
      });

      if (!response.ok) throw new Error("Falha ao importar arquivo");
      const result = await response.json();
      setImportResult(result);
      if (result.errors?.length) {
        toast.error(`Importação concluída com ${result.errors.length} erro(s)`);
      } else {
        toast.success(`Importação concluída: ${result.imported} criadas`);
      }
      await loadRows();
    } catch (err) {
      setImportResult({ imported: 0, skipped: 0, errors: [err.message] });
      toast.error(err.message);
    } finally {
      setImportLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  useEffect(() => {
    loadRows();
  }, []);

  useEffect(() => {
    localStorage.setItem("activePage", activePage);
  }, [activePage]);

  useEffect(() => {
    const token = localStorage.getItem("sessionToken");
    if (!token) {
      return;
    }

    const authApiBase = API_BASE.replace("/transport-requests", "");
    fetchWithAuth(`${authApiBase}/auth/validate`)
      .then(r => r.json())
      .then(data => {
        setCurrentUser(data.email);
        setIsAdmin(Boolean(data.admin));
      })
      .catch(() => {
        localStorage.removeItem("sessionToken");
        window.location.reload();
      });
  }, []);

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
    return sortList(rows, sort)
      .filter((row) => {
        const date = row.serviceDate || "";
        const matchesStart = !startDate || (date && date >= startDate);
        const matchesEnd = !endDate || (date && date <= endDate);
        const normalizedMemberFilter = memberFilter.trim().toLowerCase();
        const matchesMember = memberFilter === "ALL"
          || (row.team || []).some((member) => (member.personName || "").trim().toLowerCase() === normalizedMemberFilter);
        const matchesText = !term
          || row.description.toLowerCase().includes(term)
          || row.requester.toLowerCase().includes(term)
          || (row.requesterIdNumber || "").toLowerCase().includes(term)
          || (row.requesterEmail || "").toLowerCase().includes(term);
        const matchesStatus = statusFilter === "ALL" || row.status === statusFilter;
        return matchesText && matchesStatus && matchesStart && matchesEnd && matchesMember;
      });
  }, [rows, search, statusFilter, startDate, endDate, memberFilter, sort]);

  const memberPaidTotal = useMemo(() => {
    if (memberFilter === "ALL") {
      return 0;
    }

    const normalizedMemberFilter = memberFilter.trim().toLowerCase();
    return filteredRows.reduce((sum, row) => sum + (row.team || [])
      .filter((member) => (member.personName || "").trim().toLowerCase() === normalizedMemberFilter)
      .reduce((memberSum, member) => memberSum + Number(member.amount || 0), 0), 0);
  }, [filteredRows, memberFilter]);

  const totals = useMemo(() => ({
    count: filteredRows.length,
    amount: filteredRows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    tax: filteredRows.reduce((sum, row) => sum + Number(row.tax || 0), 0)
  }), [filteredRows]);

  function openNewModal() {
    setForm(emptyForm);
    setModalOpen(true);
  }

  function openEditModal(row) {
    setForm(normalizeForm(row));
    setModalOpen(true);
  }

  function closeModal() {
    if (saving) {
      return;
    }
    setModalOpen(false);
  }

  function openDeleteConfirm(id) {
    setPendingDeleteId(id);
    setConfirmOpen(true);
  }

  function closeDeleteConfirm() {
    if (deleting) {
      return;
    }
    setConfirmOpen(false);
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateTeamMember(index, field, value) {
    setForm((current) => ({
      ...current,
      team: current.team.map((member, memberIndex) => memberIndex === index ? { ...member, [field]: value } : member)
    }));
  }

  function addTeamMember() {
    setForm((current) => ({
      ...current,
      team: [...current.team, { id: null, personName: "", role: "DRIVER", amount: "" }]
    }));
  }

  function removeTeamMember(index) {
    setForm((current) => ({
      ...current,
      team: current.team.length === 1
        ? [{ id: null, personName: "", role: "DRIVER", amount: "" }]
        : current.team.filter((_, memberIndex) => memberIndex !== index)
    }));
  }

  async function saveRow(event) {
    event.preventDefault();
    try {
      setSaving(true);
      const payload = {
        status: form.status,
        description: form.description.trim(),
        requester: form.requester.trim(),
        requesterIdNumber: form.requesterIdNumber.trim(),
        requesterEmail: form.requesterEmail.trim(),
        serviceDate: form.serviceDate,
        amount: Number(form.amount),
        tax: Number(form.tax),
        team: form.team
          .filter((member) => member.personName.trim())
          .map((member) => ({
            id: member.id,
            personName: member.personName.trim(),
            role: member.role,
            amount: Number(member.amount)
          }))
      };

      const isEdit = Boolean(form.id);
      const response = await fetchWithAuth(isEdit ? `${API_BASE}/${form.id}` : API_BASE, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || "Falha ao salvar");
      }

      setModalOpen(false);
      toast.success(isEdit ? `Solicitação atualizada` : "Solicitação criada");
      await loadRows();
    } catch (saveError) {
      toast.error(`Falha ao salvar: ${saveError.message}`);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDeleteId) {
      return;
    }

    try {
      setDeleting(true);
      const response = await fetchWithAuth(`${API_BASE}/${pendingDeleteId}`, { method: "DELETE" });
      if (!response.ok) {
        toast.error("Falha ao excluir.");
        return;
      }

      setConfirmOpen(false);
      toast.success("Solicitação excluída");
      await loadRows();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="hero">
        <div className="hero-top">
          <div>
            <h1>{activePage === "solicitacoes" ? "Solicitacoes de Transporte" : activePage === "despesas" ? "Despesas" : "Admin"}</h1>
            <p>{activePage === "solicitacoes" ? "Acompanhe, edite e revise solicitacoes no desktop e no celular." : activePage === "despesas" ? "Gerencie todas as despesas do negócio." : "Gerencie solicitações de acesso"}</p>
          </div>
          <button className="btn btn-sm user-chip" title="Sair" onClick={async () => {
            // end the session server-side too, not just in this browser
            await fetchWithAuth(`${API_BASE.replace("/transport-requests", "")}/auth/logout`, { method: "POST" }).catch(() => {});
            localStorage.removeItem("sessionToken");
            window.location.reload();
          }}>
            <span>{currentUser || "Sair"}</span>
            <strong>Sair</strong>
          </button>
        </div>
        <nav className="tab-nav">
          <button className={activePage === "solicitacoes" ? "active" : ""} onClick={() => setActivePage("solicitacoes")}>Solicitações</button>
          <button className={activePage === "despesas" ? "active" : ""} onClick={() => setActivePage("despesas")}>Despesas</button>
          {isAdmin && <button className={activePage === "admin" ? "active" : ""} onClick={() => setActivePage("admin")}>Admin</button>}
        </nav>
      </header>

      {activePage === "solicitacoes" ? (
        <div className="page-view" key="solicitacoes">
      <section className="toolbar">
        <input
          type="search"
          aria-label="Buscar"
          placeholder="Buscar por descricao ou requerente"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select aria-label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="ALL">Todos os status</option>
          {statusOptions.map((status) => (
            <option key={status} value={status}>{statusLabels[status]}</option>
          ))}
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
            <button className="btn" type="button" onClick={() => fileInputRef.current?.click()} disabled={importLoading}>
              {importLoading && <Spinner />}{importLoading ? "Importando..." : "Importar CSV"}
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
            {memberOptions.map((memberName) => (
              <option key={memberName} value={memberName}>{memberName}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="stats">
        <div className="stat"><span>Itens</span><b><AnimatedNumber value={totals.count} /></b></div>
        <div className="stat stat-accent"><span>Valor total</span><b><AnimatedNumber value={totals.amount} format={money} /></b></div>
        <div className="stat"><span>Imposto total</span><b><AnimatedNumber value={totals.tax} format={money} /></b></div>
        <div className="stat">
          <span>{memberFilter === "ALL" ? "Pago ao membro" : `Pago a ${memberFilter}`}</span>
          <b>{memberFilter === "ALL" ? "-" : <AnimatedNumber value={memberPaidTotal} format={money} />}</b>
        </div>
      </section>

      <section className="table-section">
        {loading ? <SkeletonRows /> : null}
        {!loading && error ? <p className="state-message error">{error}</p> : null}
        {!loading && !error && !filteredRows.length ? (
          <EmptyState title="Nenhum registro encontrado" hint="Ajuste os filtros ou crie uma nova solicitação." />
        ) : null}
        {!loading && !error && filteredRows.length ? (
          <table className="records-table">
            <thead>
              <tr>
                <th title="Ordem cronológica: 1 = mais antiga">Nº</th>
                <SortTh label="Data" field="serviceDate" type="date" sort={sort} onSort={(k, t) => setSort((s) => nextSort(s, k, t))} />
                <th>Status</th>
                <th>Descricao</th>
                <th>Requerente</th>
                <SortTh label="Valor" field="amount" type="number" sort={sort} onSort={(k, t) => setSort((s) => nextSort(s, k, t))} />
                <SortTh label="Imposto" field="tax" type="number" sort={sort} onSort={(k, t) => setSort((s) => nextSort(s, k, t))} />
                <th>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, i) => (
                <tr key={row.id} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Nº" className="row-num">{rowNumbers.get(row.id)}</td>
                  <td data-label="Data">{formatDate(row.serviceDate)}</td>
                  <td data-label="Status"><StatusTag status={row.status} label={statusLabels[row.status] || row.status} /></td>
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
                  <td className="actions-cell">
                    <details className="row-menu">
                      <summary className="btn icon-btn menu-trigger" aria-label={`Mais acoes para solicitação ${rowNumbers.get(row.id)}`} title="Mais acoes">
                        <MoreIcon />
                      </summary>
                      <div className="row-menu-panel">
                        <button className="row-menu-item" type="button" onClick={() => openEditModal(row)}>
                          <EditIcon />
                          <span>Editar</span>
                        </button>
                        <button className="row-menu-item danger-text" type="button" onClick={() => openDeleteConfirm(row.id)}>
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
        ) : null}
      </section>

      <Modal open={modalOpen} onClose={closeModal}>
        <form className="editor-form" onSubmit={saveRow}>
          <h2>{form.id ? "Editar Solicitação" : "Nova Solicitacao"}</h2>

          <label>
            Status
            <select value={form.status} onChange={(event) => updateForm("status", event.target.value)} required>
              {statusOptions.map((status) => (
                <option key={status} value={status}>{statusLabels[status]}</option>
              ))}
            </select>
          </label>

          <label>
            Descricao
            <input value={form.description} onChange={(event) => updateForm("description", event.target.value)} maxLength={500} required />
          </label>

          <label>
            Requerente
            <input value={form.requester} onChange={(event) => updateForm("requester", event.target.value)} required />
          </label>

          <div className="grid-2">
            <label>
              CPF/RG/CNPJ
              <input
                value={form.requesterIdNumber}
                onChange={(event) => updateForm("requesterIdNumber", event.target.value)}
                maxLength={64}
                required
              />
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
              Data do servico
              <input type="date" value={form.serviceDate} onChange={(event) => updateForm("serviceDate", event.target.value)} required />
            </label>
            <label>
              Valor
              <input type="number" inputMode="decimal" min="0" step="0.01" value={form.amount} onChange={(event) => updateForm("amount", event.target.value)} required />
            </label>
          </div>

          <label>
            Imposto
            <input type="number" inputMode="decimal" min="0" step="0.01" value={form.tax} onChange={(event) => updateForm("tax", event.target.value)} required />
          </label>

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
                    value={member.personName}
                    onChange={(event) => updateTeamMember(index, "personName", event.target.value)}
                    required
                  />
                  <select aria-label="Função" value={member.role} onChange={(event) => updateTeamMember(index, "role", event.target.value)}>
                    {roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}
                  </select>
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label="Valor do membro"
                    placeholder="Valor"
                    min="0"
                    step="0.01"
                    value={member.amount}
                    onChange={(event) => updateTeamMember(index, "amount", event.target.value)}
                    required
                  />
                  <button className="btn danger" type="button" onClick={() => removeTeamMember(index)}>Remover</button>
                </div>
              ))}
            </div>
          </div>

          <div className="form-actions">
            <button className="btn" type="button" onClick={closeModal} disabled={saving}>Cancelar</button>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving && <Spinner />}{saving ? "Salvando..." : "Salvar"}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title="Excluir solicitação?"
        message={`Esta solicitação será removida. Esta ação não pode ser desfeita.`}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={closeDeleteConfirm}
      />
        </div>
      ) : activePage === "despesas" ? (
        <DespesasPage key="despesas" apiBase={API_BASE} />
      ) : activePage === "admin" ? (
        <AdminPage key="admin" apiBase={API_BASE} />
      ) : null}
    </main>
  );
}
