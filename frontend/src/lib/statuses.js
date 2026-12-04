// Request statuses are records managed on the Status page. Their *kind* is what the
// system understands (dashboard, filters); label, color and order are up to the team.
import { useMemo } from "react";
import { useStatuses } from "../hooks/queries";

export const kindOptions = ["DONE", "PAYMENT_PENDING", "NF_PENDING", "OPEN"];

export const kindLabels = {
  DONE: "Concluído",
  PAYMENT_PENDING: "Aguardando pagamento",
  NF_PENDING: "Aguardando nota fiscal",
  OPEN: "Em aberto (outro)"
};

export const kindHints = {
  DONE: "Serviço finalizado, nada a fazer.",
  PAYMENT_PENDING: "Entra em “Pagamentos a receber” no Painel.",
  NF_PENDING: "Entra em “Notas fiscais pendentes” no Painel.",
  OPEN: "Ainda em andamento. Entra em “Outros em aberto” no Painel."
};

export const toneOptions = ["ok", "warn", "bad", "info", "neutral"];
export const toneLabels = { ok: "Verde", warn: "Amarelo", bad: "Vermelho", info: "Azul", neutral: "Cinza" };

/** Filter values that select every status of a kind: ANY_DONE, ANY_PAYMENT_PENDING, ... */
export const kindFilter = (kind) => `ANY_${kind}`;

export const kindFilterLabels = {
  DONE: "Todos concluídos",
  PAYMENT_PENDING: "Qualquer pagamento pendente",
  NF_PENDING: "Qualquer NF pendente",
  OPEN: "Outros em aberto"
};

/** Lookups over the status list, shared by every page that shows or filters statuses. */
export function useStatusCatalog() {
  const query = useStatuses();
  const catalog = useMemo(() => {
    const list = query.data ?? [];
    const byCode = new Map(list.map((status) => [status.code, status]));
    return {
      list,
      active: list.filter((status) => status.active),
      get: (code) => byCode.get(code),
      label: (code) => byCode.get(code)?.label ?? code,
      tone: (code) => byCode.get(code)?.tone ?? "neutral",
      kind: (code) => byCode.get(code)?.kind,
      /** Does a request status match a filter value (ALL, ANY_<KIND>, or a status code)? */
      matches(code, filter) {
        if (filter === "ALL") return true;
        if (filter.startsWith("ANY_")) return byCode.get(code)?.kind === filter.slice(4);
        return code === filter;
      }
    };
  }, [query.data]);
  return { ...catalog, query };
}
