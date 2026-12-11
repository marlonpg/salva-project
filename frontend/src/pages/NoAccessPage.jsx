import { useSession } from "../hooks/queries";
import { Button, EmptyState } from "../ui";

/** Signed in, but no page is allowed yet (e.g. a new login on the default role). */
export default function NoAccessPage() {
  const { data: me, refetch, isFetching } = useSession();
  return (
    <section className="table-section no-access">
      <EmptyState
        title="Seu acesso ainda não foi liberado"
        hint={`Você entrou como ${me?.email ?? "…"}${me?.roleName ? ` (perfil ${me.roleName})` : ""}. Peça a um administrador para liberar as páginas que você precisa.`}
      />
      <Button onClick={() => refetch()} disabled={isFetching}>{isFetching ? "Verificando..." : "Verificar de novo"}</Button>
    </section>
  );
}
