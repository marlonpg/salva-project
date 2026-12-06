import { useMemo } from "react";
import { Link } from "react-router-dom";
import MonthlyChart from "../components/MonthlyChart";
import { useExpenses, useLoginRequests, useMedications, useSession, useTransportRequests } from "../hooks/queries";
import { expiryInfo } from "../lib/medications";
import { usePermissions } from "../lib/permissions";
import { useUrlState } from "../hooks/useUrlState";
import {
  currentMonthKey, monthKey, monthLabel, monthRange, openBalance, percentChange, shiftMonth, summarizeMonth
} from "../lib/finance";
import { money } from "../lib/format";
import { kindFilter, useStatusCatalog } from "../lib/statuses";
import { AnimatedNumber, SkeletonRows } from "../ui";

/** ▲/▼ change vs the previous month. Never color alone: arrow + sign + text label. */
function Delta({ current, previous, invert = false }) {
  const change = percentChange(current, previous);
  if (change === null || !Number.isFinite(change)) {
    return <span className="delta delta-flat">sem base no mês anterior</span>;
  }
  if (Math.abs(change) < 0.005) return <span className="delta delta-flat">= igual ao mês anterior</span>;
  const up = change > 0;
  const good = invert ? !up : up;
  return (
    <span className={`delta ${good ? "delta-good" : "delta-bad"}`}>
      {up ? "▲" : "▼"} {Math.abs(change * 100).toFixed(0)}% vs mês anterior
    </span>
  );
}

function Kpi({ label, value, format = money, children, tone }) {
  return (
    <div className={`stat kpi${tone ? ` kpi-${tone}` : ""}`}>
      <span>{label}</span>
      <b><AnimatedNumber value={value} format={format} /></b>
      {children}
    </div>
  );
}

