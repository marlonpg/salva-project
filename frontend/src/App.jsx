import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import { session } from "./lib/api";
import { homeFor, pageAllowed, pages } from "./lib/pages";
import { usePermissions } from "./lib/permissions";
import AdminPage from "./pages/AdminPage";
import AgendaPage from "./pages/AgendaPage";
import DashboardPage from "./pages/DashboardPage";
import DespesasPage from "./pages/DespesasPage";
import EstoquePage from "./pages/EstoquePage";
import LoginPage from "./pages/LoginPage";
import NoAccessPage from "./pages/NoAccessPage";
import NotasFiscaisPage from "./pages/NotasFiscaisPage";
import NotificacoesPage from "./pages/NotificacoesPage";
import PessoasPage from "./pages/PessoasPage";
import SolicitacoesPage from "./pages/SolicitacoesPage";
import StatusesPage from "./pages/StatusesPage";
import TermosPage from "./pages/TermosPage";
import UsuariosPage from "./pages/UsuariosPage";
import { SkeletonRows } from "./ui";

const components = {
  "/agenda": AgendaPage,
  "/painel": DashboardPage,
  "/solicitacoes": SolicitacoesPage,
  "/despesas": DespesasPage,
  "/estoque": EstoquePage,
  "/pessoas": PessoasPage,
  "/termos": TermosPage,
  "/notas-fiscais": NotasFiscaisPage,
  "/notificacoes": NotificacoesPage,
  "/status": StatusesPage,
  "/usuarios": UsuariosPage,
  "/admin": AdminPage
};

/** Renders a page only with its permission; otherwise goes to the user's first allowed page. */
function Guarded({ page }) {
  const { ready, can } = usePermissions();
  if (!ready) return <SkeletonRows rows={3} />;
  if (!pageAllowed(page, can)) {
    const home = homeFor(can);
    return home ? <Navigate to={home} replace /> : <NoAccessPage />;
  }
  const Component = components[page.to];
  return <Component />;
}

function Home() {
  const { ready, can } = usePermissions();
  if (!ready) return <SkeletonRows rows={3} />;
  const home = homeFor(can);
  return home ? <Navigate to={home} replace /> : <NoAccessPage />;
}

/** Shows the login screen until there is a session; the app (and its API calls) mount only after. */
export default function App() {
  if (!session.token()) {
    return <LoginPage onSuccess={() => window.location.reload()} />;
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        {pages.map((page) => <Route key={page.to} path={page.to} element={<Guarded page={page} />} />)}
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
  );
}
