import { useState, useEffect } from "react";

export default function UsersPage({ apiBase }) {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [form, setForm] = useState({ email: "", fullName: "", isActive: true });
  const [accessForm, setAccessForm] = useState({ userId: null, roleIds: [] });

  const token = localStorage.getItem("sessionToken");
  const adminApiBase = apiBase.replace("/transport-requests", "");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      setError("");
      const [usersRes, rolesRes] = await Promise.all([
        fetch(`${adminApiBase}/api/admin/users`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${adminApiBase}/api/admin/roles`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!usersRes.ok || !rolesRes.ok) throw new Error("Failed to load data");

      setUsers(await usersRes.json());
      setRoles(await rolesRes.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveUser() {
    if (!form.email.trim() || !form.fullName.trim()) {
      alert("Email and name are required");
      return;
    }

    try {
      const response = await fetch(`${adminApiBase}/api/admin/users`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: form.email,
          fullName: form.fullName,
          isActive: form.isActive,
        }),
      });

      if (!response.ok) throw new Error("Failed to save user");
      setModalOpen(false);
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  }

  async function deleteUser(id) {
    if (!confirm("Delete this user?")) return;

    try {
      const response = await fetch(`${adminApiBase}/api/admin/users/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error("Failed to delete user");
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  }

  async function saveAccess() {
    try {
      const response = await fetch(`${adminApiBase}/api/admin/users/${accessForm.userId}/roles`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          roleIds: accessForm.roleIds,
        }),
      });

      if (!response.ok) throw new Error("Failed to save access");
      setAccessModalOpen(false);
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  }

  function openNewModal() {
    setForm({ email: "", fullName: "", isActive: true });
    setModalOpen(true);
  }

  function openAccessModal(user) {
    setAccessForm({
      userId: user.id,
      roleIds: user.roles.map((r) => r.id),
    });
    setAccessModalOpen(true);
  }

  function toggleRole(roleId) {
    setAccessForm((prev) => {
      const isSelected = prev.roleIds.includes(roleId);
      return {
        ...prev,
        roleIds: isSelected
          ? prev.roleIds.filter((id) => id !== roleId)
          : [...prev.roleIds, roleId],
      };
    });
  }

  return (
    <div className="admin-view">
      <div className="admin-topline">
        <div>
          <h2>Users</h2>
          <p className="admin-lede">Create and manage admin users.</p>
        </div>
        <button className="admin-btn-new" onClick={openNewModal}>
          + New user
        </button>
      </div>

      {error && <div className="admin-error">{error}</div>}
      {loading && <div style={{ textAlign: "center", padding: "2rem" }}>Loading...</div>}

      {!loading && (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Roles</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.fullName}</strong>
                    <span style={{ display: "block", fontSize: "0.9rem", color: "#666" }}>
                      {user.email}
                    </span>
                  </td>
                  <td>
                    {user.roles.length > 0 ? (
                      user.roles.map((r) => <span key={r.id} className="admin-badge">{r.name}</span>)
                    ) : (
                      <span className="admin-badge empty">No roles</span>
                    )}
                  </td>
                  <td>
                    <span className="admin-status-badge">
                      {user.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button
                      className="admin-btn-small"
                      onClick={() => openAccessModal(user)}
                    >
                      Manage roles
                    </button>
                    <button
                      className="admin-btn-small danger"
                      onClick={() => deleteUser(user.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="admin-modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
            <h3>New user</h3>
            <p className="admin-modal-sub">Create a new admin user.</p>
            <div className="admin-field">
              <label>Email</label>
              <input
                type="email"
                placeholder="user@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label>Full name</label>
              <input
                type="text"
                placeholder="John Doe"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Active
              </label>
            </div>
            <div className="admin-modal-actions">
              <button className="admin-btn-ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="admin-btn-primary" onClick={saveUser}>
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {accessModalOpen && (
        <div className="admin-modal-backdrop" onClick={() => setAccessModalOpen(false)}>
          <div className="admin-modal lg" onClick={(e) => e.stopPropagation()}>
            <h3>Manage roles</h3>
            <p className="admin-modal-sub">Choose which roles this user has.</p>
            <div className="admin-checklist">
              {roles.length > 0 ? (
                roles.map((role) => (
                  <div key={role.id} className="admin-check-item">
                    <input
                      type="checkbox"
                      id={`role-${role.id}`}
                      checked={accessForm.roleIds.includes(role.id)}
                      onChange={() => toggleRole(role.id)}
                    />
                    <label htmlFor={`role-${role.id}`}>
                      <strong>{role.name}</strong>
                      <span>{role.products.length} product(s)</span>
                    </label>
                  </div>
                ))
              ) : (
                <p>No roles available. Create one first.</p>
              )}
            </div>
            <div className="admin-modal-actions">
              <button className="admin-btn-ghost" onClick={() => setAccessModalOpen(false)}>
                Cancel
              </button>
              <button className="admin-btn-primary" onClick={saveAccess}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
