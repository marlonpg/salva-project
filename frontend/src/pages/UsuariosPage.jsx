import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PermissionGrid from "../components/PermissionGrid";
import { DeleteIcon, EditIcon, MoreIcon } from "../components/icons";
import {
  useDeleteRole, useLinkUserPerson, usePeople, useRoles, useSaveRole, useSaveUser, useSession, useUsers
} from "../hooks/queries";
import { useUrlState } from "../hooks/useUrlState";
import { formatDate } from "../lib/format";
import { allPermissions, permissionGroups, withImplied } from "../lib/permissions";
import { ConfirmDialog, EmptyState, Modal, SkeletonRows, Spinner, StatusTag, useDiscardGuard, useToast } from "../ui";

/** "Solicitações (editar), Estoque (ver)" */
function summarize(permissions) {
  const set = new Set(permissions);
  const parts = permissionGroups.flatMap((g) => {
    if (g.edit && set.has(g.edit)) return [g.view ? `${g.area} (editar)` : g.area];
    if (g.view && set.has(g.view)) return [`${g.area} (ver)`];
    return [];
  });
  return parts.length ? parts.join(", ") : "Nenhuma página";
}

/* ================================================================ users */

function UserEditor({ user, roles, people, onClose }) {
  const toast = useToast();
  const discard = useDiscardGuard();
  const saveUser = useSaveUser();
  const linkPerson = useLinkUserPerson();
  const initial = useMemo(() => ({
    roleId: String(user.roleId),
    active: user.active,
    overrides: { ...(user.overrides || {}) },
    personId: user.personId ? String(user.personId) : ""
  }), [user]);
  const [form, setForm] = useState(initial);
  const busy = saveUser.isPending || linkPerson.isPending;

  const role = roles.find((r) => String(r.id) === form.roleId);
  const roleSet = new Set(role?.permissions || []);
  const locked = user.serverAdmin || role?.systemRole;
  const isOn = (p) => (locked ? true : p in form.overrides ? form.overrides[p] : roleSet.has(p));
  const customized = (p) => !locked && p in form.overrides;
  const customCount = locked ? 0 : Object.keys(form.overrides).length;

  function toggle(permission, value) {
    setForm((current) => {
      const overrides = { ...current.overrides };
      // equal to the role = not an exception any more
      if (value === roleSet.has(permission)) delete overrides[permission];
      else overrides[permission] = value;
      return { ...current, overrides };
    });
  }

  // a different role starts clean: exceptions were relative to the old one
  const changeRole = (roleId) => setForm((current) => ({ ...current, roleId, overrides: {} }));

  const effective = locked
    ? allPermissions
    : [...withImplied(allPermissions.filter(isOn))];
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  async function save(event) {
    event.preventDefault();
    try {
      await saveUser.mutateAsync({
        id: user.id,
        payload: { roleId: Number(form.roleId), active: form.active, overrides: form.overrides }
      });
      if (form.personId && form.personId !== initial.personId) {
        await linkPerson.mutateAsync({ id: user.id, personId: Number(form.personId) });
      }
      toast.success(`Acesso de ${user.email} atualizado`);
      onClose();
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <Modal open onClose={() => !busy && discard.guard(dirty, onClose)} className="modal-wide">
      <form className="editor-form" onSubmit={save}>
        <h2>{user.email}</h2>
        {user.serverAdmin && (
          <p className="field-hint">
            Administrador definido nas configurações do servidor: sempre tem todas as permissões e não pode ser desativado aqui.
          </p>
        )}

        <div className="grid-2">
          <label>
            Perfil
            <select value={form.roleId} onChange={(e) => changeRole(e.target.value)} disabled={user.serverAdmin}>
              {roles.map((r) => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
            </select>
            {role?.description && <small className="field-hint">{role.description}</small>}
          </label>
          <label>
            Pessoa vinculada
            <select value={form.personId} onChange={(e) => setForm((c) => ({ ...c, personId: e.target.value }))}>
              {!form.personId && <option value="">Nenhuma</option>}
              {people.map((p) => <option key={p.id} value={String(p.id)}>{p.name}{p.email && p.email.toLowerCase() !== user.email ? ` (${p.email})` : ""}</option>)}
            </select>
            <small className="field-hint">
              {form.personId !== initial.personId
                ? "Essa pessoa passa a usar o email deste login."
                : "Ligada pelo email: a pessoa com o mesmo email deste login."}
            </small>
          </label>
        </div>

        <div className="perm-header">
          <h3>Permissões</h3>
          {customCount > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => setForm((c) => ({ ...c, overrides: {} }))}>
              Voltar ao perfil ({customCount} personalizaç{customCount === 1 ? "ão" : "ões"})
            </button>
          )}
        </div>
        {locked
          ? <p className="field-hint">O perfil Admin tem todas as permissões.</p>
          : <p className="field-hint">Marcadas pelo perfil {role?.name}. O que você mudar aqui vale só para este usuário (●).</p>}
        <PermissionGrid isOn={isOn} onToggle={toggle} disabled={locked} customized={customized} />
        <small className="field-hint">Pode acessar: {summarize(effective)}</small>

        {!user.serverAdmin && (
          <label className="checkbox-label">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm((c) => ({ ...c, active: e.target.checked }))} />
            Acesso ativo (desmarcar desconecta este usuário na hora)
          </label>
        )}

        <div className="form-actions">
          <button type="button" className="btn" onClick={() => discard.guard(dirty, onClose)} disabled={busy}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
            {busy && <Spinner />}{busy ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
      {discard.dialog}
    </Modal>
  );
}

function UsersTab() {
  const usersQuery = useUsers();
  const rolesQuery = useRoles();
  const { data: people = [] } = usePeople();
  const { data: me } = useSession();
  const [editingId, setEditingId] = useState(null);
  const users = usersQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  const editing = users.find((u) => u.id === editingId);

  if (usersQuery.isPending || rolesQuery.isPending) return <SkeletonRows rows={4} />;
  if (usersQuery.isError) return <div className="state-message error">{usersQuery.error.message}</div>;

  return (
    <>
      <p className="tab-intro">
        Cada login usa as permissões do seu perfil; ajustes individuais ficam marcados como personalizados.
        Novos logins aprovados em <Link to="/admin">Admin</Link> entram com o perfil padrão ({roles.find((r) => r.defaultRole)?.name ?? "-"}).
      </p>
      {!users.length ? (
        <EmptyState title="Nenhum login ainda" hint="Aprove pedidos de acesso na página Admin." />
      ) : (
        <table className="records-table users-table">
          <thead>
            <tr>
              <th>Login</th>
              <th>Pessoa</th>
              <th>Perfil</th>
              <th>Pode acessar</th>
              <th>Último acesso</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u, i) => {
              const custom = Object.keys(u.overrides || {}).length;
              return (
                <tr key={u.id} style={{ "--i": Math.min(i, 12) }} className={u.active ? undefined : "row-inactive"}>
                  <td data-label="Login" className="person-cell">
                    <strong>{u.email}</strong>
                    {u.email === me?.email && <small>você</small>}
                    {!u.active && <StatusTag status="inactive" label="Desativado" tone="neutral" />}
                  </td>
                  <td data-label="Pessoa">
                    {u.personId ? <Link to={`/pessoas?editar=${u.personId}&filtro=ALL`}>{u.personName}</Link> : "-"}
                  </td>
                  <td data-label="Perfil">
                    <StatusTag status="role" label={u.roleName} tone={u.serverAdmin || u.roleName === "Admin" ? "info" : "neutral"} />
                    {custom > 0 && <small className="perm-custom-note">+{custom} personalizaç{custom === 1 ? "ão" : "ões"}</small>}
                  </td>
                  <td data-label="Pode acessar" className="summary-cell">{summarize(u.permissions)}</td>
                  <td data-label="Último acesso">{u.lastLoginAt ? formatDate(u.lastLoginAt) : "nunca"}</td>
                  <td className="actions-cell">
                    <button type="button" className="btn btn-sm" onClick={() => setEditingId(u.id)}>
                      <EditIcon /> Editar
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {editing && (
        <UserEditor key={editing.id} user={editing} roles={roles} people={people} onClose={() => setEditingId(null)} />
      )}
    </>
  );
}

/* ================================================================ roles */

const emptyRole = { id: null, name: "", description: "", defaultRole: false, permissions: [] };

function RoleEditor({ role, onClose }) {
  const toast = useToast();
  const discard = useDiscardGuard();
  const saveRole = useSaveRole();
  const initial = useMemo(() => ({
    name: role.name, description: role.description || "", defaultRole: Boolean(role.defaultRole), permissions: [...role.permissions]
  }), [role]);
  const [form, setForm] = useState(initial);
  const locked = role.systemRole;
  const set = new Set(form.permissions);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  function toggle(permission, value) {
    setForm((current) => {
      const next = new Set(current.permissions);
      if (value) next.add(permission);
      else next.delete(permission);
      return { ...current, permissions: allPermissions.filter((p) => next.has(p)) };
    });
  }

  async function save(event) {
    event.preventDefault();
    try {
      await saveRole.mutateAsync({ id: role.id, payload: form });
      toast.success(role.id ? `Perfil ${form.name} atualizado` : `Perfil ${form.name} criado`);
      onClose();
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <Modal open onClose={() => !saveRole.isPending && discard.guard(dirty, onClose)} className="modal-wide">
      <form className="editor-form" onSubmit={save}>
        <h2>{locked ? role.name : role.id ? "Editar perfil" : "Novo perfil"}</h2>
        {locked ? (
          <p className="field-hint">O perfil Admin sempre tem todas as permissões e não pode ser alterado.</p>
        ) : (
          <>
            <div className="grid-2">
              <label>
                Nome
                <input value={form.name} onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))} maxLength={80} required />
              </label>
              <label>
                Descrição
                <input value={form.description} onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))} maxLength={300} />
              </label>
            </div>
            {role.id && role.userCount > 0 && (
              <small className="field-hint">Mudanças valem na hora para os {role.userCount} usuário(s) deste perfil (exceto as personalizações de cada um).</small>
            )}
          </>
        )}

        <PermissionGrid isOn={(p) => locked || set.has(p)} onToggle={toggle} disabled={locked} />

        {!locked && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.defaultRole}
              disabled={initial.defaultRole}
              onChange={(e) => setForm((c) => ({ ...c, defaultRole: e.target.checked }))}
            />
            Perfil padrão para novos logins{initial.defaultRole ? " (para trocar, marque outro perfil como padrão)" : ""}
          </label>
        )}

        <div className="form-actions">
          <button type="button" className="btn" onClick={() => discard.guard(dirty, onClose)} disabled={saveRole.isPending}>
            {locked ? "Fechar" : "Cancelar"}
          </button>
          {!locked && (
            <button type="submit" className="btn btn-primary" disabled={saveRole.isPending || !dirty}>
              {saveRole.isPending && <Spinner />}{saveRole.isPending ? "Salvando..." : "Salvar"}
            </button>
          )}
        </div>
      </form>
      {discard.dialog}
    </Modal>
  );
}

