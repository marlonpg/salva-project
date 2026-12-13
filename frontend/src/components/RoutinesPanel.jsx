import { useState } from "react";
import { useRoutines, useRunRoutine, useUpdateRoutine } from "../hooks/queries";
import { formatDateTime } from "../lib/format";
import { Button, EmptyState, ErrorRetry, SkeletonRows, useToast } from "../ui";

/** What each routine does and how its number is labeled. Order = order on screen. */
const ROUTINES = {
  INVOICE_REQUESTS: {
    title: "Pedidos de nota fiscal da equipe",
    description: "No dia 1º, prepara um e-mail para cada veterinário e motorista com os transportes do mês anterior.",
    fixedMonthly: true
  },
  STOCK_EXPIRING: {
    title: "Medicamentos vencendo",
    description: "Lista os lotes vencidos ou perto de vencer que ainda têm estoque.",
    threshold: { label: "Avisar com quantos dias de antecedência", suffix: "dias" },
    internal: true
  },
  STOCK_LOW: {
    title: "Medicamentos sem estoque ou acabando",
    description: "Soma os lotes de cada medicamento (fora os vencidos) e avisa os que estão no limite ou abaixo.",
    threshold: { label: "Avisar quando o disponível for até", suffix: "(0 = só os zerados)" },
    internal: true
  },
  TEAM_TO_PAY: {
    title: "Equipe a pagar",
    description: "Lista os transportes já feitos cuja equipe ainda não foi marcada como paga, com o valor de cada pessoa.",
    threshold: { label: "Dias depois do transporte", suffix: "dias" },
    internal: true
  },
  PAYMENT_OVERDUE: {
    title: "Lembrete de pagamento para clientes",
    description: "Para cada cliente com transporte em status de “pagamento pendente” e valor em aberto, prepara um lembrete por e-mail.",
    threshold: { label: "Dias depois do transporte", suffix: "dias" }
  }
};

const frequencyLabels = { DAILY: "Todo dia", WEEKLY: "Toda segunda-feira", MONTHLY: "Todo dia 1º" };

const toDraft = (r) => ({
  enabled: r.enabled,
  frequency: r.frequency,
  threshold: r.threshold ?? "",
  recipient: r.recipient ?? ""
});

function RoutineCard({ routine, toast }) {
  const info = ROUTINES[routine.code] ?? { title: routine.code, description: "" };
  const update = useUpdateRoutine();
  const run = useRunRoutine();
  const [draft, setDraft] = useState(() => toDraft(routine));
  const [base, setBase] = useState(routine);
  if (routine !== base) {
    setBase(routine);
    setDraft(toDraft(routine));
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(routine));
  const failed = (routine.lastResult || "").startsWith("Falhou");

  async function save(next = draft) {
    try {
      await update.mutateAsync({
        code: routine.code,
        payload: {
          enabled: next.enabled,
          frequency: info.fixedMonthly ? undefined : next.frequency,
          threshold: info.threshold ? Number(next.threshold || 0) : undefined,
          recipient: info.internal ? next.recipient : undefined
        }
      });
      toast.success("Rotina salva");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function runNow() {
    try {
      const result = await run.mutateAsync(routine.code);
      toast.success(result.lastResult || "Rotina executada");
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <article className={`routine-card${routine.enabled ? "" : " is-off"}`}>
      <header>
        <div>
          <h3>{info.title}</h3>
          <p className="muted">{info.description}</p>
        </div>
        <label className="routine-switch">
          <input
            type="checkbox"
            checked={draft.enabled}
            disabled={update.isPending}
            onChange={(e) => {
              const next = { ...draft, enabled: e.target.checked };
              setDraft(next);
              save(next);
            }}
          />
          {draft.enabled ? "Ligada" : "Desligada"}
        </label>
      </header>

      <div className="routine-fields">
        <label>
          Quando
          <select
            value={draft.frequency}
            disabled={info.fixedMonthly}
            onChange={(e) => setDraft({ ...draft, frequency: e.target.value })}
          >
            {Object.entries(frequencyLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {info.threshold && (
          <label>
            {info.threshold.label}
            <span className="routine-number">
              <input
                type="number"
                min={0}
                max={365}
                value={draft.threshold}
                onChange={(e) => setDraft({ ...draft, threshold: e.target.value })}
              />
              <small className="muted">{info.threshold.suffix}</small>
            </span>
          </label>
        )}
        {info.internal && (
          <label>
            Enviar para
            <input
              type="email"
              value={draft.recipient}
              placeholder="E-mail do administrador do sistema"
              onChange={(e) => setDraft({ ...draft, recipient: e.target.value })}
            />
          </label>
        )}
      </div>

      <footer>
        <span className={failed ? "routine-result is-failed" : "routine-result muted"}>
          {routine.lastRunAt
            ? <>Última execução: {formatDateTime(routine.lastRunAt)} · {routine.lastResult}</>
            : "Ainda não rodou."}
        </span>
        <div className="routine-actions">
          {dirty && <Button size="sm" onClick={() => save()} busy={update.isPending}>Salvar</Button>}
          <Button size="sm" onClick={runNow} busy={run.isPending} busyLabel="Rodando...">Rodar agora</Button>
        </div>
      </footer>
    </article>
  );
}

/**
 * The checks the system runs by itself. They never send anything: what they find becomes
 * messages in "Para revisar", sent only after approval.
 */
export default function RoutinesPanel() {
  const toast = useToast();
  const query = useRoutines();
  const order = Object.keys(ROUTINES);
  const list = [...(query.data ?? [])].sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));

  return (
    <section className="routine-list">
      <p className="field-hint">
        As rotinas rodam sozinhas a partir das 7h (se o computador estiver desligado, rodam quando ele voltar).
        Elas só <b>preparam</b> mensagens em “Mensagens → Para revisar”: nada é enviado sem a sua aprovação.
      </p>
      {query.isPending && <SkeletonRows rows={3} />}
      <ErrorRetry query={query} />
      {query.isSuccess && !list.length && <EmptyState title="Nenhuma rotina" />}
      {list.map((routine) => <RoutineCard key={routine.code} routine={routine} toast={toast} />)}
    </section>
  );
}
