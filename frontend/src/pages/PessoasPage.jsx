import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DeleteIcon, EditIcon, MoreIcon, PowerIcon } from "../components/icons";
import { usePeople, useSavePerson, useTransportRequests, useUndoableDeletePerson, useUsers } from "../hooks/queries";
import { useClearFilters, useUrlState } from "../hooks/useUrlState";
import { documentWarning, formatDocument } from "../lib/documents";
import { formatDate, money } from "../lib/format";
import { activityByPerson, formatPhone, whatsappLink } from "../lib/people";
import {
  AnimatedNumber, EmptyState, Modal, SkeletonRows, Spinner, StatusTag, useDiscardGuard, useRowFlash, useToast
} from "../ui";
import { usePermissions } from "../lib/permissions";

const emptyForm = { id: null, name: "", document: "", email: "", phone: "", pixKey: "", notes: "", active: true };

const toForm = (p) => ({
  id: p.id,
  name: p.name ?? "",
  document: p.document ?? "",
  email: p.email ?? "",
  phone: p.phone ?? "",
  pixKey: p.pixKey ?? "",
  notes: p.notes ?? "",
  active: p.active !== false
});

const toPayload = (form) => ({
  name: form.name.trim(),
  document: form.document.trim(),
  email: form.email.trim(),
  phone: form.phone.trim(),
  pixKey: form.pixKey.trim(),
  notes: form.notes.trim(),
  active: form.active
});

const emptyActivity = { asRequester: 0, asTeam: 0, earned: 0, lastService: "" };

const filters = {
  ATIVOS: { label: "Ativos", test: (p) => p.active },
  SOLICITANTES: { label: "Requerentes", test: (p, a) => p.active && a.asRequester > 0 },
  EQUIPE: { label: "Equipe", test: (p, a) => p.active && a.asTeam > 0 },
  SEM_CONTATO: { label: "Sem telefone/email", test: (p) => p.active && !p.phone && !p.email },
  INATIVOS: { label: "Desativados", test: (p) => !p.active },
  ALL: { label: "Todos", test: () => true }
};