function RolesTab() {
  const toast = useToast();
  const rolesQuery = useRoles();
  const deleteRole = useDeleteRole();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const roles = rolesQuery.data ?? [];

  async function confirmDelete() {
    try {
      await deleteRole.mutateAsync(deleting.id);
      toast.success(`Perfil ${deleting.name} excluído`);
      setDeleting(null);
    } catch (error) {
      toast.error(error.message);
      setDeleting(null);
    }
  }

  if (rolesQuery.isPending) return <SkeletonRows rows={4} />;
  if (rolesQuery.isError) return <div className="state-message error">{rolesQuery.error.message}</div>;

  return (
    <>
      <div className="tab-toolbar">
        <p className="tab-intro">Perfis são modelos de permissões. Mudar um perfil muda todos os usuários dele.</p>
        <button type="button" className="btn btn-primary" onClick={() => setEditing(emptyRole)}>+ Novo perfil</button>
      </div>
      <table className="records-table roles-table">
        <thead>
          <tr>
            <th>Perfil</th>
            <th>Pode acessar</th>
            <th className="num">Usuários</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {roles.map((r, i) => (
            <tr key={r.id} style={{ "--i": Math.min(i, 12) }}>
              <td data-label="Perfil" className="person-cell">
                <strong>{r.name}</strong>
                {r.systemRole && <StatusTag status="admin" label="Sistema" tone="info" />}
                {r.defaultRole && <StatusTag status="default" label="Padrão" tone="ok" />}
                {r.description && <small>{r.description}</small>}
              </td>
              <td data-label="Pode acessar" className="summary-cell">{r.systemRole ? "Tudo" : summarize(r.permissions)}</td>
              <td data-label="Usuários" className="num">{r.userCount}</td>
              <td className="actions-cell">
                <details className="row-menu">
                  <summary className="btn icon-btn menu-trigger" aria-label={`Mais ações para ${r.name}`} title="Mais ações">
                    <MoreIcon />
                  </summary>
                  <div className="row-menu-panel">
                    <button className="row-menu-item" type="button" onClick={() => setEditing(r)}>
                      <EditIcon /><span>{r.systemRole ? "Ver" : "Editar"}</span>
                    </button>
                    {!r.systemRole && (
                      <button
                        className="row-menu-item danger-text"
                        type="button"
                        onClick={() => setDeleting(r)}
                        disabled={r.userCount > 0 || r.defaultRole}
                        title={r.userCount > 0 ? "Tem usuários" : r.defaultRole ? "É o perfil padrão" : undefined}
                      >
                        <DeleteIcon /><span>Excluir</span>
                      </button>
                    )}
                  </div>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editing && <RoleEditor key={editing.id ?? "new"} role={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Excluir o perfil ${deleting?.name ?? ""}?`}
        message="Nenhum usuário usa este perfil."
        busy={deleteRole.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

/* ================================================================ page */

export default function UsuariosPage() {
  const [tab, setTab] = useUrlState("aba", "usuarios");
  return (
    <>
      <div className="segmented page-tabs" role="tablist" aria-label="Usuários e perfis">
        <button type="button" role="tab" aria-selected={tab === "usuarios"} className={tab === "usuarios" ? "active" : ""} onClick={() => setTab("usuarios")}>Usuários</button>
        <button type="button" role="tab" aria-selected={tab === "perfis"} className={tab === "perfis" ? "active" : ""} onClick={() => setTab("perfis")}>Perfis</button>
      </div>
      <section className="table-section">
        {tab === "perfis" ? <RolesTab /> : <UsersTab />}
      </section>
    </>
  );
}