export default function DashboardPage() {
  const { data: user } = useSession();
  const requestsQuery = useTransportRequests();
  const expensesQuery = useExpenses();
  const { can } = usePermissions();
  const loginRequestsQuery = useLoginRequests({ enabled: can("USERS_MANAGE") });
  const { kind: statusKind } = useStatusCatalog();
  const medicationsQuery = useMedications();
  const [selected, setSelected] = useUrlState("mes", currentMonthKey());

  const requests = requestsQuery.data ?? [];
  const expenses = expensesQuery.data ?? [];

  const current = useMemo(() => summarizeMonth(requests, expenses, selected), [requests, expenses, selected]);
  const previous = useMemo(() => summarizeMonth(requests, expenses, shiftMonth(selected, -1)), [requests, expenses, selected]);
  const chartMonths = useMemo(
    () => Array.from({ length: 12 }, (_, i) => summarizeMonth(requests, expenses, shiftMonth(selected, i - 11))),
    [requests, expenses, selected]
  );

  // Open items across ALL months - what needs someone's action now.
  const attention = useMemo(() => {
    const sumAmount = (list, field) => list.reduce((s, item) => s + Number(item[field] || 0), 0);
    const ofKind = (kind) => requests.filter((r) => statusKind(r.status) === kind);
    const paymentPending = ofKind("PAYMENT_PENDING");
    const nfPending = ofKind("NF_PENDING");
    const otherOpen = ofKind("OPEN");
    const unpaidExpenses = expenses.filter((e) => !e.pago);
    const pendingAccess = (loginRequestsQuery.data ?? []).filter((r) => r.status === "PENDING");
    // only batches that still have something left matter
    const expiringMeds = (medicationsQuery.data ?? []).filter((m) =>
      Number(m.availableQuantity) > 0 && ["expired", "soon"].includes(expiryInfo(m.expiryDate).state));
    return [
      // what is still open: value minus payments already registered
      { key: "pay", label: "Pagamentos a receber", count: paymentPending.length,
        amount: paymentPending.reduce((s, r) => s + openBalance(r), 0),
        to: `/solicitacoes?status=${kindFilter("PAYMENT_PENDING")}`, tone: "warn" },
      { key: "nf", label: "Notas fiscais pendentes", count: nfPending.length, amount: sumAmount(nfPending, "amount"),
        to: `/solicitacoes?status=${kindFilter("NF_PENDING")}`, tone: "warn" },
      { key: "open", label: "Outros em aberto", count: otherOpen.length, amount: sumAmount(otherOpen, "amount"),
        to: `/solicitacoes?status=${kindFilter("OPEN")}`, tone: "info" },
      { key: "exp", label: "Despesas a pagar", count: unpaidExpenses.length, amount: sumAmount(unpaidExpenses, "valor"),
        to: "/despesas?pago=NAO", tone: "warn" },
      { key: "meds", label: "Medicamentos vencidos ou vencendo", count: expiringMeds.length,
        to: "/estoque?filtro=VENCENDO", tone: "warn" },
      ...(can("USERS_MANAGE")
        ? [{ key: "access", label: "Pedidos de acesso", count: pendingAccess.length, to: "/admin", tone: "info" }]
        : [])
    ];
  }, [requests, expenses, loginRequestsQuery.data, medicationsQuery.data, can, statusKind]);
  const openItems = attention.filter((item) => item.count > 0);

  const teamPayouts = useMemo(() => {
    const totals = new Map();
    requests
      .filter((r) => monthKey(r.serviceDate) === selected)
      .forEach((r) => (r.team || []).forEach((member) => {
        const name = (member.personName || "").trim();
        if (name) totals.set(name, (totals.get(name) || 0) + Number(member.amount || 0));
      }));
    return [...totals.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  }, [requests, selected]);
  const maxPayout = teamPayouts[0]?.amount || 1;
  const range = monthRange(selected);

  if (requestsQuery.isPending || expensesQuery.isPending) {
    return <div className="table-section"><SkeletonRows rows={5} /></div>;
  }

  if (requestsQuery.isError || expensesQuery.isError) {
    const failed = requestsQuery.isError ? requestsQuery : expensesQuery;
    return (
      <div className="state-message error error-retry">
        <span>{failed.error.message}</span>
        <button type="button" className="btn btn-sm" onClick={() => { requestsQuery.refetch(); expensesQuery.refetch(); }}>
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <>
      <section className="month-nav" aria-label="Mês selecionado">
        <button type="button" className="btn icon-btn" aria-label="Mês anterior" onClick={() => setSelected(shiftMonth(selected, -1))}>‹</button>
        <h2>{monthLabel(selected)}</h2>
        <button type="button" className="btn icon-btn" aria-label="Próximo mês" onClick={() => setSelected(shiftMonth(selected, 1))}>›</button>
        {selected !== currentMonthKey() && (
          <button type="button" className="btn btn-sm" onClick={() => setSelected(currentMonthKey())}>Este mês</button>
        )}
      </section>

      <section className="kpi-grid">
        <Kpi label="Lucro líquido" value={current.net} tone="hero">
          <Delta current={current.net} previous={previous.net} />
          <small className="kpi-note">
            {current.margin === null ? "sem receita no mês" : `margem de ${(current.margin * 100).toFixed(0)}% sobre a receita`}
          </small>
        </Kpi>
        <Kpi label="Receita" value={current.revenue}>
          <Delta current={current.revenue} previous={previous.revenue} />
        </Kpi>
        <Kpi label="Serviços realizados" value={current.count} format={(v) => Math.round(v)}>
          <Delta current={current.count} previous={previous.count} />
        </Kpi>
        <Kpi label="Despesas do negócio" value={current.expenses}>
          <Delta current={current.expenses} previous={previous.expenses} invert />
        </Kpi>
      </section>

      <section className="breakdown" aria-label="Da receita ao lucro">
        <div><span>Receita</span><b>{money(current.revenue)}</b></div>
        <div><span>− Equipe</span><b>{money(current.team)}</b></div>
        <div><span>− Impostos</span><b>{money(current.tax)}</b></div>
        <div><span>− Custos extras</span><b>{money(current.extra)}</b></div>
        <div><span>− Despesas</span><b>{money(current.expenses)}</b></div>
        <div className="breakdown-total"><span>= Lucro líquido</span><b>{money(current.net)}</b></div>
      </section>

      <section className="dash-section">
        <h3>Últimos 12 meses</h3>
        <MonthlyChart months={chartMonths} selectedKey={selected} onSelect={setSelected} />
      </section>

      <div className="dash-columns">
        <section className="dash-section">
          <h3>Precisa de atenção</h3>
          {openItems.length ? (
            <ul className="attention-list">
              {openItems.map((item) => (
                <li key={item.key}>
                  <Link to={item.to} className={`attention-item attention-${item.tone}`}>
                    <span className="attention-count">{item.count}</span>
                    <span className="attention-label">{item.label}</span>
                    {item.amount !== undefined && <span className="attention-amount">{money(item.amount)}</span>}
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="all-clear">✓ Tudo em dia: nenhum pagamento, nota fiscal, despesa ou medicamento pendente.</p>
          )}
        </section>

        <section className="dash-section">
          <h3>Pagamentos à equipe · {monthLabel(selected)}</h3>
          {teamPayouts.length ? (
            <ul className="payout-list">
              {teamPayouts.map((p) => (
                <li key={p.name}>
                  <Link to={`/solicitacoes?member=${encodeURIComponent(p.name)}&from=${range.from}&to=${range.to}`}>
                    <span className="payout-name">{p.name}</span>
                    <span className="payout-bar"><i style={{ width: `${(p.amount / maxPayout) * 100}%` }} /></span>
                    <span className="payout-amount">{money(p.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="all-clear muted">Nenhum serviço neste mês.</p>
          )}
        </section>
      </div>
    </>
  );
}
