import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useLogout, useSession } from "../hooks/queries";
import { session } from "../lib/api";
import { useRowMenuDismiss } from "../ui";
import { useCommandPalette } from "./CommandPalette";
import { DashboardIcon, LogoutIcon, MoreIcon, PeopleIcon, PillIcon, RouteIcon, SearchIcon, ShieldIcon, TagIcon, WalletIcon } from "./icons";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const pages = [
  { to: "/painel", label: "Painel", icon: DashboardIcon,
    title: "Painel", subtitle: "Como o negócio está indo neste mês." },
  { to: "/solicitacoes", label: "Solicitações", icon: RouteIcon,
    title: "Solicitações de Transporte", subtitle: "Acompanhe, edite e revise solicitações." },
  { to: "/despesas", label: "Despesas", icon: WalletIcon,
    title: "Despesas", subtitle: "Gerencie todas as despesas do negócio." },
  { to: "/estoque", label: "Estoque", icon: PillIcon,
    title: "Estoque de medicamentos", subtitle: "Lotes, validades e onde cada medicamento foi usado." },
  { to: "/pessoas", label: "Pessoas", icon: PeopleIcon, secondary: true,
    title: "Pessoas", subtitle: "Requerentes e equipe: contatos, Pix e histórico." },
  { to: "/status", label: "Status", icon: TagIcon, secondary: true,
    title: "Status", subtitle: "Crie e organize os status das solicitações." },
  { to: "/admin", label: "Admin", icon: ShieldIcon, adminOnly: true, secondary: true,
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
  const palette = useCommandPalette();
  const visiblePages = pages.filter((page) => !page.adminOnly || user?.admin);
  const current = pages.find((page) => pathname.startsWith(page.to)) ?? pages[0];

  async function handleLogout() {
    // end the session server-side too, not just in this browser
    await logout.mutateAsync().catch(() => {});
    session.clear();
    window.location.assign("/");
  }

  const linkFor = ({ to, label, icon: Icon }) => (
    <NavLink key={to} to={to} className="nav-link">
      <Icon />
      <span>{label}</span>
    </NavLink>
  );
  const navLinks = visiblePages.map(linkFor);
  // phones: main pages as tabs, the rest under "Mais"
  const primaryPages = visiblePages.filter((page) => !page.secondary);
  const secondaryPages = visiblePages.filter((page) => page.secondary);
  const secondaryActive = secondaryPages.some((page) => pathname.startsWith(page.to));

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">S</span>
          <span className="brand-name">Salva</span>
        </div>
        <button type="button" className="search-trigger" onClick={palette.open}>
          <SearchIcon />
          <span>Buscar…</span>
          <kbd>{isMac ? "⌘" : "Ctrl"} K</kbd>
        </button>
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
            <div className="hero-actions mobile-only">
              <button className="btn icon-btn btn-ghost" title="Buscar" aria-label="Buscar" onClick={palette.open}>
                <SearchIcon />
              </button>
              <button className="btn icon-btn btn-ghost" title="Sair" aria-label="Sair" onClick={handleLogout} disabled={logout.isPending}>
                <LogoutIcon />
              </button>
            </div>
          </div>
        </header>

        {/* key on pathname replays the page entrance animation on navigation */}
        <div className="page-view" key={pathname}>
          <Outlet />
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Principal">
        {primaryPages.map(linkFor)}
        {secondaryPages.length > 0 && (
          <details className="row-menu nav-more" key={pathname}>
            <summary className={`nav-link${secondaryActive ? " active" : ""}`}>
              <MoreIcon />
              <span>Mais</span>
            </summary>
            <div className="row-menu-panel nav-more-panel">
              {secondaryPages.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} className="row-menu-item">
                  <Icon /><span>{label}</span>
                </NavLink>
              ))}
            </div>
          </details>
        )}
      </nav>
      {palette.element}
    </div>
  );
}
