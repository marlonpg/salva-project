// The app's pages and the permission(s) each needs (any one is enough; none listed = everyone). Used by the menu,
// the route guards and the Ctrl+K palette, so they always agree.
import {
  BellIcon, CalendarIcon, DashboardIcon, DocumentIcon, KeyIcon, PeopleIcon, PillIcon, ReceiptIcon, RouteIcon, ShieldIcon, TagIcon, WalletIcon
} from "../components/icons";

export const pages = [
  // no perms: every signed-in user has an Agenda (the server filters what each one sees)
  { to: "/agenda", label: "Agenda", icon: CalendarIcon, perms: null,
    title: "Agenda", subtitle: "Os transportes por dia." },
  { to: "/painel", label: "Painel", icon: DashboardIcon, perms: ["DASHBOARD_VIEW"],
    title: "Painel", subtitle: "Como o negócio está indo neste mês." },
  { to: "/solicitacoes", label: "Solicitações", icon: RouteIcon, perms: ["REQUESTS_VIEW"],
    title: "Solicitações de transporte", subtitle: "Acompanhe, edite e revise solicitações." },
  { to: "/despesas", label: "Despesas", icon: WalletIcon, perms: ["EXPENSES_VIEW"],
    title: "Despesas", subtitle: "Gerencie todas as despesas do negócio." },
  { to: "/estoque", label: "Estoque", icon: PillIcon, perms: ["STOCK_VIEW"],
    title: "Estoque de medicamentos", subtitle: "Lotes, validades e onde cada medicamento foi usado." },
  { to: "/pessoas", label: "Pessoas", icon: PeopleIcon, perms: ["PEOPLE_VIEW"], secondary: true,
    title: "Pessoas", subtitle: "Requerentes e equipe: contatos, Pix e histórico." },
  { to: "/termos", label: "Termos", icon: DocumentIcon, perms: ["AGREEMENTS_GENERATE"], secondary: true,
    title: "Termos", subtitle: "Preencha e gere o termo de autorização em PDF para assinatura." },
  { to: "/notas-fiscais", label: "Notas fiscais", icon: ReceiptIcon, perms: ["INVOICES_MANAGE"], secondary: true,
    title: "Notas fiscais", subtitle: "Notas da equipe a receber e notas dos clientes a emitir." },
  { to: "/notificacoes", label: "Notificações", icon: BellIcon, perms: ["NOTIFICATIONS_MANAGE"], secondary: true,
    title: "Notificações", subtitle: "Mensagens preparadas pelo sistema: revise, aprove ou descarte." },
  { to: "/status", label: "Status", icon: TagIcon, perms: ["STATUSES_EDIT"], secondary: true,
    title: "Status", subtitle: "Crie e organize os status das solicitações." },
  { to: "/usuarios", label: "Usuários", icon: KeyIcon, perms: ["USERS_MANAGE"], secondary: true,
    title: "Usuários e permissões", subtitle: "Quem acessa o sistema e o que cada um pode fazer." },
  { to: "/admin", label: "Admin", icon: ShieldIcon, perms: ["USERS_MANAGE", "BACKUPS_MANAGE"], secondary: true,
    title: "Admin", subtitle: "Pedidos de acesso e backups do sistema." }
];

export const pageAllowed = (page, can) => !page.perms || page.perms.some(can);

/** First page this user may open (where "/" and blocked pages lead), or null. */
export const homeFor = (can) => pages.find((page) => pageAllowed(page, can))?.to ?? null;
