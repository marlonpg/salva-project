// Business math in one place. The profit formula matches the spreadsheet's "Resultado":
//   resultado = valor − imposto − equipe − custos extras
// (verified against 129 of 131 imported rows; the other 2 have Resultado left blank in the sheet).
import { dateSortKey } from "./format";

const num = (value) => Number(value || 0);

export const teamTotal = (request) => (request.team || []).reduce((sum, member) => sum + num(member.amount), 0);

export const requestResult = (request) =>
  num(request.amount) - num(request.tax) - num(request.extraCost) - teamTotal(request);

/** Money received so far for a request, and what is still open. */
export const paidTotal = (request) => (request.payments || []).reduce((sum, p) => sum + num(p.amount), 0);
export const openBalance = (request) => Math.max(0, num(request.amount) - paidTotal(request));

/** "YYYY-MM" for a date value, or "" when missing. */
export const monthKey = (date) => dateSortKey(date).slice(0, 7);

export function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(key, delta) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** First and last day of a month, as "YYYY-MM-DD" (for URL date filters). */
export function monthRange(key) {
  const [year, month] = key.split("-").map(Number);
  const last = new Date(year, month, 0).getDate();
  return { from: `${key}-01`, to: `${key}-${String(last).padStart(2, "0")}` };
}

export function monthLabel(key, { short = false } = {}) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1, 1);
  const label = short
    ? date.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")
    : date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Totals for one month: transport revenue and costs, business expenses, and net profit. */
export function summarizeMonth(requests, expenses, key) {
  const monthRequests = requests.filter((request) => monthKey(request.serviceDate) === key);
  const monthExpenses = expenses.filter((expense) => monthKey(expense.dataLancamento) === key);

  const revenue = monthRequests.reduce((sum, r) => sum + num(r.amount), 0);
  const tax = monthRequests.reduce((sum, r) => sum + num(r.tax), 0);
  const team = monthRequests.reduce((sum, r) => sum + teamTotal(r), 0);
  const extra = monthRequests.reduce((sum, r) => sum + num(r.extraCost), 0);
  const result = revenue - tax - team - extra;
  const expenseTotal = monthExpenses.reduce((sum, e) => sum + num(e.valor), 0);
  const net = result - expenseTotal;

  return {
    key,
    count: monthRequests.length,
    revenue,
    tax,
    team,
    extra,
    result,
    expenses: expenseTotal,
    net,
    margin: revenue > 0 ? net / revenue : null
  };
}

/** Percent change from previous to current; null when there is no meaningful base. */
export function percentChange(current, previous) {
  if (!previous) return null;
  return (current - previous) / Math.abs(previous);
}
