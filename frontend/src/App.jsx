import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import { useSession } from "./hooks/queries";
import { session } from "./lib/api";
import AdminPage from "./pages/AdminPage";
import DashboardPage from "./pages/DashboardPage";
import DespesasPage from "./pages/DespesasPage";
import EstoquePage from "./pages/EstoquePage";
import LoginPage from "./pages/LoginPage";
import PessoasPage from "./pages/PessoasPage";
import SolicitacoesPage from "./pages/SolicitacoesPage";
import StatusesPage from "./pages/StatusesPage";
import { SkeletonRows } from "./ui";

/** Admin-only routes: wait for the session, then send non-admins back to the main page. */
function RequireAdmin({ children }) {
  const { data: user, isPending } = useSession();
  if (isPending) return <SkeletonRows rows={3} />;
  return user?.admin ? children : <Navigate to="/solicitacoes" replace />;
}

/** Shows the login screen until there is a session; the app (and its API calls) mount only after. */
export default function App() {
  if (!session.token()) {
    return <LoginPage onSuccess={() => window.location.reload()} />;
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/painel" element={<DashboardPage />} />
        <Route path="/solicitacoes" element={<SolicitacoesPage />} />
        <Route path="/despesas" element={<DespesasPage />} />
        <Route path="/estoque" element={<EstoquePage />} />
        <Route path="/pessoas" element={<PessoasPage />} />
        <Route path="/status" element={<StatusesPage />} />
        <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
        <Route path="*" element={<Navigate to="/painel" replace />} />
      </Route>
    </Routes>
  );
}
