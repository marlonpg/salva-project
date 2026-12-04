import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useLogout, useSession } from "../hooks/queries";
import { session } from "../lib/api";
import { useRowMenuDismiss } from "../ui";

const pageInfo = {
  "/solicitacoes": {
    title: "Solicitações de Transporte",
    subtitle: "Acompanhe, edite e revise solicitações no desktop e no celular."
  },
  "/despesas": { title: "Despesas", subtitle: "Gerencie todas as despesas do negócio." },
  "/admin": { title: "Admin", subtitle: "Gerencie solicitações de acesso." }
};

export default function AppShell() {
  useRowMenuDismiss();
  const { pathname } = useLocation();
  const { data: user } = useSession();
  const logout = useLogout();
  const info = pageInfo[pathname] ?? pageInfo["/solicitacoes"];

  async function handleLogout() {
    // end the session server-side too, not just in this browser
    await logout.mutateAsync().catch(() => {});
    session.clear();
    window.location.assign("/");
  }

  return (
    <main className="app-shell">
      <header className="hero">
        <div className="hero-top">
          <div>
            <h1>{info.title}</h1>
            <p>{info.subtitle}</p>
          </div>
          <button className="btn btn-sm user-chip" title="Sair" onClick={handleLogout} disabled={logout.isPending}>
            <span>{user?.email || "…"}</span>
            <strong>Sair</strong>
          </button>
        </div>
        <nav className="tab-nav">
          <NavLink to="/solicitacoes">Solicitações</NavLink>
          <NavLink to="/despesas">Despesas</NavLink>
          {user?.admin && <NavLink to="/admin">Admin</NavLink>}
        </nav>
      </header>

      {/* key on pathname replays the page entrance animation on navigation */}
      <div className="page-view" key={pathname}>
        <Outlet />
      </div>
    </main>
  );
}
