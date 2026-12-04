import { nextSort } from "../lib/format";

/** A table header that toggles sorting on its field; arrows show the active direction. */
export default function SortTh({ label, field, type, sort, setSort }) {
  const active = sort.key === field;
  return (
    <th aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        className={`sort-btn${active ? " active" : ""}`}
        onClick={() => setSort((current) => nextSort(current, field, type))}
      >
        {label}
        <span className="sort-arrow" aria-hidden="true">{active ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}</span>
      </button>
    </th>
  );
}
