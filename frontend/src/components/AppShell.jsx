import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useLogout, usePendingNotificationCount, useSession } from "../hooks/queries";
import { session } from "../lib/api";
import { IconButton, useRowMenuDismiss } from "../ui";
import { useCommandPalette } from "./CommandPalette";
import { pageAllowed, pages } from "../lib/pages";
import { usePermissions } from "../lib/permissions";
import { LogoutIcon, MoreIcon, SearchIcon } from "./icons";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

function initials(email) {
  return (email || "?").slice(0, 2).toUpperCase();
}

export default function AppShell() {
  useRowMenuDismiss();
  const { pathname } = useLocation();
  const { data: user } = useSession();
  const logout = useLogout();
  const palette = useCommandPalette();
  const { can } = usePermissions();
  const visiblePages = pages.filter((page) => pageAllowed(page, can));
  // messages waiting for approval, shown next to "Notificações"
  const pendingCount = usePendingNotificationCount({ enabled: can("NOTIFICATIONS_MANAGE") }).data ?? 0;
  const badges = { "/notificacoes": pendingCount };
  const badge = (to) => (badges[to] > 0
    ? <span className="nav-badge" aria-label={`${badges[to]} para revisar`}>{badges[to]}</span>
    : null);
  const current = pages.find((page) => pathname.startsWith(page.to))
    ?? { title: "Salva", subtitle: "" };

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
      {badge(to)}
    </NavLink>
  );
  const navLinks = visiblePages.map(linkFor);
  // phones: main pages as tabs, the rest under "Mais"
  // (when everything fits, e.g. a driver with only Termos, there is no "Mais" at all)
  const fitsAll = visiblePages.length <= 5;
  const primaryPages = visiblePages.filter((page) => fitsAll || !page.secondary);
  const secondaryPages = visiblePages.filter((page) => !fitsAll && page.secondary);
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
          <span className="sidebar-email" title={user?.email}>
            {user?.email || "…"}
            {user?.roleName && <small>{user.roleName}</small>}
          </span>
          <IconButton icon={LogoutIcon} label="Sair" ghost onClick={handleLogout} disabled={logout.isPending} />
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
              <IconButton icon={SearchIcon} label="Buscar" ghost onClick={palette.open} />
              <IconButton icon={LogoutIcon} label="Sair" ghost onClick={handleLogout} disabled={logout.isPending} />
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
                  <Icon /><span>{label}</span>{badge(to)}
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
