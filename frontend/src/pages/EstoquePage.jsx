import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DeleteIcon, EditIcon, MoreIcon } from "../components/icons";
import { useMedications, useSaveMedication, useUndoableDeleteMedication } from "../hooks/queries";
import { useClearFilters, useUrlState } from "../hooks/useUrlState";
import { formatDate } from "../lib/format";
import { expiryInfo, formatQty, unitOptions } from "../lib/medications";
import {
  AnimatedNumber, EmptyState, Modal, SkeletonRows, Spinner, StatusTag, useDiscardGuard, useRowFlash, useToast
} from "../ui";
import { usePermissions } from "../lib/permissions";

const emptyForm = {
  id: null,
  name: "",
  laboratory: "",
  batchNumber: "",
  expiryDate: "",
  quantity: "",
  unit: "un",
  purchaseDate: "",
  purchasePlace: ""
};

function toForm(med) {
  return {
    id: med.id,
    name: med.name ?? "",
    laboratory: med.laboratory ?? "",
    batchNumber: med.batchNumber ?? "",
    expiryDate: med.expiryDate ?? "",
    quantity: med.quantity ?? "",
    unit: med.unit ?? "un",
    purchaseDate: med.purchaseDate ?? "",
    purchasePlace: med.purchasePlace ?? ""
  };
}

function toPayload(form) {
  return {
    name: form.name.trim(),
    laboratory: form.laboratory.trim(),
    batchNumber: form.batchNumber.trim(),
    expiryDate: form.expiryDate || null,
    quantity: Number(form.quantity),
    unit: form.unit,
    purchaseDate: form.purchaseDate || null,
    purchasePlace: form.purchasePlace.trim()
  };
}

const filters = {
  ALL: { label: "Todos", test: () => true },
  DISPONIVEL: { label: "Com estoque", test: (m) => Number(m.availableQuantity) > 0 },
  VENCENDO: { label: "Vencidos ou vencendo", test: (m) => ["expired", "soon"].includes(expiryInfo(m.expiryDate).state) },
  ESGOTADO: { label: "Esgotados", test: (m) => Number(m.availableQuantity) <= 0 }
};

