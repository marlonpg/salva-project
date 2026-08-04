import { useState, useEffect } from "react";

export default function AdminDashboard({ apiBase }) {
  const [stats, setStats] = useState({
    users: 0,
    roles: 0,
    products: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const token = localStorage.getItem("sessionToken");
  const adminApiBase = apiBase.replace("/transport-requests", "");

  useEffect(() => {
    loadStats();
  }, []);

  async function loadStats() {
    try {
      setLoading(true);
      setError("");

      const [usersRes, rolesRes, productsRes] = await Promise.all([
        fetch(`${adminApiBase}/api/admin/users`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${adminApiBase}/api/admin/roles`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${adminApiBase}/api/admin/products`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!usersRes.ok || !rolesRes.ok || !productsRes.ok) {
        throw new Error("Failed to load stats");
      }

      const users = await usersRes.json();
      const roles = await rolesRes.json();
      const products = await productsRes.json();

      setStats({
        users: users.length,
        roles: roles.length,
        products: products.length,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-view">
      <div className="admin-topline">
        <div>
          <h2>Dashboard</h2>
          <p className="admin-lede">System overview and management.</p>
        </div>
      </div>

      {error && <div className="admin-error">{error}</div>}
      {loading && <div style={{ textAlign: "center", padding: "2rem" }}>Loading...</div>}

      {!loading && (
        <div className="admin-cards">
          <div className="admin-card">
            <div className="admin-card-label">Admin Users</div>
            <div className="admin-card-value">{stats.users}</div>
            <div className="admin-card-desc">Registered administrators</div>
          </div>
          <div className="admin-card">
            <div className="admin-card-label">Roles</div>
            <div className="admin-card-value">{stats.roles}</div>
            <div className="admin-card-desc">Bundle products together</div>
          </div>
          <div className="admin-card">
            <div className="admin-card-label">Products</div>
            <div className="admin-card-value">{stats.products}</div>
            <div className="admin-card-desc">Permission building blocks</div>
          </div>
        </div>
      )}
    </div>
  );
}
