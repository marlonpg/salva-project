import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeftIcon, ChevronRightIcon } from "../components/icons";
import { useAgenda, useBlockDay, useBlockedDates, useClientRequest, useUnblockDay } from "../hooks/queries";
import { useUrlState } from "../hooks/useUrlState";
import { currentMonthKey, monthLabel, shiftMonth } from "../lib/finance";
import { todayIso } from "../lib/format";
import { usePermissions } from "../lib/permissions";
import { useStatusCatalog } from "../lib/statuses";
import { Button, ErrorRetry, FormActions, IconButton, Modal, StatusTag, useDiscardGuard, useToast } from "../ui";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SPECIES = ["Cão", "Gato", "Ave", "Coelho", "Roedor", "Réptil", "Equino"];
const MAX_CHIPS = 3;

const pad = (n) => String(n).padStart(2, "0");
const isoOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const hhmm = (time) => (time ? time.slice(0, 5) : null);

/** The 6 weeks (Sunday first) that show a month, as "YYYY-MM-DD" strings. */
function monthGrid(key) {
  const [year, month] = key.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const start = new Date(year, month - 1, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => isoOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}

function longDay(iso, today) {
  const [y, m, d] = iso.split("-").map(Number);
  const label = new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const nice = label.charAt(0).toUpperCase() + label.slice(1);
  return iso === today ? `Hoje · ${nice}` : nice;
}

const itemTitle = (item) => item.patientName || item.description || "Transporte";

function approvalTag(item) {
  if (item.approval === "PENDING") return <StatusTag status="PENDING" label="Aguardando aprovação" tone="warn" />;
  if (item.approval === "REJECTED") return <StatusTag status="REJECTED" label="Recusado" tone="bad" />;
  return null;
}

/** One transport in the selected day's list. */
function DayItem({ item, statuses, linkable }) {
  const patient = [item.patientName, item.patientSpecies].filter(Boolean).join(" · ");
  const route = item.pickupAddress || item.destinationAddress
    ? `${item.pickupAddress || "?"} → ${item.destinationAddress || "?"}`
    : null;
  const body = (
    <>
      <span className="agenda-time">{hhmm(item.serviceTime) ?? "--:--"}</span>
      <span className="agenda-main">
        <strong>{patient || item.description || "Transporte"}</strong>
        {patient && item.description && <span className="muted">{item.description}</span>}
        {route && <span className="agenda-route">{route}</span>}
        {item.team.length > 0 && <span className="muted">Equipe: {item.team.join(", ")}</span>}
        {item.approval === "REJECTED" && item.approvalNote && <span className="muted">Motivo: {item.approvalNote}</span>}
      </span>
      <span className="agenda-side">
        {approvalTag(item) ?? <StatusTag status={item.status} label={statuses.label(item.status)} tone={statuses.tone(item.status)} />}
        {item.mine && item.team.length > 0 && <span className="agenda-mine">Meu</span>}
      </span>
    </>
  );
  return (
    <li>
      {linkable
        ? <Link className="agenda-item" to={`/solicitacoes?editar=${item.id}`}>{body}</Link>
        : <div className="agenda-item">{body}</div>}
    </li>
  );
}

/** Manager's control in the day panel: block the day for client requests, or free it again. */
function BlockControl({ day, blocked }) {
  const toast = useToast();
  const block = useBlockDay();
  const unblock = useUnblockDay();
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");

  async function confirmBlock(event) {
    event.preventDefault();
    try {
      await block.mutateAsync({ day, reason });
      toast.success("Dia bloqueado para pedidos de clientes");
      setEditing(false);
      setReason("");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function doUnblock() {
    try {
      await unblock.mutateAsync(day);
      toast.success("Dia liberado");
    } catch (error) {
      toast.error(error.message);
    }
  }

  if (blocked) {
    return <Button size="sm" onClick={doUnblock} busy={unblock.isPending}>Desbloquear dia</Button>;
  }
  if (!editing) {
    return <Button size="sm" onClick={() => setEditing(true)}>Bloquear dia</Button>;
  }
  return (
    <form className="block-form" onSubmit={confirmBlock}>
      <label>
        Motivo (só a equipe vê)
        <input autoFocus maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: feriado, sem equipe" />
      </label>
      <div className="form-actions">
        <Button size="sm" onClick={() => setEditing(false)}>Cancelar</Button>
        <Button size="sm" type="submit" variant="primary" busy={block.isPending}>Bloquear</Button>
      </div>
    </form>
  );
}

const emptyRequest = (date, contact) => ({
  serviceDate: date, serviceTime: "", patientName: "", patientSpecies: "", pickupAddress: "", destinationAddress: "", contact, notes: ""
});

/** The form a client fills in to ask for a transport. */
function RequestModal({ open, initial, onClose, isBlocked }) {
  const toast = useToast();
  const send = useClientRequest();
  const [form, setForm] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setForm(initial);
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const discard = useDiscardGuard();
  const guardedClose = () => discard.guard(dirty, onClose);
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    try {
      await send.mutateAsync({ ...form, serviceTime: form.serviceTime || null });
      toast.success("Pedido enviado! A Equipe Salva vai confirmar com você.");
      onClose();
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <Modal open={open} onClose={guardedClose}>
      <form className="editor-form" onSubmit={submit}>
        <h2>Pedir transporte</h2>
        <p className="field-hint">O horário é uma preferência: a Equipe Salva confirma a data e a hora com você.</p>
        <div className="grid-2">
          <label>
            Data
            <input type="date" required min={todayIso()} value={form.serviceDate} onChange={update("serviceDate")} />
            {isBlocked(form.serviceDate) && (
              <small className="field-hint field-warn" role="alert">Este dia não está disponível. Escolha outra data.</small>
            )}
          </label>
          <label>
            Horário preferido
            <input type="time" value={form.serviceTime} onChange={update("serviceTime")} />
          </label>
        </div>
        <div className="grid-2">
          <label>
            Paciente
            <input required maxLength={120} placeholder="Nome do animal" value={form.patientName} onChange={update("patientName")} />
          </label>
          <label>
            Espécie
            <input maxLength={60} list="request-species" value={form.patientSpecies} onChange={update("patientSpecies")} />
            <datalist id="request-species">{SPECIES.map((s) => <option key={s} value={s} />)}</datalist>
          </label>
        </div>
        <label>
          Buscar em (endereço)
          <input required maxLength={500} value={form.pickupAddress} onChange={update("pickupAddress")} />
        </label>
        <label>
          Levar para (endereço)
          <input required maxLength={500} value={form.destinationAddress} onChange={update("destinationAddress")} />
        </label>
        <label>
          Contato (WhatsApp ou e-mail)
          <input required maxLength={255} value={form.contact} onChange={update("contact")} />
        </label>
        <label>
          Observações
          <textarea maxLength={500} rows={3} value={form.notes} onChange={update("notes")} placeholder="Algo que a equipe precise saber" />
        </label>
        <FormActions
          onCancel={guardedClose}
          busy={send.isPending}
          disabled={isBlocked(form.serviceDate)}
          submitLabel="Enviar pedido"
          busyLabel="Enviando..."
        />
      </form>
      {discard.dialog}
    </Modal>
  );
}

/**
 * Everyone's home page: a month calendar of transports. The staff see the history too;
 * clients see their own trips from today on and can ask for a new one (the server enforces it).
 */
export default function AgendaPage() {
  const { can, me } = usePermissions();
  const staff = can("REQUESTS_VIEW");
  const manager = can("REQUESTS_EDIT") && can("REQUESTS_VIEW_ALL") && can("FINANCE_VIEW");
  const statuses = useStatusCatalog();
  const today = todayIso();
  const thisMonth = currentMonthKey();
  const [selected, setSelected] = useUrlState("mes", thisMonth);
  const month = !staff && selected < thisMonth ? thisMonth : selected;
  const [pickedDay, setPickedDay] = useState(today);
  const [requestForm, setRequestForm] = useState(null);

  const cells = useMemo(() => monthGrid(month), [month]);
  const agendaQuery = useAgenda(cells[0], cells[cells.length - 1]);
  const blockedQuery = useBlockedDates(cells[0], cells[cells.length - 1]);
  const blockedByDay = useMemo(
    () => new Map((blockedQuery.data ?? []).map((b) => [b.day, b])),
    [blockedQuery.data]
  );

  const byDay = useMemo(() => {
    const map = new Map();
    (agendaQuery.data ?? []).forEach((item) => {
      if (!map.has(item.serviceDate)) map.set(item.serviceDate, []);
      map.get(item.serviceDate).push(item);
    });
    return map;
  }, [agendaQuery.data]);

  // the selected day follows the month being viewed
  const day = pickedDay.startsWith(month) ? pickedDay : (today.startsWith(month) ? today : `${month}-01`);
  const dayItems = byDay.get(day) ?? [];
  const dayBlocked = blockedByDay.get(day);
  const canAskFor = (iso) => !staff && iso >= today && !blockedByDay.has(iso);

  function goMonth(key) {
    setSelected(key);
    setPickedDay(key === thisMonth ? today : `${key}-01`);
  }

  const askFor = (iso) => setRequestForm(emptyRequest(iso, me?.email ?? ""));
  const unlinked = me && me.personId == null && !can("REQUESTS_VIEW_ALL");

  return (
    <>
      <section className="month-nav calendar-nav" aria-label="Mês selecionado">
        <IconButton icon={ChevronLeftIcon} label="Mês anterior" disabled={!staff && month <= thisMonth} onClick={() => goMonth(shiftMonth(month, -1))} />
        <h2>{monthLabel(month)}</h2>
        <IconButton icon={ChevronRightIcon} label="Próximo mês" onClick={() => goMonth(shiftMonth(month, 1))} />
        {month !== thisMonth && <Button size="sm" onClick={() => goMonth(thisMonth)}>Hoje</Button>}
        {!staff && (
          <Button variant="primary" className="calendar-cta" onClick={() => askFor(canAskFor(day) ? day : "")}>
            + Pedir transporte
          </Button>
        )}
      </section>

      {unlinked && (
        <p className="state-message error">
          Seu login ainda não está ligado a um cadastro em Pessoas, então nenhum transporte aparece. Fale com a Equipe Salva.
        </p>
      )}

      {agendaQuery.isError ? (
        <ErrorRetry query={agendaQuery} />
      ) : (
        <div className={`calendar-layout${agendaQuery.isFetching && !agendaQuery.data ? " is-loading" : ""}`}>
          <div className="calendar" role="grid" aria-label={`Calendário de ${monthLabel(month)}`}>
            {WEEKDAYS.map((w) => <div key={w} className="calendar-weekday" role="columnheader">{w}</div>)}
            {cells.map((iso) => {
              const items = byDay.get(iso) ?? [];
              const outside = !iso.startsWith(month);
              const past = iso < today;
              const classes = ["calendar-day",
                outside && "is-outside", past && "is-past", iso === today && "is-today", iso === day && "is-selected",
                items.length > 0 && "has-items", blockedByDay.has(iso) && "is-blocked"].filter(Boolean).join(" ");
              return (
                <button
                  key={iso}
                  type="button"
                  role="gridcell"
                  className={classes}
                  aria-selected={iso === day}
                  aria-label={`${longDay(iso, today)}: ${items.length ? `${items.length} transporte(s)` : "livre"}${blockedByDay.has(iso) ? ", bloqueado" : ""}`}
                  onClick={() => setPickedDay(iso)}
                  onDoubleClick={() => canAskFor(iso) && askFor(iso)}
                >
                  <span className="calendar-date">{Number(iso.slice(8))}</span>
                  {blockedByDay.has(iso) && <span className="calendar-blocked">{staff ? "Bloqueado" : "Indisponível"}</span>}
                  <span className="calendar-chips">
                    {items.slice(0, MAX_CHIPS).map((item) => (
                      <span
                        key={item.id}
                        className={`calendar-chip tone-${item.approval === "PENDING" ? "warn" : item.approval === "REJECTED" ? "bad" : statuses.tone(item.status)}${item.approval ? " is-request" : ""}`}
                      >
                        {hhmm(item.serviceTime) && <b>{hhmm(item.serviceTime)}</b>} {itemTitle(item)}
                      </span>
                    ))}
                    {items.length > MAX_CHIPS && <span className="calendar-more">+{items.length - MAX_CHIPS} mais</span>}
                  </span>
                  {items.length > 0 && <span className="calendar-count" aria-hidden="true">{items.length}</span>}
                </button>
              );
            })}
          </div>

          <aside className="calendar-day-panel" aria-live="polite">
            <h3>{longDay(day, today)}</h3>
            {dayBlocked && (
              <p className="calendar-blocked-note">
                {staff
                  ? <>Bloqueado para pedidos de clientes{dayBlocked.reason ? `: ${dayBlocked.reason}` : "."}</>
                  : "Este dia não está disponível para pedidos."}
              </p>
            )}
            {dayItems.length === 0 ? (
              <p className="muted">{staff ? "Nenhum transporte neste dia." : "Nenhum transporte seu neste dia."}</p>
            ) : (
              <ul className="agenda-list">
                {dayItems.map((item) => <DayItem key={item.id} item={item} statuses={statuses} linkable={staff} />)}
              </ul>
            )}
            {canAskFor(day) && (
              <Button onClick={() => askFor(day)}>+ Pedir transporte para este dia</Button>
            )}
            {manager && day >= today && <BlockControl key={day} day={day} blocked={Boolean(dayBlocked)} />}
          </aside>
        </div>
      )}

      <RequestModal
        open={requestForm != null}
        initial={requestForm ?? emptyRequest(today, "")}
        onClose={() => setRequestForm(null)}
        isBlocked={(iso) => blockedByDay.has(iso)}
      />
    </>
  );
}
