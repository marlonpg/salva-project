export function money(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Formats a "YYYY-MM-DD" date (or full ISO timestamp) as dd/mm/yyyy. */
export function formatDate(dateText) {
  if (!dateText) return "-";
  const text = String(dateText);
  const date = new Date(text.length === 10 ? `${text}T00:00:00` : text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toLocaleDateString("pt-BR");
}

/** Normalises a date to a sortable "YYYY-MM-DD" string (handles ISO strings, [y,m,d] arrays, dd-MM-yyyy). */
export function dateSortKey(value) {
  if (!value) return "";
  if (Array.isArray(value)) {
    const [y, m, d] = value;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const text = String(value).trim();
  const br = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : text.slice(0, 10);
}

/** Sorts a copy of list by sort = { key, dir, type: "date" | "number" | "text" }; ties fall back to id desc. */
export function sortList(list, sort) {
  const sign = sort.dir === "asc" ? 1 : -1;
  const value = (row) => {
    const raw = row[sort.key];
    if (sort.type === "date") return dateSortKey(raw);
    if (sort.type === "number") return Number(raw || 0);
    return String(raw ?? "").toLowerCase();
  };
  return [...list].sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    // rows without a value always go last, whatever the direction
    if (av === "" && bv !== "") return 1;
    if (bv === "" && av !== "") return -1;
    const cmp = typeof av === "number" ? av - bv : av.localeCompare(bv, "pt-BR");
    return cmp !== 0 ? cmp * sign : Number(b.id || 0) - Number(a.id || 0);
  });
}

export function nextSort(current, key, type) {
  return current.key === key
    ? { ...current, dir: current.dir === "desc" ? "asc" : "desc" }
    : { key, type, dir: "desc" };
}

/** Today as "YYYY-MM-DD" in local time (what <input type="date"> uses). */
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** An instant as "10/12/2026 14:30", or "-". */
export function formatDateTime(instant) {
  return instant ? new Date(instant).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-";
}

/** "820 B", "12.4 KB", "1.2 MB". */
export function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** "há poucos minutos", "há 3 h", "há 2 dias". */
export function relativeAge(instant) {
  const hours = (Date.now() - new Date(instant).getTime()) / 36e5;
  if (hours < 1) return "há poucos minutos";
  if (hours < 24) return `há ${Math.floor(hours)} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}