export default function EstoquePage() {
  const canEdit = usePermissions().can("STOCK_EDIT");
  const toast = useToast();
  const medicationsQuery = useMedications();
  const medications = medicationsQuery.data ?? [];
  const saveMutation = useSaveMedication();
  const removeMedication = useUndoableDeleteMedication();
  const discard = useDiscardGuard();
  const [flashId, flashRow] = useRowFlash();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useUrlState("q");
  const [filter, setFilter] = useUrlState("filtro", "ALL");
  const clearFilters = useClearFilters();
  const hasFilters = Boolean(search) || filter !== "ALL";

  const [expanded, setExpanded] = useState(() => new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [initialForm, setInitialForm] = useState(emptyForm);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const test = (filters[filter] || filters.ALL).test;
    return medications.filter((m) => test(m) && (!term
      || [m.name, m.laboratory, m.batchNumber, m.purchasePlace].some((f) => (f || "").toLowerCase().includes(term))));
  }, [medications, search, filter]);

  const stats = useMemo(() => ({
    count: medications.length,
    expiring: medications.filter((m) => expiryInfo(m.expiryDate).state === "soon" && Number(m.availableQuantity) > 0).length,
    expired: medications.filter((m) => expiryInfo(m.expiryDate).state === "expired" && Number(m.availableQuantity) > 0).length,
    empty: medications.filter((m) => Number(m.availableQuantity) <= 0).length
  }), [medications]);

  const suggestions = useMemo(() => {
    const unique = (field) => [...new Set(medications.map((m) => (m[field] || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    return { names: unique("name"), labs: unique("laboratory"), places: unique("purchasePlace") };
  }, [medications]);

  function openForm(next) {
    setForm(next);
    setInitialForm(next);
    setModalOpen(true);
  }

  const novoParam = searchParams.get("novo");
  useEffect(() => {
    if (!novoParam) return;
    if (canEdit) openForm(emptyForm);
    setSearchParams((params) => { params.delete("novo"); return params; }, { replace: true });
  }, [novoParam]);

  function closeModal() {
    if (saveMutation.isPending) return;
    discard.guard(JSON.stringify(form) !== JSON.stringify(initialForm), () => setModalOpen(false));
  }

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  // Picking a name already in stock pre-fills its lab and unit (a new batch of the same product).
  function updateName(name) {
    const known = medications.find((m) => m.name.toLowerCase() === name.trim().toLowerCase());
    setForm((current) => ({
      ...current,
      name,
      laboratory: current.laboratory || known?.laboratory || "",
      unit: known && current.unit === "un" ? known.unit : current.unit
    }));
  }

  async function save(event) {
    event.preventDefault();
    try {
      const saved = await saveMutation.mutateAsync({ id: form.id, payload: toPayload(form) });
      setModalOpen(false);
      if (saved?.id) flashRow(saved.id);
      toast.success(form.id ? "Medicamento atualizado" : "Medicamento adicionado ao estoque");
    } catch (error) {
      toast.error(error.message);
    }
  }

  function remove(med) {
    removeMedication(med, {
      toast,
      message: `“${med.name}” removido do estoque`,
      errorMessage: "Falha ao excluir medicamento. Ele foi restaurado."
    });
  }

  function toggleExpanded(id) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const editing = form.id ? medications.find((m) => m.id === form.id) : null;

  return (
    <>
      <section className="toolbar">
        <input type="search" aria-label="Buscar" placeholder="Buscar por nome, laboratório, lote ou local" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Filtro" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {Object.entries(filters).map(([key, f]) => <option key={key} value={key}>{f.label}</option>)}
        </select>
        {canEdit && <button className="btn btn-primary" type="button" onClick={() => openForm(emptyForm)}>+ Novo medicamento</button>}
      </section>

      {hasFilters && (
        <div className="filter-bar">
          <span>{filtered.length} de {medications.length} medicamentos</span>
          <button type="button" className="btn btn-sm" onClick={clearFilters}>Limpar filtros</button>
        </div>
      )}

      <section className="stats">
        <div className="stat"><span>Itens no estoque</span><b><AnimatedNumber value={stats.count} /></b></div>
        <div className="stat stat-warn"><span>Vencendo em 30 dias</span><b><AnimatedNumber value={stats.expiring} /></b></div>
        <div className="stat stat-warn"><span>Vencidos (com sobra)</span><b><AnimatedNumber value={stats.expired} /></b></div>
        <div className="stat"><span>Esgotados</span><b><AnimatedNumber value={stats.empty} /></b></div>
      </section>

      <section className="table-section">
        {medicationsQuery.isPending && <SkeletonRows />}
        {medicationsQuery.isError && (
          <div className="state-message error error-retry">
            <span>{medicationsQuery.error.message}</span>
            <button type="button" className="btn btn-sm" onClick={() => medicationsQuery.refetch()}>Tentar novamente</button>
          </div>
        )}
        {medicationsQuery.isSuccess && !filtered.length && (
          hasFilters
            ? <EmptyState title="Nenhum medicamento para esses filtros" hint="Tente outros filtros ou limpe a busca." />
            : <EmptyState title="Estoque vazio" hint="Cadastre o primeiro com “+ Novo medicamento”." />
        )}
        {medicationsQuery.isSuccess && filtered.length > 0 && (
          <table className="records-table stock-table">
            <thead>
              <tr>
                <th>Medicamento</th>
                <th>Lote</th>
                <th>Validade</th>
                <th className="num">Comprado</th>
                <th className="num">Usado</th>
                <th className="num">Disponível</th>
                <th>Compra</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((med, i) => {
                const expiry = expiryInfo(med.expiryDate);
                const available = Number(med.availableQuantity);
                const usedPct = Number(med.quantity) > 0 ? Math.min(100, (Number(med.usedQuantity) / Number(med.quantity)) * 100) : 100;
                const isOpen = expanded.has(med.id);
                return (
                  <Fragment key={med.id}>
                    <tr data-row-id={med.id} className={flashId === med.id ? "row-flash" : undefined} style={{ "--i": Math.min(i, 12) }}>
                      <td data-label="Medicamento" className="med-name-cell">
                        <strong>{med.name}</strong>
                        <span>{med.laboratory || "Laboratório não informado"}</span>
                      </td>
                      <td data-label="Lote">{med.batchNumber || "-"}</td>
                      <td data-label="Validade">
                        <div className="expiry-cell">
                          <span>{med.expiryDate ? formatDate(med.expiryDate) : "-"}</span>
                          {expiry.state !== "ok" && expiry.state !== "none" && (
                            <StatusTag status={expiry.state} label={expiry.label} tone={expiry.tone} />
                          )}
                        </div>
                      </td>
                      <td data-label="Comprado" className="num">{formatQty(med.quantity, med.unit)}</td>
                      <td data-label="Usado" className="num">{formatQty(med.usedQuantity, med.unit)}</td>
                      <td data-label="Disponível" className="num">
                        <div className="stock-level">
                          <b className={available <= 0 ? "stock-empty" : undefined}>{formatQty(available, med.unit)}</b>
                          <span className="stock-bar" aria-hidden="true"><i style={{ width: `${100 - usedPct}%` }} /></span>
                        </div>
                      </td>
                      <td data-label="Compra" className="purchase-cell">
                        <span>{med.purchaseDate ? formatDate(med.purchaseDate) : "-"}</span>
                        {med.purchasePlace && <small>{med.purchasePlace}</small>}
                      </td>
                      <td className="actions-cell">
                        {canEdit && (
                        <details className="row-menu">
                          <summary className="btn icon-btn menu-trigger" aria-label={`Mais ações para ${med.name}`} title="Mais ações">
                            <MoreIcon />
                          </summary>
                          <div className="row-menu-panel">
                            <button className="row-menu-item" type="button" onClick={() => openForm(toForm(med))}>
                              <EditIcon /><span>Editar</span>
                            </button>
                            <button
                              className="row-menu-item danger-text"
                              type="button"
                              onClick={() => remove(med)}
                              disabled={med.usages.length > 0}
                              title={med.usages.length > 0 ? "Usado em transportes: não pode ser excluído" : undefined}
                            >
                              <DeleteIcon /><span>Excluir</span>
                            </button>
                          </div>
                        </details>
                        )}
                      </td>
                    </tr>
                    <tr className="usage-row">
                      <td colSpan={8}>
                        {med.usages.length ? (
                          <>
                            <button type="button" className="usage-toggle" aria-expanded={isOpen} onClick={() => toggleExpanded(med.id)}>
                              <span className="usage-caret" aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
                              Usado em {med.usages.length} transporte{med.usages.length === 1 ? "" : "s"}
                            </button>
                            {isOpen && (
                              <ul className="usage-list">
                                {med.usages.map((u) => (
                                  <li key={`${u.requestId}-${u.quantity}`}>
                                    <Link to={`/solicitacoes?editar=${u.requestId}`}>
                                      <span className="usage-date">{formatDate(u.serviceDate)}</span>
                                      <span className="usage-desc">{u.description}<small>{u.requester}</small></span>
                                      <span className="usage-qty">{formatQty(u.quantity, med.unit)}</span>
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </>
                        ) : (
                          <span className="usage-none">Ainda não usado em nenhum transporte</span>
                        )}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={modalOpen} onClose={closeModal}>
        <form className="editor-form" onSubmit={save}>
          <h2>{form.id ? "Editar medicamento" : "Novo medicamento"}</h2>

          <label>
            Nome
            <input value={form.name} list="med-names" autoComplete="off" onChange={(e) => updateName(e.target.value)} maxLength={200} required />
          </label>

          <div className="grid-2">
            <label>
              Laboratório
              <input value={form.laboratory} list="med-labs" autoComplete="off" onChange={(e) => updateForm("laboratory", e.target.value)} maxLength={200} />
            </label>
            <label>
              Lote
              <input value={form.batchNumber} onChange={(e) => updateForm("batchNumber", e.target.value)} maxLength={100} />
            </label>
          </div>

          <div className="grid-2">
            <label>
              Validade
              <input type="date" value={form.expiryDate} onChange={(e) => updateForm("expiryDate", e.target.value)} />
              {form.expiryDate && expiryInfo(form.expiryDate).state !== "ok" && (
                <small className="field-hint field-warn">{expiryInfo(form.expiryDate).label}</small>
              )}
            </label>
            <div className="qty-unit">
              <label>
                Quantidade comprada
                <input type="number" inputMode="decimal" min="0" step="0.01" value={form.quantity} onChange={(e) => updateForm("quantity", e.target.value)} required />
              </label>
              <label>
                Unidade
                <select value={form.unit} onChange={(e) => updateForm("unit", e.target.value)}>
                  {unitOptions.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </label>
            </div>
          </div>
          {editing && Number(editing.usedQuantity) > 0 && (
            <small className="field-hint">
              Já foram usados {formatQty(editing.usedQuantity, editing.unit)} em transportes; a quantidade não pode ficar abaixo disso.
            </small>
          )}

          <div className="grid-2">
            <label>
              Data da compra
              <input type="date" value={form.purchaseDate} onChange={(e) => updateForm("purchaseDate", e.target.value)} />
            </label>
            <label>
              Local da compra
              <input value={form.purchasePlace} list="med-places" autoComplete="off" onChange={(e) => updateForm("purchasePlace", e.target.value)} maxLength={200} />
            </label>
          </div>

          <div className="form-actions">
            <button type="button" className="btn" onClick={closeModal} disabled={saveMutation.isPending}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Spinner />}{saveMutation.isPending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </Modal>

      {discard.dialog}

      <datalist id="med-names">{suggestions.names.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="med-labs">{suggestions.labs.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="med-places">{suggestions.places.map((v) => <option key={v} value={v} />)}</datalist>
    </>
  );
}
