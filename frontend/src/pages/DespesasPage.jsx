import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckIcon, DeleteIcon, EditIcon, MoreIcon } from "../components/icons";
import SortTh from "../components/SortTh";
import { useExpenses, useSaveExpense, useToggleExpensePaid, useUndoableDeleteExpense } from "../hooks/queries";
import { useClearFilters, useUrlSort, useUrlState } from "../hooks/useUrlState";
import { formatDate, money, sortList } from "../lib/format";
import { categoryLabels, expenseCategories, expenseTypes, typeLabels } from "../lib/labels";
import {
  AnimatedNumber, EmptyState, Modal, MoneyInput, SkeletonRows, Spinner, StatusTag, useDiscardGuard, useRowFlash, useToast
} from "../ui";
import { usePermissions } from "../lib/permissions";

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

const sortTypes = { dataLancamento: "date", categoria: "text", valor: "number" };
const defaultSort = { key: "dataLancamento", type: "date", dir: "desc" };

export default function DespesasPage() {
  const canEdit = usePermissions().can("EXPENSES_EDIT");
  const toast = useToast();
  const expensesQuery = useExpenses();
  const expenses = expensesQuery.data ?? [];
  const saveMutation = useSaveExpense();
  const removeExpense = useUndoableDeleteExpense();
  const discard = useDiscardGuard();
  const [flashId, flashRow] = useRowFlash();
  const [searchParams, setSearchParams] = useSearchParams();
  const togglePaidMutation = useToggleExpensePaid();

  const [search, setSearch] = useUrlState("q");
  const [categoriaFilter, setCategoriaFilter] = useUrlState("categoria", "ALL");
  const [pagoFilter, setPagoFilter] = useUrlState("pago", "ALL");
  const [startDate, setStartDate] = useUrlState("from");
  const [endDate, setEndDate] = useUrlState("to");
  const [sort, setSort] = useUrlSort(defaultSort, sortTypes);
  const clearFilters = useClearFilters();
  const hasFilters = Boolean(search || startDate || endDate) || categoriaFilter !== "ALL" || pagoFilter !== "ALL";

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyExpenseForm);
  const [initialForm, setInitialForm] = useState(emptyExpenseForm);
  const isDirty = JSON.stringify(form) !== JSON.stringify(initialForm);

  const requesterOptions = useMemo(
    () => [...new Set(expenses.map((e) => (e.requerente || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [expenses]
  );

  const filteredExpenses = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sortList(expenses, sort).filter((exp) => {
      const matchesStart = !startDate || (exp.dataLancamento && exp.dataLancamento >= startDate);
      const matchesEnd = !endDate || (exp.dataLancamento && exp.dataLancamento <= endDate);
      const matchesCategoria = categoriaFilter === "ALL" || exp.categoria === categoriaFilter;
      const matchesPago = pagoFilter === "ALL" || (pagoFilter === "SIM" ? exp.pago : !exp.pago);
      const matchesText = !term
        || (exp.referencia || "").toLowerCase().includes(term)
        || (exp.requerente || "").toLowerCase().includes(term);
      return matchesStart && matchesEnd && matchesCategoria && matchesPago && matchesText;
    });
  }, [expenses, search, categoriaFilter, pagoFilter, startDate, endDate, sort]);

  const totals = useMemo(() => ({
    count: filteredExpenses.length,
    valor: filteredExpenses.reduce((sum, exp) => sum + Number(exp.valor || 0), 0),
    pago: filteredExpenses.filter((exp) => exp.pago).reduce((sum, exp) => sum + Number(exp.valor || 0), 0),
    pendente: filteredExpenses.filter((exp) => !exp.pago).reduce((sum, exp) => sum + Number(exp.valor || 0), 0)
  }), [filteredExpenses]);

  function openForm(next) {
    setForm(next);
    setInitialForm(next);
    setModalOpen(true);
  }

  function openNewModal() {
    openForm(emptyExpenseForm);
  }

  // ?novo=1 (from the Ctrl+K palette) opens a blank form
  const novoParam = searchParams.get("novo");
  useEffect(() => {
    if (!novoParam) return;
    if (canEdit) openNewModal();
    setSearchParams((params) => { params.delete("novo"); return params; }, { replace: true });
  }, [novoParam]);

  function openEditModal(exp) {
    openForm({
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
  }

  function closeModal() {
    if (saveMutation.isPending) return;
    discard.guard(isDirty, () => setModalOpen(false));
  }

  async function saveExpense(event) {
    event.preventDefault();
    const isEdit = Boolean(form.id);
    try {
      const saved = await saveMutation.mutateAsync({ id: form.id || null, payload: form });
      setModalOpen(false);
      const savedId = Array.isArray(saved) ? saved[0]?.id : saved?.id;
      if (savedId) flashRow(savedId);
      toast.success(isEdit ? "Despesa atualizada" : "Despesa criada");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function togglePago(exp) {
    try {
      await togglePaidMutation.mutateAsync(exp);
      toast.success(exp.pago ? "Marcada como pendente" : "Marcada como paga");
    } catch (error) {
      toast.error(error.message);
    }
  }

  function deleteExpense(exp) {
    removeExpense(exp, {
      toast,
      message: `Despesa “${exp.referencia}” excluída`,
      errorMessage: "Falha ao excluir despesa. Ela foi restaurada."
    });
  }

  return (
    <>
      <section className="toolbar">
        <input type="search" aria-label="Buscar" placeholder="Buscar por referência ou requerente" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Categoria" value={categoriaFilter} onChange={(e) => setCategoriaFilter(e.target.value)}>
          <option value="ALL">Todas as categorias</option>
          {expenseCategories.map((cat) => <option key={cat} value={cat}>{categoryLabels[cat]}</option>)}
        </select>
        <select aria-label="Status de pagamento" value={pagoFilter} onChange={(e) => setPagoFilter(e.target.value)}>
          <option value="ALL">Todos</option>
          <option value="SIM">Pago</option>
          <option value="NAO">Pendente</option>
        </select>
        {canEdit && <button className="btn btn-primary" onClick={openNewModal}>+ Nova Despesa</button>}
      </section>

      <section className="period-filters">
        <label>Data inicial <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
        <label>Data final <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
      </section>

      {hasFilters && (
        <div className="filter-bar">
          <span>{filteredExpenses.length} de {expenses.length} despesas</span>
          <button type="button" className="btn btn-sm" onClick={clearFilters}>Limpar filtros</button>
        </div>
      )}

      <section className="stats">
        <div className="stat"><span>Total de despesas</span><b><AnimatedNumber value={totals.count} /></b></div>
        <div className="stat"><span>Valor total</span><b><AnimatedNumber value={totals.valor} format={money} /></b></div>
        <div className="stat stat-accent"><span>Total pago</span><b><AnimatedNumber value={totals.pago} format={money} /></b></div>
        <div className="stat stat-warn"><span>Total pendente</span><b><AnimatedNumber value={totals.pendente} format={money} /></b></div>
      </section>

      <section className="table-section">
        {expensesQuery.isPending && <SkeletonRows />}
        {expensesQuery.isError && (
          <div className="state-message error error-retry">
            <span>{expensesQuery.error.message}</span>
            <button type="button" className="btn btn-sm" onClick={() => expensesQuery.refetch()}>Tentar novamente</button>
          </div>
        )}
        {expensesQuery.isSuccess && !filteredExpenses.length && (
          hasFilters
            ? <EmptyState title="Nenhum resultado para esses filtros" hint="Tente outros filtros ou limpe a busca." />
            : <EmptyState title="Nenhuma despesa ainda" hint="Registre a primeira com “+ Nova Despesa”." />
        )}
        {expensesQuery.isSuccess && filteredExpenses.length > 0 && (
          <table className="records-table">
            <thead>
              <tr>
                <SortTh label="Data" field="dataLancamento" type="date" sort={sort} setSort={setSort} />
                <th>Referência</th>
                <th>Requerente</th>
                <SortTh label="Categoria" field="categoria" type="text" sort={sort} setSort={setSort} />
                <th>Tipo</th>
                <SortTh label="Valor" field="valor" type="number" sort={sort} setSort={setSort} />
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpenses.map((exp, i) => (
                <tr key={exp.id} data-row-id={exp.id} className={flashId === exp.id ? "row-flash" : undefined} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Data">{formatDate(exp.dataLancamento)}</td>
                  <td data-label="Referência" className="description-cell">{exp.referencia}</td>
                  <td data-label="Requerente">{exp.requerente || "-"}</td>
                  <td data-label="Categoria">{categoryLabels[exp.categoria] || exp.categoria}</td>
                  <td data-label="Tipo">{typeLabels[exp.tipo] || exp.tipo}</td>
                  <td data-label="Valor" className="num">{money(exp.valor)}</td>
                  <td data-label="Status">
                    <StatusTag status={exp.pago ? "PAID" : "PENDING"} label={exp.pago ? "Pago" : "Pendente"} />
                  </td>
                  <td className="actions-cell">
                    {canEdit && (
                    <details className="row-menu">
                      <summary className="btn icon-btn menu-trigger" aria-label={`Mais ações para despesa ${exp.referencia}`} title="Mais ações">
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
                        <button className="row-menu-item danger-text" type="button" onClick={() => deleteExpense(exp)}>
                          <DeleteIcon />
                          <span>Excluir</span>
                        </button>
                      </div>
                    </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={modalOpen} onClose={closeModal}>
        <form className="editor-form" onSubmit={saveExpense}>
          <h2>{form.id ? "Editar" : "Nova"} Despesa</h2>
          <label>
            Referência
            <input type="text" value={form.referencia} onChange={(e) => setForm({ ...form, referencia: e.target.value })} required />
          </label>
          <label>
            Requerente (opcional)
            <input type="text" list="known-expense-requesters" autoComplete="off" value={form.requerente} onChange={(e) => setForm({ ...form, requerente: e.target.value })} />
          </label>
          <div className="grid-2">
            <label>
              Categoria
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} required>
                {expenseCategories.map((cat) => <option key={cat} value={cat}>{categoryLabels[cat]}</option>)}
              </select>
            </label>
            <label>
              Tipo
              <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} required>
                {expenseTypes.map((type) => <option key={type} value={type}>{typeLabels[type]}</option>)}
              </select>
            </label>
          </div>
          {form.tipo !== "UNICO" && (
            <label>
              {form.tipo === "MENSAL" ? "Quantos meses?" : "Quantos anos?"}
              <input type="number" min="1" value={form.occurrences} onChange={(e) => setForm({ ...form, occurrences: parseInt(e.target.value, 10) || 1 })} />
            </label>
          )}
          <div className="grid-2">
            <label>
              Valor
              <MoneyInput value={form.valor} onChange={(valor) => setForm({ ...form, valor })} required />
            </label>
            <label>
              Data
              <input type="date" value={form.dataLancamento} onChange={(e) => setForm({ ...form, dataLancamento: e.target.value })} required />
            </label>
          </div>
          <label className="checkbox-label">
            <input type="checkbox" checked={form.pago} onChange={(e) => setForm({ ...form, pago: e.target.checked })} /> Pago?
          </label>
          <div className="form-actions">
            <button type="button" className="btn" onClick={closeModal} disabled={saveMutation.isPending}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Spinner />}{saveMutation.isPending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </Modal>

      {discard.dialog}

      <datalist id="known-expense-requesters">
        {requesterOptions.map((name) => <option key={name} value={name} />)}
      </datalist>
    </>
  );
}
