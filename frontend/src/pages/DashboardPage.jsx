import { useMemo } from "react";
import { Link } from "react-router-dom";
import MonthlyChart from "../components/MonthlyChart";
import { useExpenses, useLoginRequests, useMedications, useTransportRequests } from "../hooks/queries";
import { expiryInfo } from "../lib/medications";
import { usePermissions } from "../lib/permissions";
import { useUrlState } from "../hooks/useUrlState";
import {
  currentMonthKey, monthKey, monthLabel, monthRange, openBalance, percentChange, shiftMonth, summarizeMonth
} from "../lib/finance";
import { formatDate, money, todayIso } from "../lib/format";
import { kindFilter, useStatusCatalog } from "../lib/statuses";
import { AnimatedNumber, Button, ErrorRetry, IconButton, SkeletonRows, StatusTag } from "../ui";
import { ChevronLeftIcon, ChevronRightIcon } from "../components/icons";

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

function BusinessDashboard() {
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
    return <ErrorRetry query={failed} onRetry={() => { requestsQuery.refetch(); expensesQuery.refetch(); }} />;
  }

  return (
    <>
      <section className="month-nav" aria-label="Mês selecionado">
        <IconButton icon={ChevronLeftIcon} label="Mês anterior" onClick={() => setSelected(shiftMonth(selected, -1))} />
        <h2>{monthLabel(selected)}</h2>
        <IconButton icon={ChevronRightIcon} label="Próximo mês" onClick={() => setSelected(shiftMonth(selected, 1))} />
        {selected !== currentMonthKey() && (
          <Button size="sm" onClick={() => setSelected(currentMonthKey())}>Este mês</Button>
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

/** A short list of the viewer's transports, each opening the request. */
function MyTransportList({ list, empty, statuses }) {
  if (!list.length) return <p className="all-clear muted">{empty}</p>;
  return (
    <ul className="my-transports">
      {list.map((r) => (
        <li key={r.id}>
          <Link to={`/solicitacoes?editar=${r.id}`}>
            <span className="my-date">{formatDate(r.serviceDate)}</span>
            <span className="my-desc">{r.description || "Sem descrição"}</span>
            <StatusTag status={r.status} label={statuses.label(r.status)} tone={statuses.tone(r.status)} />
            <span className="my-amount">{r.share ? money(r.share) : ""}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The month's own work for someone who does not see the business numbers (vets, drivers). */
function MyDashboard() {
  const requestsQuery = useTransportRequests();
  const { can, me } = usePermissions();
  const statuses = useStatusCatalog();
  const medicationsQuery = useMedications({ enabled: can("STOCK_VIEW") });
  const [selected, setSelected] = useUrlState("mes", currentMonthKey());
  const myId = me?.personId ?? null;

  const mine = useMemo(() => (requestsQuery.data ?? []).map((r) => ({
    ...r,
    share: (r.team || []).filter((m) => myId != null && m.personId === myId).reduce((s, m) => s + Number(m.amount || 0), 0)
  })), [requestsQuery.data, myId]);

  const month = useMemo(() => mine
    .filter((r) => monthKey(r.serviceDate) === selected)
    .sort((a, b) => String(a.serviceDate).localeCompare(String(b.serviceDate))), [mine, selected]);
  const previousCount = useMemo(() => mine.filter((r) => monthKey(r.serviceDate) === shiftMonth(selected, -1)).length, [mine, selected]);
  const today = todayIso();
  const upcoming = useMemo(() => mine
    .filter((r) => r.serviceDate && String(r.serviceDate) >= today)
    .sort((a, b) => String(a.serviceDate).localeCompare(String(b.serviceDate)))
    .slice(0, 8), [mine, today]);
  const monthTotal = month.reduce((s, r) => s + r.share, 0);
  const expiringMeds = (medicationsQuery.data ?? []).filter((m) =>
    Number(m.availableQuantity) > 0 && ["expired", "soon"].includes(expiryInfo(m.expiryDate).state));

  if (requestsQuery.isPending) return <div className="table-section"><SkeletonRows rows={5} /></div>;
  if (requestsQuery.isError) return <ErrorRetry query={requestsQuery} />;

  return (
    <>
      <section className="month-nav" aria-label="Mês selecionado">
        <IconButton icon={ChevronLeftIcon} label="Mês anterior" onClick={() => setSelected(shiftMonth(selected, -1))} />
        <h2>{monthLabel(selected)}</h2>
        <IconButton icon={ChevronRightIcon} label="Próximo mês" onClick={() => setSelected(shiftMonth(selected, 1))} />
        {selected !== currentMonthKey() && (
          <Button size="sm" onClick={() => setSelected(currentMonthKey())}>Este mês</Button>
        )}
      </section>

      {myId == null && (
        <p className="state-message error">
          Seu login ainda não está ligado a uma pessoa em Pessoas, então nenhum transporte aparece. Peça para a administração fazer a ligação.
        </p>
      )}

      <section className="kpi-grid">
        <Kpi label="Meu valor no mês" value={monthTotal} tone="hero">
          <small className="kpi-note">soma da sua parte nos transportes do mês</small>
        </Kpi>
        <Kpi label="Meus transportes" value={month.length} format={(v) => Math.round(v)}>
          <Delta current={month.length} previous={previousCount} />
        </Kpi>
        <Kpi label="Próximos" value={upcoming.length} format={(v) => Math.round(v)}>
          <small className="kpi-note">a partir de hoje</small>
        </Kpi>
      </section>

      <div className="dash-columns">
        <section className="dash-section">
          <h3>Próximos transportes</h3>
          <MyTransportList statuses={statuses} list={upcoming} empty="Nenhum transporte agendado para você." />
        </section>
        <section className="dash-section">
          <h3>Meus transportes · {monthLabel(selected)}</h3>
          <MyTransportList statuses={statuses} list={month} empty="Nenhum transporte seu neste mês." />
        </section>
      </div>

      {expiringMeds.length > 0 && (
        <section className="dash-section">
          <h3>Precisa de atenção</h3>
          <ul className="attention-list">
            <li>
              <Link to="/estoque?filtro=VENCENDO" className="attention-item attention-warn">
                <span className="attention-count">{expiringMeds.length}</span>
                <span className="attention-label">Medicamentos vencidos ou vencendo</span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          </ul>
        </section>
      )}
    </>
  );
}

/** Business results for who may see money; everyone else gets their own month. */
export default function DashboardPage() {
  const { can } = usePermissions();
  return can("FINANCE_VIEW") ? <BusinessDashboard /> : <MyDashboard />;
}
