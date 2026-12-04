import { useEffect, useRef, useState } from "react";
import { money } from "../lib/format";
import { monthLabel } from "../lib/finance";

const HEIGHT = 240;
const MARGIN = { top: 12, right: 8, bottom: 30, left: 64 };
const SERIES = [
  { key: "revenue", label: "Receita", color: "var(--series-1)" },
  { key: "net", label: "Lucro líquido", color: "var(--series-2)" }
];

const compactMoney = (value) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });

/** Round numbers for the y axis: ~4 ticks covering [min, max]. */
function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const rawStep = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep);
  const start = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = start; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** A bar with 4px rounded corners on the data end only, anchored flat on the baseline. */
function barPath(x, baseline, valueY, width) {
  const up = valueY <= baseline;
  const height = Math.abs(baseline - valueY);
  const r = Math.min(4, width / 2, height);
  if (height < 0.5) return "";
  if (up) {
    return `M${x},${baseline}V${valueY + r}Q${x},${valueY} ${x + r},${valueY}H${x + width - r}Q${x + width},${valueY} ${x + width},${valueY + r}V${baseline}Z`;
  }
  return `M${x},${baseline}V${valueY - r}Q${x},${valueY} ${x + r},${valueY}H${x + width - r}Q${x + width},${valueY} ${x + width},${valueY - r}V${baseline}Z`;
}

/** Grouped columns: revenue vs net profit per month, one shared R$ axis. */
export default function MonthlyChart({ months, selectedKey, onSelect }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const values = months.flatMap((m) => [m.revenue, m.net]);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const y = (v) => MARGIN.top + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH;
  const band = innerW / months.length;
  const barW = Math.max(3, Math.min(18, (band - 10) / 2 - 1));
  const groupW = barW * 2 + 2; // 2px surface gap between the pair
  const baseline = y(0);
  const narrow = band < 34;

  const hovered = hover !== null ? months[hover] : null;
  const summary = months.length
    ? `Receita e lucro líquido por mês, de ${monthLabel(months[0].key)} a ${monthLabel(months[months.length - 1].key)}.`
    : "Sem dados";

  return (
    <div className="chart-card">
      <div className="chart-head">
        <div className="chart-legend" aria-hidden="true">
          {SERIES.map((s) => (
            <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>
          ))}
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setShowTable((v) => !v)}>
          {showTable ? "Ver gráfico" : "Ver tabela"}
        </button>
      </div>

      {showTable ? (
        <div className="table-section chart-table">
          <table className="records-table" style={{ minWidth: 0 }}>
            <thead><tr><th>Mês</th><th>Serviços</th><th>Receita</th><th>Lucro líquido</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.key} className={m.key === selectedKey ? "row-selected" : ""}>
                  <td data-label="Mês">{monthLabel(m.key)}</td>
                  <td data-label="Serviços" className="num">{m.count}</td>
                  <td data-label="Receita" className="num">{money(m.revenue)}</td>
                  <td data-label="Lucro líquido" className="num">{money(m.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-wrap" ref={wrapRef} onMouseLeave={() => setHover(null)}>
          <svg width={width} height={HEIGHT} role="img" aria-label={summary}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(t)} y2={y(t)}
                  className={t === 0 ? "chart-baseline" : "chart-grid"} />
                <text x={MARGIN.left - 8} y={y(t)} className="chart-tick" textAnchor="end" dominantBaseline="middle">
                  {compactMoney(t)}
                </text>
              </g>
            ))}

            {months.map((m, i) => {
              const x0 = MARGIN.left + i * band;
              const gx = x0 + (band - groupW) / 2;
              const isSelected = m.key === selectedKey;
              const [year, month] = m.key.split("-");
              const showLabel = !narrow || i % 2 === (months.length - 1) % 2;
              return (
                <g key={m.key}>
                  {(isSelected || hover === i) && (
                    <rect x={x0 + 2} y={MARGIN.top} width={band - 4} height={innerH} rx="6"
                      className={isSelected ? "chart-col-selected" : "chart-col-hover"} />
                  )}
                  <path d={barPath(gx, baseline, y(m.revenue), barW)} fill={SERIES[0].color} />
                  <path d={barPath(gx + barW + 2, baseline, y(m.net), barW)} fill={SERIES[1].color} />
                  {showLabel && (
                    <text x={x0 + band / 2} y={HEIGHT - 10} textAnchor="middle"
                      className={`chart-tick${isSelected ? " chart-tick-strong" : ""}`}>
                      {monthLabel(m.key, { short: true })}{month === "01" || i === 0 ? ` ${year.slice(2)}` : ""}
                    </text>
                  )}
                  {/* hit target: the whole column, much bigger than the bars */}
                  <rect x={x0} y={MARGIN.top} width={band} height={innerH + MARGIN.bottom} fill="transparent"
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setHover(i)}
                    onClick={() => onSelect(m.key)}>
                    <title>{monthLabel(m.key)}</title>
                  </rect>
                </g>
              );
            })}
          </svg>

          {hovered && (
            <div
              className="chart-tooltip"
              style={{
                left: Math.min(Math.max(MARGIN.left + hover * band + band / 2, 90), width - 90),
                top: MARGIN.top
              }}
            >
              <strong>{monthLabel(hovered.key)}</strong>
              <span><i style={{ background: SERIES[0].color }} />Receita <b>{money(hovered.revenue)}</b></span>
              <span><i style={{ background: SERIES[1].color }} />Lucro líquido <b>{money(hovered.net)}</b></span>
              <span className="chart-tooltip-muted">{hovered.count} serviço(s) · clique para ver o mês</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
