// Permissions as the server defines them (Permission.java). The server enforces them on every
// request; the app uses them only to hide what the user could not open anyway.
import { useSession } from "../hooks/queries";

/** Grouped for the permission editors: each area has "Ver" and/or "Editar". */
export const permissionGroups = [
  { area: "Painel", hint: "Lucro, receita e indicadores do negócio", view: "DASHBOARD_VIEW" },
  { area: "Solicitações", hint: "Transportes, valores e equipe", view: "REQUESTS_VIEW", edit: "REQUESTS_EDIT" },
  { area: "Todas as solicitações", hint: "Sem isso, vê e edita só os transportes em que participa", edit: "REQUESTS_VIEW_ALL" },
  { area: "Valores e financeiro", hint: "Valores, pagamentos e resultados; sem isso vê só a própria parte", edit: "FINANCE_VIEW" },
  { area: "Despesas", view: "EXPENSES_VIEW", edit: "EXPENSES_EDIT" },
  { area: "Estoque", hint: "Medicamentos e lotes", view: "STOCK_VIEW", edit: "STOCK_EDIT" },
  { area: "Pessoas", hint: "Contatos, documentos e Pix", view: "PEOPLE_VIEW", edit: "PEOPLE_EDIT" },
  { area: "Status", hint: "Criar e organizar status", edit: "STATUSES_EDIT" },
  { area: "Termos", hint: "Gerar termos de autorização em PDF", edit: "AGREEMENTS_GENERATE" },
  { area: "Notas fiscais", hint: "Notas da equipe e dos clientes, arquivos PDF/XML", edit: "INVOICES_MANAGE", admin: true },
  { area: "Notificações", hint: "Revisar e aprovar mensagens antes do envio", edit: "NOTIFICATIONS_MANAGE", admin: true },
  { area: "Usuários e permissões", hint: "Aprovar acessos, perfis e permissões", edit: "USERS_MANAGE", admin: true },
  { area: "Backups", hint: "Ver e criar backups do banco", edit: "BACKUPS_MANAGE", admin: true },
  { area: "Importar planilha", hint: "Importar CSV de solicitações", edit: "IMPORT_SHEET", admin: true }
];

export const allPermissions = permissionGroups.flatMap((g) => [g.view, g.edit].filter(Boolean));

/** EDIT includes VIEW, as on the server. */
export const impliedView = Object.fromEntries(
  permissionGroups.filter((g) => g.view && g.edit).map((g) => [g.edit, g.view])
);

export function withImplied(list) {
  const set = new Set(list);
  list.forEach((p) => impliedView[p] && set.add(impliedView[p]));
  return set;
}

/** can("REQUESTS_EDIT") for the signed-in user. */
export function usePermissions() {
  const { data: me, isPending } = useSession();
  const granted = new Set(me?.permissions || []);
  return {
    ready: !isPending,
    me,
    can: (permission) => granted.has(permission),
    canAny: (...permissions) => permissions.some((p) => granted.has(p)),
    none: !isPending && granted.size === 0
  };
}
