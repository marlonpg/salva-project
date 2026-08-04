import { useState } from "react";
import AdminDashboard from "./AdminDashboard";
import UsersPage from "./UsersPage";
import ProductsPage from "./ProductsPage";
import RolesPage from "./RolesPage";
import PermissionsPage from "./PermissionsPage";
import "./admin.css";

export default function AdminLayout({ apiBase, onLogout }) {
  const [activePage, setActivePage] = useState("dashboard");

  const nav = [
    { id: "dashboard", label: "Dashboard", icon: "◧" },
    { id: "products", label: "Products", icon: "✦" },
    { id: "roles", label: "Roles", icon: "◐" },
    { id: "users", label: "Users", icon: "◈" },
  ];

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-wordmark">
          <div className="admin-mark">A</div>
          <span>Admin</span>
        </div>
        <nav className="admin-nav">
          {nav.map((item) => (
            <a
              key={item.id}
              data-view={item.id}
              className={activePage === item.id ? "current" : ""}
              onClick={() => setActivePage(item.id)}
            >
              <span className="ico">{item.icon}</span>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="admin-user-section">
          <button className="admin-logout" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="admin-content">
        {activePage === "dashboard" && <AdminDashboard apiBase={apiBase} />}
        {activePage === "products" && <ProductsPage apiBase={apiBase} />}
        {activePage === "roles" && <RolesPage apiBase={apiBase} />}
        {activePage === "users" && <UsersPage apiBase={apiBase} />}
      </main>
    </div>
  );
}
