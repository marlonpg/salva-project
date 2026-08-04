import { useState, useEffect } from "react";

export default function RolesPage({ apiBase }) {
  const [roles, setRoles] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ id: "", name: "", description: "", productIds: [] });

  const token = localStorage.getItem("sessionToken");
  const adminApiBase = apiBase.replace("/transport-requests", "");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      setError("");
      const [rolesRes, productsRes] = await Promise.all([
        fetch(`${adminApiBase}/api/admin/roles`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${adminApiBase}/api/admin/products`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!rolesRes.ok || !productsRes.ok) throw new Error("Failed to load data");

      setRoles(await rolesRes.json());
      setProducts(await productsRes.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveRole() {
    if (!form.name.trim()) {
      alert("Role name is required");
      return;
    }

    try {
      const method = form.id ? "PUT" : "POST";
      const url = form.id
        ? `${adminApiBase}/api/admin/roles/${form.id}`
        : `${adminApiBase}/api/admin/roles`;

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          productIds: form.productIds,
        }),
      });

      if (!response.ok) throw new Error("Failed to save role");
      setModalOpen(false);
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  }

  async function deleteRole(id) {
    if (!confirm("Delete this role?")) return;

    try {
      const response = await fetch(`${adminApiBase}/api/admin/roles/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error("Failed to delete role");
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  }

  function openNewModal() {
    setForm({ id: "", name: "", description: "", productIds: [] });
    setModalOpen(true);
  }

  function openEditModal(role) {
    setForm({
      id: role.id,
      name: role.name,
      description: role.description,
      productIds: role.products.map((p) => p.id),
    });
    setModalOpen(true);
  }

  function toggleProduct(productId) {
    setForm((prev) => {
      const isSelected = prev.productIds.includes(productId);
      return {
        ...prev,
        productIds: isSelected
          ? prev.productIds.filter((id) => id !== productId)
          : [...prev.productIds, productId],
      };
    });
  }

  return (
    <div className="admin-view">
      <div className="admin-topline">
        <div>
          <h2>Roles</h2>
          <p className="admin-lede">Bundle products into roles, then assign to users.</p>
        </div>
        <button className="admin-btn-new" onClick={openNewModal}>
          + New role
        </button>
      </div>

      {error && <div className="admin-error">{error}</div>}
      {loading && <div style={{ textAlign: "center", padding: "2rem" }}>Loading...</div>}

      {!loading && (
        <div className="admin-grid">
          {roles.map((role) => (
            <div key={role.id} className="admin-product-card">
              <div className="admin-product-head">
                <div className="admin-product-icon">◐</div>
                <div className="admin-actions">
                  <button
                    className="admin-icon-btn"
                    onClick={() => openEditModal(role)}
                    title="Edit"
                  >
                    ✎
                  </button>
                  <button
                    className="admin-icon-btn danger"
                    onClick={() => deleteRole(role.id)}
                    title="Delete"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <h4>{role.name}</h4>
              <p className="admin-desc">{role.description || "No description"}</p>
              <div className="admin-badges">
                {role.products.length > 0 ? (
                  role.products.map((p) => (
                    <span key={p.id} className="admin-badge">
                      {p.name}
                    </span>
                  ))
                ) : (
                  <span className="admin-badge empty">No products</span>
                )}
              </div>
            </div>
          ))}
          <div className="admin-product-card new" onClick={openNewModal}>
            <div className="admin-plus">+</div>
            <div>New role</div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="admin-modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="admin-modal lg" onClick={(e) => e.stopPropagation()}>
            <h3>{form.id ? "Edit role" : "New role"}</h3>
            <p className="admin-modal-sub">A role bundles one or more products.</p>
            <div className="admin-field">
              <label>Role name</label>
              <input
                type="text"
                placeholder="e.g. Manager"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label>Description</label>
              <textarea
                placeholder="Who is this role for, and what can they do?"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label>Products included</label>
              <div className="admin-checklist">
                {products.length > 0 ? (
                  products.map((product) => (
                    <div key={product.id} className="admin-check-item">
                      <input
                        type="checkbox"
                        id={`prod-${product.id}`}
                        checked={form.productIds.includes(product.id)}
                        onChange={() => toggleProduct(product.id)}
                      />
                      <label htmlFor={`prod-${product.id}`}>{product.name}</label>
                    </div>
                  ))
                ) : (
                  <p>No products available. Create one first.</p>
                )}
              </div>
            </div>
            <div className="admin-modal-actions">
              <button className="admin-btn-ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="admin-btn-primary" onClick={saveRole}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