export default function PessoasPage() {
  const { can, canAny } = usePermissions();
  const canEdit = can("PEOPLE_EDIT");
  const toast = useToast();
  const peopleQuery = usePeople();
  // activity comes from the requests, only for users allowed to see them
  const requestsQuery = useTransportRequests({ enabled: canAny("REQUESTS_VIEW", "DASHBOARD_VIEW") });
  const people = peopleQuery.data ?? [];
  const saveMutation = useSavePerson();
  const removePerson = useUndoableDeletePerson();
  const discard = useDiscardGuard();
  const [flashId, flashRow] = useRowFlash();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useUrlState("q");
  const [filter, setFilter] = useUrlState("filtro", "ATIVOS");
  const clearFilters = useClearFilters();
  const hasFilters = Boolean(search) || filter !== "ATIVOS";

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [initialForm, setInitialForm] = useState(emptyForm);

  // logins are linked by email; only user managers can see them
  const usersQuery = useUsers({ enabled: can("USERS_MANAGE") });
  const loginByEmail = useMemo(
    () => new Map((usersQuery.data ?? []).map((u) => [u.email.toLowerCase(), u])),
    [usersQuery.data]
  );

  const activity = useMemo(() => activityByPerson(people, requestsQuery.data ?? []), [people, requestsQuery.data]);
  const activityOf = (p) => activity.get(p.id) || emptyActivity;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const test = (filters[filter] || filters.ATIVOS).test;
    return people.filter((p) => test(p, activity.get(p.id) || emptyActivity) && (!term
      || [p.name, p.document, p.email, p.phone, p.pixKey, p.notes].some((f) => (f || "").toLowerCase().includes(term))));
  }, [people, activity, search, filter]);

  const stats = useMemo(() => {
    const active = people.filter((p) => p.active);
    const of = (p) => activity.get(p.id) || emptyActivity;
    return {
      active: active.length,
      requesters: active.filter((p) => of(p).asRequester > 0).length,
      team: active.filter((p) => of(p).asTeam > 0).length,
      noContact: active.filter((p) => !p.phone && !p.email).length
    };
  }, [people, activity]);

  function openForm(next) {
    setForm(next);
    setInitialForm(next);
    setModalOpen(true);
  }

  const novoParam = searchParams.get("novo");
  const editarParam = searchParams.get("editar");
  useEffect(() => {
    if (!novoParam && !editarParam) return;
    if (editarParam && !peopleQuery.isSuccess) return;
    if (novoParam && canEdit) openForm(emptyForm);
    const person = editarParam && people.find((p) => String(p.id) === editarParam);
    if (person && canEdit) openForm(toForm(person));
    setSearchParams((params) => { params.delete("novo"); params.delete("editar"); return params; }, { replace: true });
  }, [novoParam, editarParam, peopleQuery.isSuccess]);

  function closeModal() {
    if (saveMutation.isPending) return;
    discard.guard(JSON.stringify(form) !== JSON.stringify(initialForm), () => setModalOpen(false));
  }

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  async function save(event) {
    event.preventDefault();
    try {
      const saved = await saveMutation.mutateAsync({ id: form.id, payload: toPayload(form) });
      setModalOpen(false);
      if (saved?.id) flashRow(saved.id);
      toast.success(form.id ? "Pessoa atualizada" : "Pessoa cadastrada");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function toggleActive(person) {
    try {
      await saveMutation.mutateAsync({ id: person.id, payload: { ...toPayload(toForm(person)), active: !person.active } });
      toast.success(person.active ? `${person.name} desativada: some das sugestões` : `${person.name} reativada`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  function remove(person) {
    removePerson(person, {
      toast,
      message: `${person.name} excluída`,
      errorMessage: "Falha ao excluir. A pessoa foi restaurada."
    });
  }

  const docWarning = documentWarning(form.document);
  const editing = form.id ? people.find((p) => p.id === form.id) : null;
  const editingActivity = editing ? activityOf(editing) : emptyActivity;
  const renamed = editing && form.name.trim() && form.name.trim() !== editing.name;

  return (
    <>
      <section className="toolbar">
        <input type="search" aria-label="Buscar" placeholder="Buscar por nome, documento, telefone, email ou Pix" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Filtro" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {Object.entries(filters).map(([key, f]) => <option key={key} value={key}>{f.label}</option>)}
        </select>
        {canEdit && <button className="btn btn-primary" type="button" onClick={() => openForm(emptyForm)}>+ Nova pessoa</button>}
      </section>

      {hasFilters && (
        <div className="filter-bar">
          <span>{filtered.length} de {people.length} pessoas</span>
          <button type="button" className="btn btn-sm" onClick={clearFilters}>Limpar filtros</button>
        </div>
      )}

      <section className="stats">
        <div className="stat"><span>Pessoas ativas</span><b><AnimatedNumber value={stats.active} /></b></div>
        <div className="stat"><span>Requerentes</span><b><AnimatedNumber value={stats.requesters} /></b></div>
        <div className="stat"><span>Na equipe</span><b><AnimatedNumber value={stats.team} /></b></div>
        <div className={`stat${stats.noContact ? " stat-warn" : ""}`}><span>Sem telefone/email</span><b><AnimatedNumber value={stats.noContact} /></b></div>
      </section>

      <section className="table-section">
        {peopleQuery.isPending && <SkeletonRows />}
        {peopleQuery.isError && (
          <div className="state-message error error-retry">
            <span>{peopleQuery.error.message}</span>
            <button type="button" className="btn btn-sm" onClick={() => peopleQuery.refetch()}>Tentar novamente</button>
          </div>
        )}
        {peopleQuery.isSuccess && !filtered.length && (
          hasFilters
            ? <EmptyState title="Ninguém para esses filtros" hint="Tente outros filtros ou limpe a busca." />
            : <EmptyState title="Nenhuma pessoa ainda" hint="Elas aparecem aqui ao salvar solicitações, ou com “+ Nova pessoa”." />
        )}
        {peopleQuery.isSuccess && filtered.length > 0 && (
          <table className="records-table people-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Contato</th>
                <th>Documento</th>
                <th>Pix</th>
                <th>Atuação</th>
                <th className="num">Recebido na equipe</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, i) => {
                const a = activityOf(p);
                const wa = whatsappLink(p.phone);
                const linked = a.asRequester + a.asTeam > 0;
                return (
                  <tr key={p.id} data-row-id={p.id} className={flashId === p.id ? "row-flash" : undefined} style={{ "--i": Math.min(i, 12) }}>
                    <td data-label="Nome" className="person-cell">
                      <strong>{p.name}</strong>
                      {!p.active && <StatusTag status="inactive" label="Desativada" tone="neutral" />}
                      {p.email && loginByEmail.has(p.email.toLowerCase()) && (
                        <StatusTag status="login" label={`Login · ${loginByEmail.get(p.email.toLowerCase()).roleName}`} tone="info" />
                      )}
                      {p.notes && <small>{p.notes}</small>}
                    </td>
                    <td data-label="Contato" className="contact-cell">
                      {p.phone && (wa
                        ? <a href={wa} target="_blank" rel="noreferrer" title="Abrir no WhatsApp">{formatPhone(p.phone)}</a>
                        : <span>{p.phone}</span>)}
                      {p.email && <a href={`mailto:${p.email}`}>{p.email}</a>}
                      {!p.phone && !p.email && <span className="muted">-</span>}
                    </td>
                    <td data-label="Documento">{p.document || "-"}</td>
                    <td data-label="Pix" className="pix-cell">{p.pixKey || "-"}</td>
                    <td data-label="Atuação" className="activity-cell">
                      {a.asRequester > 0 && (
                        <Link to={`/solicitacoes?q=${encodeURIComponent(p.name)}`}>{a.asRequester} solicitaç{a.asRequester === 1 ? "ão" : "ões"}</Link>
                      )}
                      {a.asTeam > 0 && (
                        <Link to={`/solicitacoes?member=${encodeURIComponent(p.name)}`}>{a.asTeam} serviço{a.asTeam === 1 ? "" : "s"} na equipe</Link>
                      )}
                      {a.lastService && <small>último em {formatDate(a.lastService)}</small>}
                      {!linked && <span className="muted">Sem registros</span>}
                    </td>
                    <td data-label="Recebido na equipe" className="num">{a.asTeam ? money(a.earned) : "-"}</td>
                    <td className="actions-cell">
                      {canEdit && (
                      <details className="row-menu">
                        <summary className="btn icon-btn menu-trigger" aria-label={`Mais ações para ${p.name}`} title="Mais ações">
                          <MoreIcon />
                        </summary>
                        <div className="row-menu-panel">
                          <button className="row-menu-item" type="button" onClick={() => openForm(toForm(p))}>
                            <EditIcon /><span>Editar</span>
                          </button>
                          <button className="row-menu-item" type="button" onClick={() => toggleActive(p)}>
                            <PowerIcon /><span>{p.active ? "Desativar" : "Reativar"}</span>
                          </button>
                          <button
                            className="row-menu-item danger-text"
                            type="button"
                            onClick={() => remove(p)}
                            disabled={linked}
                            title={linked ? "Tem solicitações: desative em vez de excluir" : undefined}
                          >
                            <DeleteIcon /><span>Excluir</span>
                          </button>
                        </div>
                      </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={modalOpen} onClose={closeModal}>
        <form className="editor-form" onSubmit={save}>
          <h2>{form.id ? "Editar pessoa" : "Nova pessoa"}</h2>

          <label>
            Nome
            <input value={form.name} onChange={(e) => updateForm("name", e.target.value)} maxLength={200} required />
            {renamed && (editingActivity.asRequester + editingActivity.asTeam) > 0 && (
              <small className="field-hint">
                O nome também será atualizado nas {editingActivity.asRequester + editingActivity.asTeam} linha(s) de solicitações desta pessoa.
              </small>
            )}
          </label>

          <div className="grid-2">
            <label>
              CPF/RG/CNPJ
              <input
                value={form.document}
                onChange={(e) => updateForm("document", e.target.value)}
                onBlur={(e) => updateForm("document", formatDocument(e.target.value))}
                maxLength={64}
                aria-invalid={docWarning ? "true" : undefined}
              />
              {docWarning && <small className="field-hint field-warn" role="alert">{docWarning}</small>}
            </label>
            <label>
              Telefone / WhatsApp
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => updateForm("phone", e.target.value)}
                onBlur={(e) => updateForm("phone", formatPhone(e.target.value))}
                maxLength={40}
                placeholder="(11) 98765-4321"
              />
            </label>
          </div>

          <div className="grid-2">
            <label>
              Email
              <input type="email" value={form.email} onChange={(e) => updateForm("email", e.target.value)} maxLength={255} />
            </label>
            <label>
              Chave Pix
              <input value={form.pixKey} onChange={(e) => updateForm("pixKey", e.target.value)} maxLength={200} placeholder="CPF, email, telefone ou aleatória" />
            </label>
          </div>

          <label>
            Observações
            <textarea rows={2} value={form.notes} onChange={(e) => updateForm("notes", e.target.value)} maxLength={1000} />
          </label>

          {form.id && (
            <label className="checkbox-label">
              <input type="checkbox" checked={form.active} onChange={(e) => updateForm("active", e.target.checked)} />
              Ativa (aparece nas sugestões das solicitações)
            </label>
          )}

          {(form.document || form.email) && (
            <small className="field-hint">Documento e email preenchem automaticamente as novas solicitações desta pessoa.</small>
          )}

          <div className="form-actions">
            <button type="button" className="btn" onClick={closeModal} disabled={saveMutation.isPending}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Spinner />}{saveMutation.isPending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </Modal>

      {discard.dialog}
    </>
  );
}
