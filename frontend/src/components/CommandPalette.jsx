import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useExpenses, useMedications, usePeople, useTransportRequests } from "../hooks/queries";
import { formatDate, money } from "../lib/format";
import { pageAllowed, pages } from "../lib/pages";
import { usePermissions } from "../lib/permissions";

const normalize = (text) => String(text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const pageKeywords = {
  "/painel": "dashboard inicio lucro",
  "/solicitacoes": "transportes servicos",
  "/despesas": "gastos contas",
  "/estoque": "remedios medicacao lotes validade medicamentos",
  "/pessoas": "equipe requerentes clientes contatos pix telefone",
  "/termos": "termo autorizacao contrato pdf assinatura tutor paciente telegram",
  "/notas-fiscais": "nota fiscal nf nfs-e equipe vet motorista cliente xml pdf fechamento mes",
  "/notificacoes": "notificacao mensagem email aprovar enviar lembrete",
  "/status": "situacao etapas",
  "/usuarios": "acessos permissoes perfis logins",
  "/admin": "acessos backups"
};

const actions = [
  { label: "Nova solicitação", to: "/solicitacoes?novo=1", perm: "REQUESTS_EDIT", keywords: "criar adicionar transporte" },
  { label: "Nova despesa", to: "/despesas?novo=1", perm: "EXPENSES_EDIT", keywords: "criar adicionar gasto" },
  { label: "Novo medicamento", to: "/estoque?novo=1", perm: "STOCK_EDIT", keywords: "criar adicionar remedio estoque lote" },
  { label: "Nova pessoa", to: "/pessoas?novo=1", perm: "PEOPLE_EDIT", keywords: "criar adicionar equipe requerente cliente contato" }
];

function Palette({ onClose }) {
  const navigate = useNavigate();
  // only search what this user may open (the server refuses the rest anyway)
  const { can } = usePermissions();
  const { data: requests = [] } = useTransportRequests({ enabled: can("REQUESTS_VIEW") });
  const { data: expenses = [] } = useExpenses({ enabled: can("EXPENSES_VIEW") });
  const { data: medications = [] } = useMedications({ enabled: can("STOCK_VIEW") });
  const { data: people = [] } = usePeople({ enabled: can("PEOPLE_VIEW") });
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const results = useMemo(() => {
    const q = normalize(query.trim());
    const matches = (...fields) => !q || fields.some((f) => normalize(f).includes(q));
    const groups = [];

    const actionItems = actions.filter((a) => can(a.perm) && matches(a.label, a.keywords))
      .map((a) => ({ key: a.to, group: "Ações", title: a.label, to: a.to, icon: "+" }));
    const pageItems = pages.filter((p) => pageAllowed(p, can) && matches(p.label, p.title, pageKeywords[p.to]))
      .map((p) => ({ key: p.to, group: "Ir para", title: p.title, to: p.to, icon: "›" }));
    groups.push(...actionItems, ...pageItems);

    if (q.length >= 2) {
      const requestItems = requests
        .filter((r) => matches(r.description, r.requester, r.requesterIdNumber, ...(r.team || []).map((m) => m.personName)))
        .sort((a, b) => String(b.serviceDate).localeCompare(String(a.serviceDate)))
        .slice(0, 6)
        .map((r) => ({
          key: `r${r.id}`, group: "Solicitações", icon: "◆",
          title: r.description, detail: `${r.requester} · ${formatDate(r.serviceDate)} · ${money(r.amount)}`,
          to: `/solicitacoes?editar=${r.id}`
        }));
      const expenseItems = expenses
        .filter((e) => matches(e.referencia, e.requerente))
        .slice(0, 4)
        .map((e) => ({
          key: `e${e.id}`, group: "Despesas", icon: "◇",
          title: e.referencia, detail: `${formatDate(e.dataLancamento)} · ${money(e.valor)}`,
          to: `/despesas?q=${encodeURIComponent(e.referencia)}`
        }));
      const medicationItems = medications
        .filter((m) => matches(m.name, m.laboratory, m.batchNumber))
        .slice(0, 4)
        .map((m) => ({
          key: `m${m.id}`, group: "Estoque", icon: "✚",
          title: m.name, detail: [m.batchNumber && `lote ${m.batchNumber}`, `disp. ${Number(m.availableQuantity)} ${m.unit}`].filter(Boolean).join(" · "),
          to: `/estoque?q=${encodeURIComponent(m.name)}`
        }));
      const peopleItems = people
        .filter((p) => matches(p.name, p.document, p.email, p.phone))
        .slice(0, 4)
        .map((p) => ({
          key: `p${p.id}`, group: "Pessoas", icon: "●",
          title: p.name, detail: [p.phone, p.email, !p.active && "desativada"].filter(Boolean).join(" · ") || undefined,
          to: `/pessoas?editar=${p.id}&filtro=ALL`
        }));
      groups.push(...requestItems, ...peopleItems, ...medicationItems, ...expenseItems);
    }
    return groups;
  }, [query, requests, expenses, medications, people, can]);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function go(item) {
    if (!item) return;
    onClose();
    navigate(item.to);
  }

  function onKeyDown(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(results[active]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
  }

  let lastGroup = null;
  return createPortal(
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Busca rápida">
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Buscar solicitações, pessoas, despesas, páginas…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={results[active] ? `palette-${results[active].key}` : undefined}
        />
        <ul className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {results.map((item, index) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={item.key} role="presentation">
                {header && <div className="palette-group" role="presentation">{header}</div>}
                <div
                  id={`palette-${item.key}`}
                  role="option"
                  aria-selected={index === active}
                  data-index={index}
                  className={`palette-item${index === active ? " active" : ""}`}
                  onMouseMove={() => setActive(index)}
                  onClick={() => go(item)}
                >
                  <span className="palette-icon" aria-hidden="true">{item.icon}</span>
                  <span className="palette-text">
                    <b>{item.title}</b>
                    {item.detail && <small>{item.detail}</small>}
                  </span>
                </div>
              </li>
            );
          })}
          {!results.length && <li className="palette-empty">Nada encontrado para “{query}”.</li>}
        </ul>
        <div className="palette-footer" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
          <span><kbd>Enter</kbd> abrir</span>
          <span><kbd>Esc</kbd> fechar</span>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Global Ctrl/Cmd+K quick search. Render once in the app shell; open it with the returned `open`. */
export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((value) => !value);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return {
    open: () => setOpen(true),
    element: open ? <Palette onClose={() => setOpen(false)} /> : null
  };
}
