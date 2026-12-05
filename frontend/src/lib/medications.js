// Medication stock helpers: units, quantities and expiry state.

export const unitOptions = ["un", "ml", "mg", "ampola", "comprimido", "frasco", "seringa"];

const qtyFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** "12,5 ml" */
export const formatQty = (value, unit) => `${qtyFormat.format(Number(value || 0))} ${unit || ""}`.trim();

export const EXPIRY_WARNING_DAYS = 30;

function daysUntil(isoDate) {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const today = new Date();
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - start) / 86400000);
}

/** { state: "expired" | "soon" | "ok" | "none", days, label, tone } for a medication's expiry date. */
export function expiryInfo(expiryDate) {
  const days = daysUntil(expiryDate);
  if (days === null) return { state: "none", days, label: "Sem validade", tone: "neutral" };
  if (days < 0) return { state: "expired", days, label: `Vencido há ${-days} dia${days === -1 ? "" : "s"}`, tone: "bad" };
  if (days === 0) return { state: "soon", days, label: "Vence hoje", tone: "bad" };
  if (days <= EXPIRY_WARNING_DAYS) return { state: "soon", days, label: `Vence em ${days} dia${days === 1 ? "" : "s"}`, tone: "warn" };
  return { state: "ok", days, label: "Na validade", tone: "ok" };
}

/** Short option text for pickers: "Dipirona · lote A12 · val. 03/2027 · disp. 8 ml" */
export function medicationOptionLabel(med, available = med.availableQuantity) {
  const parts = [med.name];
  if (med.batchNumber) parts.push(`lote ${med.batchNumber}`);
  if (med.expiryDate) {
    const [y, m] = med.expiryDate.split("-");
    parts.push(`val. ${m}/${y}`);
  }
  parts.push(`disp. ${formatQty(available, med.unit)}`);
  return parts.join(" · ");
}
