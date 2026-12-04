import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/* ---------- Toasts ---------- */

const ToastContext = createContext(null);

const toastIcons = {
  success: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17Z",
  error: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-2h2v2Zm0-4h-2V7h2v6Z",
  info: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-6h2v6Zm0-8h-2V7h2v2Z"
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 220);
  }, []);

  const push = useCallback((type, message, duration = 4000, action = null) => {
    const id = ++idRef.current;
    setToasts((list) => [...list.slice(-3), { id, type, message, action, duration }]);
    if (duration) setTimeout(() => dismiss(id), duration);
  }, [dismiss]);

  const api = useRef({});
  api.current.success = (m) => push("success", m);
  api.current.error = (m) => push("error", m, 6000);
  api.current.info = (m) => push("info", m);
  /** Toast with a button, e.g. undo(message, "Desfazer", fn). */
  api.current.action = (m, label, onAction, duration = 6000) => push("info", m, duration, { label, onAction });

  return (
    <ToastContext.Provider value={api.current}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}${t.leaving ? " leaving" : ""}${t.action ? " has-action" : ""}`}
            style={t.action ? { "--toast-life": `${t.duration}ms` } : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={toastIcons[t.type]} fill="currentColor" /></svg>
            <span>{t.message}</span>
            {t.action && (
              <button type="button" className="toast-action" onClick={() => { t.action.onAction(); dismiss(t.id); }}>
                {t.action.label}
              </button>
            )}
            <button type="button" className="toast-close" aria-label="Fechar" onClick={() => dismiss(t.id)}>×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

/* ---------- Modal with enter/exit animation ---------- */

export function Modal({ open, onClose, children, className = "" }) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const cardRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return undefined;
    }
    if (!mounted) return undefined;
    setClosing(true);
    const timer = setTimeout(() => { setMounted(false); setClosing(false); }, 180);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = "hidden";
    const focusTimer = setTimeout(() => {
      cardRef.current?.querySelector("input:not([type=hidden]), select, textarea, button")?.focus();
    }, 60);
    function onKey(e) {
      // only the topmost dialog reacts, so Escape on a confirm doesn't also close the form under it
      const cards = document.querySelectorAll(".modal-card");
      if (e.key === "Escape" && cards[cards.length - 1] === cardRef.current) onCloseRef.current();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!mounted) return null;

  // Portal to <body> so no transformed/animated ancestor can break position: fixed
  return createPortal(
    <div className={`modal-backdrop${closing ? " closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={cardRef} className={`modal-card ${className}${closing ? " closing" : ""}`} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = "Excluir", busy, onConfirm, onCancel }) {
  return (
    <Modal open={open} onClose={busy ? () => {} : onCancel} className="confirm-card">
      <div className="confirm-content">
        <div className="confirm-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M1 21h22L12 2 1 21Zm12-3h-2v-2h2v2Zm0-4h-2v-4h2v4Z" fill="currentColor" /></svg>
        </div>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="form-actions">
          <button className="btn" type="button" onClick={onCancel} disabled={busy}>Cancelar</button>
          <button className="btn btn-danger" type="button" onClick={onConfirm} disabled={busy}>
            {busy && <Spinner />}{busy ? "Aguarde..." : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Asks before throwing away unsaved form changes.
 * Usage: const discard = useDiscardGuard(); discard.guard(isDirty, close); render {discard.dialog}.
 */
export function useDiscardGuard() {
  const [pendingClose, setPendingClose] = useState(null);
  return {
    guard(dirty, close) {
      if (dirty) setPendingClose(() => close);
      else close();
    },
    dialog: (
      <ConfirmDialog
        open={pendingClose !== null}
        title="Descartar alterações?"
        message="Você tem alterações que ainda não foram salvas."
        confirmLabel="Descartar"
        onConfirm={() => { pendingClose?.(); setPendingClose(null); }}
        onCancel={() => setPendingClose(null)}
      />
    )
  };
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Currency field typed like a bank app: digits fill from the cents ("1", "12", "1234" -> R$ 12,34).
 * `value` / `onChange` use a plain decimal string ("12.34") or "" when empty.
 */
export function MoneyInput({ value, onChange, ...props }) {
  const display = value === "" || value === null || value === undefined ? "" : brl.format(Number(value));
  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      value={display}
      placeholder={props.placeholder ?? "R$ 0,00"}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").replace(/^0+/, "");
        onChange(digits ? (Number(digits) / 100).toFixed(2) : "");
      }}
    />
  );
}

/**
 * Briefly highlights a table row (rendered with data-row-id) and scrolls it into view,
 * so after saving the user sees where the record landed.
 */
export function useRowFlash() {
  const [flashId, setFlashId] = useState(null);
  useEffect(() => {
    if (flashId === null) return undefined;
    document.querySelector(`[data-row-id="${flashId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const timer = setTimeout(() => setFlashId(null), 2400);
    return () => clearTimeout(timer);
  }, [flashId]);
  return [flashId, setFlashId];
}

/* ---------- Small pieces ---------- */

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function SkeletonRows({ rows = 6 }) {
  return (
    <div className="skeleton-list" aria-busy="true" aria-label="Carregando">
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton-row" key={i} style={{ animationDelay: `${i * 70}ms` }}>
          <span className="skeleton w-12" /><span className="skeleton w-20" />
          <span className="skeleton w-40" /><span className="skeleton w-20" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, hint }) {
  return (
    <div className="empty-state">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 6h-8l-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2Z" fill="currentColor" opacity=".25" />
        <path d="M10 14h4v2h-4z" fill="currentColor" />
      </svg>
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
    </div>
  );
}

/** Animates a number from its previous value to the new one. */
export function AnimatedNumber({ value, format }) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(value);
      fromRef.current = value;
      return undefined;
    }
    const from = fromRef.current;
    const start = performance.now();
    let frame;
    function tick(now) {
      const t = Math.min(1, (now - start) / 450);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (value - from) * eased;
      setDisplay(current);
      fromRef.current = current;
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <>{format ? format(display) : Math.round(display)}</>;
}

const statusTone = {
  DONE: "ok",
  PAID: "ok",
  APPROVED: "ok",
  PENDING: "warn",
  REJECTED: "bad"
};

export function StatusTag({ status, label, tone: toneOverride }) {
  const tone = toneOverride || statusTone[status] || (String(status).startsWith("PENDING") ? "warn" : "neutral");
  return <span className={`tag tag-${tone}`}>{label || status}</span>;
}

/** Closes any open <details class="row-menu"> on outside click or Escape. */
export function useRowMenuDismiss() {
  useEffect(() => {
    function close(event) {
      document.querySelectorAll("details.row-menu[open]").forEach((menu) => {
        if (event.type === "keydown" ? event.key === "Escape" : !menu.contains(event.target)) {
          menu.open = false;
        }
      });
    }
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
}
