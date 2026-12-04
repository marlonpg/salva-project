import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useLogout, useSession } from "../hooks/queries";
import { session } from "../lib/api";
import { useRowMenuDismiss } from "../ui";
import { DashboardIcon, LogoutIcon, RouteIcon, ShieldIcon, TagIcon, WalletIcon } from "./icons";

const pages = [
  { to: "/painel", label: "Painel", icon: DashboardIcon,
    title: "Painel", subtitle: "Como o negócio está indo neste mês." },
  { to: "/solicitacoes", label: "Solicitações", icon: RouteIcon,
    title: "Solicitações de Transporte", subtitle: "Acompanhe, edite e revise solicitações." },
  { to: "/despesas", label: "Despesas", icon: WalletIcon,
    title: "Despesas", subtitle: "Gerencie todas as despesas do negócio." },
  { to: "/status", label: "Status", icon: TagIcon,
    title: "Status", subtitle: "Crie e organize os status das solicitações." },
  { to: "/admin", label: "Admin", icon: ShieldIcon, adminOnly: true,
    title: "Admin", subtitle: "Acessos e backups do sistema." }
];

function initials(email) {
  return (email || "?").slice(0, 2).toUpperCase();
}

export default function AppShell() {
  useRowMenuDismiss();
  const { pathname } = useLocation();
  const { data: user } = useSession();
  const logout = useLogout();
  const visiblePages = pages.filter((page) => !page.adminOnly || user?.admin);
  const current = pages.find((page) => pathname.startsWith(page.to)) ?? pages[0];

  async function handleLogout() {
    // end the session server-side too, not just in this browser
    await logout.mutateAsync().catch(() => {});
    session.clear();
    window.location.assign("/");
  }

  const navLinks = visiblePages.map(({ to, label, icon: Icon }) => (
    <NavLink key={to} to={to} className="nav-link">
      <Icon />
      <span>{label}</span>
    </NavLink>
  ));

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">S</span>
          <span className="brand-name">Salva</span>
        </div>
        <nav className="sidebar-nav" aria-label="Principal">{navLinks}</nav>
        <div className="sidebar-user">
          <span className="avatar" aria-hidden="true">{initials(user?.email)}</span>
          <span className="sidebar-email" title={user?.email}>{user?.email || "…"}</span>
          <button className="btn icon-btn btn-ghost" title="Sair" aria-label="Sair" onClick={handleLogout} disabled={logout.isPending}>
            <LogoutIcon />
          </button>
        </div>
      </aside>

      <main className="app-shell">
        <header className="hero">
          <div className="hero-top">
            <div>
              <h1>{current.title}</h1>
              <p>{current.subtitle}</p>
            </div>
            <button className="btn icon-btn btn-ghost mobile-only" title="Sair" aria-label="Sair" onClick={handleLogout} disabled={logout.isPending}>
              <LogoutIcon />
            </button>
          </div>
        </header>

        {/* key on pathname replays the page entrance animation on navigation */}
        <div className="page-view" key={pathname}>
          <Outlet />
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Principal">{navLinks}</nav>
    </div>
  );
}
