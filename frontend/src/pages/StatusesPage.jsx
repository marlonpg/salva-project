import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownIcon, ArrowUpIcon, DeleteIcon, EditIcon, PowerIcon } from "../components/icons";
import { useDeleteStatus, useReorderStatuses, useSaveStatus } from "../hooks/queries";
import { kindHints, kindLabels, kindOptions, toneLabels, toneOptions, useStatusCatalog } from "../lib/statuses";
import {
  Button, ConfirmDialog, EmptyState, ErrorRetry, IconButton, Modal, RowMenu, RowMenuItem, SkeletonRows, StatusTag, useDiscardGuard, useToast
} from "../ui";

const emptyForm = { id: null, label: "", kind: "OPEN", tone: "info", active: true, aliasesText: "" };

function toForm(status) {
  return {
    id: status.id,
    label: status.label,
    kind: status.kind,
    tone: status.tone,
    active: status.active,
    aliasesText: (status.importAliases || []).join("\n")
  };
}

function toPayload(form) {
  return {
    label: form.label.trim(),
    kind: form.kind,
    tone: form.tone,
    active: form.active,
    importAliases: form.aliasesText.split("\n").map((s) => s.trim()).filter(Boolean)
  };
}

export default function StatusesPage() {
  const toast = useToast();
  const { list, query } = useStatusCatalog();
  const saveMutation = useSaveStatus();
  const deleteMutation = useDeleteStatus();
  const reorderMutation = useReorderStatuses();

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [initialForm, setInitialForm] = useState(emptyForm);
  const discard = useDiscardGuard();
  const [pendingDelete, setPendingDelete] = useState(null);

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const editing = form.id ? list.find((s) => s.id === form.id) : null;

  function openForm(next) {
    setForm(next);
    setInitialForm(next);
    setModalOpen(true);
  }

  const openNew = () => openForm(emptyForm);
  const openEdit = (status) => openForm(toForm(status));

  function closeModal() {
    if (saveMutation.isPending) return;
    discard.guard(JSON.stringify(form) !== JSON.stringify(initialForm), () => setModalOpen(false));
  }

  async function save(event) {
    event.preventDefault();
    try {
      await saveMutation.mutateAsync({ id: form.id, payload: toPayload(form) });
      setModalOpen(false);
      toast.success(form.id ? "Status atualizado" : `Status “${form.label.trim()}” criado`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function toggleActive(status) {
    try {
      await saveMutation.mutateAsync({ id: status.id, payload: toPayload({ ...toForm(status), active: !status.active }) });
      toast.success(status.active ? `“${status.label}” desativado` : `“${status.label}” reativado`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function move(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const ids = list.map((s) => s.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await reorderMutation.mutateAsync(ids);
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function confirmDelete() {
    try {
      await deleteMutation.mutateAsync(pendingDelete.id);
      toast.success(`Status “${pendingDelete.label}” excluído`);
      setPendingDelete(null);
    } catch (error) {
      toast.error(error.message);
      setPendingDelete(null);
    }
  }

  return (
    <>
      <section className="toolbar status-toolbar">
        <p className="page-hint">
          Os status das solicitações. O <b>tipo</b> diz ao sistema o que o status significa (é ele que alimenta o Painel);
          nome, cor e ordem ficam a critério da equipe. O primeiro status ativo da lista é o padrão para novas solicitações.
        </p>
        <Button variant="primary" onClick={openNew}>+ Novo status</Button>
      </section>

      <section className="table-section">
        {query.isPending && <SkeletonRows rows={4} />}
        <ErrorRetry query={query} />
        {query.isSuccess && !list.length && (
          <EmptyState title="Nenhum status cadastrado" hint="Crie o primeiro com “+ Novo status”." />
        )}
        {query.isSuccess && list.length > 0 && (
          <table className="records-table status-table">
            <thead>
              <tr>
                <th>Ordem</th>
                <th>Status</th>
                <th>Tipo</th>
                <th>Valores na planilha</th>
                <th>Em uso</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {list.map((status, i) => (
                <tr key={status.id} className={status.active ? "" : "row-inactive"} style={{ "--i": Math.min(i, 12) }}>
                  <td data-label="Ordem" className="order-cell">
                    <IconButton icon={ArrowUpIcon} label={`Subir ${status.label}`} ghost onClick={() => move(i, -1)} disabled={i === 0 || reorderMutation.isPending} />
                    <IconButton icon={ArrowDownIcon} label={`Descer ${status.label}`} ghost onClick={() => move(i, 1)} disabled={i === list.length - 1 || reorderMutation.isPending} />
                  </td>
                  <td data-label="Status">
                    <StatusTag status={status.code} label={status.label} tone={status.tone} />
                    {!status.active && <span className="inactive-note">desativado</span>}
                  </td>
                  <td data-label="Tipo">{kindLabels[status.kind] || status.kind}</td>
                  <td data-label="Planilha">
                    {status.importAliases?.length
                      ? <span className="alias-list">{status.importAliases.map((a) => <code key={a}>{a}</code>)}</span>
                      : <span className="muted">-</span>}
                  </td>
                  <td data-label="Em uso" className="num">
                    {status.usageCount > 0
                      ? <Link to={`/solicitacoes?status=${encodeURIComponent(status.code)}`}>{status.usageCount}</Link>
                      : <span className="muted">0</span>}
                  </td>
                  <td className="actions-cell">
                    <RowMenu label={status.label}>
                        <RowMenuItem icon={EditIcon} onClick={() => openEdit(status)}>Editar</RowMenuItem>
                        <RowMenuItem icon={PowerIcon} onClick={() => toggleActive(status)}>{status.active ? "Desativar" : "Reativar"}</RowMenuItem>
                        <RowMenuItem icon={DeleteIcon} danger onClick={() => setPendingDelete(status)} disabled={status.usageCount > 0} title={status.usageCount > 0 ? "Em uso: desative em vez de excluir" : undefined}>Excluir</RowMenuItem>
                      </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={modalOpen} onClose={closeModal}>
        <form className="editor-form" onSubmit={save}>
          <h2>{form.id ? "Editar status" : "Novo status"}</h2>

          <label>
            Nome
            <input value={form.label} onChange={(e) => updateForm("label", e.target.value)} maxLength={100} required
              placeholder="Ex.: Aguardando NF do tutor" />
          </label>

          <fieldset className="choice-group">
            <legend>Tipo</legend>
            {kindOptions.map((kind) => (
              <label key={kind} className={`choice-card${form.kind === kind ? " selected" : ""}`}>
                <input type="radio" name="kind" value={kind} checked={form.kind === kind} onChange={() => updateForm("kind", kind)} />
                <span>
                  <b>{kindLabels[kind]}</b>
                  <small>{kindHints[kind]}</small>
                </span>
              </label>
            ))}
          </fieldset>

          <fieldset className="choice-group tone-group">
            <legend>Cor</legend>
            {toneOptions.map((tone) => (
              <label key={tone} className={`tone-choice${form.tone === tone ? " selected" : ""}`}>
                <input type="radio" name="tone" value={tone} checked={form.tone === tone} onChange={() => updateForm("tone", tone)} />
                <span className={`tag tag-${tone}`}>{toneLabels[tone]}</span>
              </label>
            ))}
          </fieldset>

          <label>
            Valores na planilha (opcional)
            <textarea
              rows={3}
              value={form.aliasesText}
              onChange={(e) => updateForm("aliasesText", e.target.value)}
              placeholder={"Um por linha, como aparece na coluna CONCLUIDO?\nEx.: NF (tutor)"}
            />
            <small className="field-hint">Ao importar o CSV, linhas com esses valores recebem este status.</small>
          </label>

          <label className="checkbox-label">
            <input type="checkbox" checked={form.active} onChange={(e) => updateForm("active", e.target.checked)} />
            Ativo (aparece ao criar ou editar solicitações)
          </label>

          {editing?.usageCount > 0 && (
            <p className="field-hint">
              Usado por {editing.usageCount} solicitação(ões). Mudanças de nome, cor e tipo valem para todas elas.
            </p>
          )}

          <div className="form-actions">
            <span className="form-result">
              Prévia <StatusTag status="preview" label={form.label.trim() || "Nome do status"} tone={form.tone} />
            </span>
            <Button onClick={closeModal} disabled={saveMutation.isPending}>Cancelar</Button>
            <Button variant="primary" type="submit" busy={saveMutation.isPending} busyLabel="Salvando...">Salvar</Button>
          </div>
        </form>
      </Modal>

      {discard.dialog}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Excluir “${pendingDelete?.label ?? ""}”?`}
        message="O status deixa de existir. Esta ação não pode ser desfeita."
        busy={deleteMutation.isPending}
        onConfirm={confirmDelete}
        onCancel={() => !deleteMutation.isPending && setPendingDelete(null)}
      />
    </>
  );
}
