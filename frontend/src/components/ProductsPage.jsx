import { useState, useEffect } from "react";

export default function ProductsPage({ apiBase }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ id: "", name: "", description: "" });

  const token = localStorage.getItem("sessionToken");
  const adminApiBase = apiBase.replace("/transport-requests", "");

  useEffect(() => {
    loadProducts();
  }, []);

  async function loadProducts() {
    try {
      setLoading(true);
      setError("");
      const response = await fetch(`${adminApiBase}/api/admin/products`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error("Failed to load products");
      setProducts(await response.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveProduct() {
    if (!form.name.trim()) {
      alert("Product name is required");
      return;
    }

    try {
      const method = form.id ? "PUT" : "POST";
      const url = form.id
        ? `${adminApiBase}/api/admin/products/${form.id}`
        : `${adminApiBase}/api/admin/products`;

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: form.name,
          description: form.description,
        }),
      });

      if (!response.ok) throw new Error("Failed to save product");
      setModalOpen(false);
      await loadProducts();
    } catch (err) {
      alert(err.message);
    }
  }

  async function deleteProduct(id) {
    if (!confirm("Delete this product?")) return;

    try {
      const response = await fetch(`${adminApiBase}/api/admin/products/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error("Failed to delete product");
      await loadProducts();
    } catch (err) {
      alert(err.message);
    }
  }

  function openNewModal() {
    setForm({ id: "", name: "", description: "" });
    setModalOpen(true);
  }

  function openEditModal(product) {
    setForm({
      id: product.id,
      name: product.name,
      description: product.description,
    });
    setModalOpen(true);
  }

  return (
    <div className="admin-view">
      <div className="admin-topline">
        <div>
          <h2>Products</h2>
          <p className="admin-lede">Define permissions available in your system.</p>
        </div>
        <button className="admin-btn-new" onClick={openNewModal}>
          + New product
        </button>
      </div>

      {error && <div className="admin-error">{error}</div>}
      {loading && <div style={{ textAlign: "center", padding: "2rem" }}>Loading...</div>}

      {!loading && (
        <div className="admin-grid">
          {products.map((product) => (
            <div key={product.id} className="admin-product-card">
              <div className="admin-product-head">
                <div className="admin-product-icon">✦</div>
                <div className="admin-actions">
                  <button
                    className="admin-icon-btn"
                    onClick={() => openEditModal(product)}
                    title="Edit"
                  >
                    ✎
                  </button>
                  <button
                    className="admin-icon-btn danger"
                    onClick={() => deleteProduct(product.id)}
                    title="Delete"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <h4>{product.name}</h4>
              <p className="admin-desc">{product.description || "No description"}</p>
            </div>
          ))}
          <div className="admin-product-card new" onClick={openNewModal}>
            <div className="admin-plus">+</div>
            <div>New product</div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="admin-modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{form.id ? "Edit product" : "New product"}</h3>
            <p className="admin-modal-sub">A product is a named permission.</p>
            <div className="admin-field">
              <label>Product name</label>
              <input
                type="text"
                placeholder="e.g. Billing Manager"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label>Description</label>
              <textarea
                placeholder="What can users with this product do?"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="admin-modal-actions">
              <button className="admin-btn-ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="admin-btn-primary" onClick={saveProduct}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
