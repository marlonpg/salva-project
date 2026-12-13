// Data layer: every server read/write goes through these hooks so caching,
// background refresh and cache invalidation behave the same everywhere.
import { useCallback, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";

export const keys = {
  session: ["session"],
  requests: ["transport-requests"],
  expenses: ["expenses"],
  loginRequests: ["login-requests"],
  statuses: ["statuses"],
  medications: ["medications"],
  people: ["people"],
  users: ["users"],
  roles: ["roles"]
};

/* ---------- Undoable deletes ---------- */

// Deleting hides the item at once and only calls the server after the undo window,
// like Gmail. Items waiting for deletion are filtered out of the list queries.
const UNDO_WINDOW_MS = 6000;
const pendingDeletes = new Map(); // "<queryKey>:<id>" -> { timer, commit }
const pendingKey = (queryKey, id) => `${queryKey.join("/")}:${id}`;

// Lists subscribe to this version so they re-filter the moment an item is hidden or restored.
// (Rewriting the cached list doesn't work: structural sharing keeps the old reference.)
let pendingVersion = 0;
const pendingListeners = new Set();
const subscribePending = (listener) => { pendingListeners.add(listener); return () => pendingListeners.delete(listener); };
const pendingSnapshot = () => pendingVersion;
function pendingChanged() {
  pendingVersion += 1;
  pendingListeners.forEach((listener) => listener());
}

/** A `select` for list queries that leaves out items waiting for deletion. */
function useHidePendingDeletes(queryKey) {
  const version = useSyncExternalStore(subscribePending, pendingSnapshot);
  const prefix = queryKey.join("/");
  return useCallback(
    (list) => (list || []).filter((item) => !pendingDeletes.has(`${prefix}:${item.id}`)),
    [prefix, version]
  );
}

// Closing the tab inside the undo window still deletes (keepalive lets the request finish).
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    pendingDeletes.forEach((entry) => { clearTimeout(entry.timer); entry.commit(true); });
    pendingDeletes.clear();
  });
}

/**
 * Returns remove(item, { message, onError }) that hides `item` now, shows an undo toast,
 * and deletes it on the server when the toast expires.
 */
function useUndoableDelete(queryKey, pathFor, alsoRefresh = []) {
  const queryClient = useQueryClient();

  return (item, { toast, message, errorMessage }) => {
    const key = pendingKey(queryKey, item.id);
    const commit = (keepalive = false) => api(pathFor(item.id), { method: "DELETE", keepalive })
      .then(() => {
        // Drop it from the cache before un-hiding, so it doesn't flash back until the refetch.
        queryClient.setQueryData(queryKey, (list) => (Array.isArray(list) ? list.filter((x) => x.id !== item.id) : list));
      })
      .catch((error) => toast.error(error?.status === 409 ? error.message : errorMessage))
      .finally(() => {
        pendingDeletes.delete(key);
        pendingChanged();
        if (!keepalive) {
          queryClient.invalidateQueries({ queryKey });
          alsoRefresh.forEach((other) => queryClient.invalidateQueries({ queryKey: other }));
        }
      });
    const timer = setTimeout(() => commit(), UNDO_WINDOW_MS);
    pendingDeletes.set(key, { timer, commit });
    pendingChanged();

    toast.action(message, "Desfazer", () => {
      const entry = pendingDeletes.get(key);
      if (!entry) return;
      clearTimeout(entry.timer);
      pendingDeletes.delete(key);
      pendingChanged();
    }, UNDO_WINDOW_MS);
  };
}

/* ---------- Session ---------- */

export function useSession() {
  return useQuery({
    queryKey: keys.session,
    queryFn: () => api("/auth/validate"),
    staleTime: Infinity
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" })
  });
}

/* ---------- Transport requests ---------- */


export function useTransportRequests({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.requests,
    queryFn: () => api("/transport-requests", { fallbackError: "Falha ao carregar solicitações" }),
    select: useHidePendingDeletes(keys.requests)
  });
}

export function useSaveTransportRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => api(id ? `/transport-requests/${id}` : "/transport-requests", {
      method: id ? "PUT" : "POST",
      body: payload,
      fallbackError: "Falha ao salvar solicitação"
    }),
    // stock depends on what requests used; new names become people
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.requests }),
      queryClient.invalidateQueries({ queryKey: keys.medications }),
      queryClient.invalidateQueries({ queryKey: keys.people })
    ])
  });
}

/** remove(row, { toast, message, errorMessage }) with a 6s undo window. */
export const useUndoableDeleteTransportRequest = () =>
  useUndoableDelete(keys.requests, (id) => `/transport-requests/${id}`, [keys.medications]);

export function useImportSheet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file) => {
      const formData = new FormData();
      formData.append("file", file);
      return api("/import/sheet", { method: "POST", formData, fallbackError: "Falha ao importar arquivo" });
    },
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.requests }),
      queryClient.invalidateQueries({ queryKey: keys.people })
    ])
  });
}

/* ---------- People (requesters and team members) ---------- */


export function usePeople({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.people,
    queryFn: () => api("/people", { fallbackError: "Falha ao carregar pessoas" }),
    select: useHidePendingDeletes(keys.people)
  });
}

export function useSavePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => api(id ? `/people/${id}` : "/people", {
      method: id ? "PUT" : "POST",
      body: payload,
      fallbackError: "Falha ao salvar pessoa"
    }),
    // a rename/correction is copied onto the person's requests
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.people }),
      queryClient.invalidateQueries({ queryKey: keys.requests })
    ])
  });
}

/** remove(person, { toast, message, errorMessage }) with a 6s undo window. */
export const useUndoableDeletePerson = () =>
  useUndoableDelete(keys.people, (id) => `/people/${id}`);

/* ---------- Request statuses (managed in the app) ---------- */

export function useStatuses() {
  return useQuery({
    queryKey: keys.statuses,
    queryFn: () => api("/statuses", { fallbackError: "Falha ao carregar status" }),
    staleTime: 5 * 60 * 1000
  });
}

export function useSaveStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => api(id ? `/statuses/${id}` : "/statuses", {
      method: id ? "PUT" : "POST",
      body: payload,
      fallbackError: "Falha ao salvar status"
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.statuses })
  });
}

export function useDeleteStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api(`/statuses/${id}`, { method: "DELETE", fallbackError: "Falha ao excluir status" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.statuses })
  });
}

/** Moves statuses instantly in the cache; rolls back if the server rejects it. */
export function useReorderStatuses() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids) => api("/statuses/order", { method: "PUT", body: ids, fallbackError: "Falha ao reordenar" }),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: keys.statuses });
      const previous = queryClient.getQueryData(keys.statuses);
      if (previous) {
        const byId = new Map(previous.map((s) => [s.id, s]));
        queryClient.setQueryData(keys.statuses, ids.map((id) => byId.get(id)).filter(Boolean));
      }
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(keys.statuses, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.statuses })
  });
}

/* ---------- Medication stock ---------- */


/* ---------- Agenda ---------- */

/** Transports dated from..to (inclusive). Keyed under the requests so saving one refreshes it. */
export function useAgenda(from, to) {
  return useQuery({
    queryKey: [...keys.requests, "agenda", from, to],
    queryFn: () => api(`/agenda?from=${from}&to=${to}`, { fallbackError: "Falha ao carregar a agenda" }),
    placeholderData: (previous) => previous
  });
}

export function useMedications({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.medications,
    queryFn: () => api("/medications", { fallbackError: "Falha ao carregar estoque" }),
    select: useHidePendingDeletes(keys.medications)
  });
}

export function useSaveMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => api(id ? `/medications/${id}` : "/medications", {
      method: id ? "PUT" : "POST",
      body: payload,
      fallbackError: "Falha ao salvar medicamento"
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.medications })
  });
}

/** remove(medication, { toast, message, errorMessage }) with a 6s undo window. */
export const useUndoableDeleteMedication = () =>
  useUndoableDelete(keys.medications, (id) => `/medications/${id}`);

/* ---------- Expenses ---------- */


export function useExpenses({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.expenses,
    queryFn: () => api("/expenses", { fallbackError: "Falha ao carregar despesas" }),
    select: useHidePendingDeletes(keys.expenses)
  });
}

export function useSaveExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => api(id ? `/expenses/${id}` : "/expenses", {
      method: id ? "PUT" : "POST",
      body: payload,
      fallbackError: "Falha ao salvar despesa"
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.expenses })
  });
}

/** remove(expense, { toast, message, errorMessage }) with a 6s undo window. */
export const useUndoableDeleteExpense = () =>
  useUndoableDelete(keys.expenses, (id) => `/expenses/${id}`);

/** Flips "pago" instantly in the cache and rolls back if the server rejects it. */
export function useToggleExpensePaid() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (expense) => api(`/expenses/${expense.id}`, {
      method: "PUT",
      body: { ...expense, pago: !expense.pago, occurrences: null },
      fallbackError: "Falha ao atualizar despesa"
    }),
    onMutate: async (expense) => {
      await queryClient.cancelQueries({ queryKey: keys.expenses });
      const previous = queryClient.getQueryData(keys.expenses);
      queryClient.setQueryData(keys.expenses, (list = []) =>
        list.map((item) => (item.id === expense.id ? { ...item, pago: !expense.pago } : item)));
      return { previous };
    },
    onError: (_error, _expense, context) => {
      if (context?.previous) queryClient.setQueryData(keys.expenses, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.expenses })
  });
}

/* ---------- Admin: access requests ---------- */

export function useLoginRequests({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.loginRequests,
    queryFn: () => api("/admin/login-requests/history", { fallbackError: "Falha ao carregar solicitações de acesso" })
  });
}

function useLoginRequestAction(action, fallbackError) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api(`/admin/login-requests/${id}/${action}`, { method: "POST", fallbackError }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.loginRequests })
  });
}

export const useApproveLoginRequest = () => {
  // approving creates the user account (and maybe a person)
  const queryClient = useQueryClient();
  const mutation = useLoginRequestAction("approve", "Falha ao aprovar");
  return {
    ...mutation,
    mutateAsync: (id) => mutation.mutateAsync(id).then((result) => {
      queryClient.invalidateQueries({ queryKey: keys.users });
      queryClient.invalidateQueries({ queryKey: keys.people });
      return result;
    })
  };
};

/* ---------- Admin: users and roles ---------- */

export function useUsers({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.users,
    queryFn: () => api("/admin/users", { fallbackError: "Falha ao carregar usuários" })
  });
}

export function useRoles({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.roles,
    queryFn: () => api("/admin/roles", { fallbackError: "Falha ao carregar perfis" })
  });
}

function useAccessMutation(request, fallbackError) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args) => {
      const { path, method, body } = request(args);
      return api(path, { method, body, fallbackError });
    },
    // roles/users affect each other's counts, people get linked, and my own permissions may change
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.users }),
      queryClient.invalidateQueries({ queryKey: keys.roles }),
      queryClient.invalidateQueries({ queryKey: keys.people }),
      queryClient.invalidateQueries({ queryKey: keys.session })
    ])
  });
}

export const useSaveUser = () =>
  useAccessMutation(({ id, payload }) => ({ path: `/admin/users/${id}`, method: "PUT", body: payload }), "Falha ao salvar usuário");

export const useLinkUserPerson = () =>
  useAccessMutation(({ id, personId }) => ({ path: `/admin/users/${id}/person`, method: "PUT", body: { personId } }), "Falha ao vincular pessoa");

export const useSaveRole = () =>
  useAccessMutation(({ id, payload }) => ({
    path: id ? `/admin/roles/${id}` : "/admin/roles", method: id ? "PUT" : "POST", body: payload
  }), "Falha ao salvar perfil");

export const useDeleteRole = () =>
  useAccessMutation((id) => ({ path: `/admin/roles/${id}`, method: "DELETE" }), "Falha ao excluir perfil");
export const useRejectLoginRequest = () => useLoginRequestAction("reject", "Falha ao rejeitar");

/* ---------- Admin: backups ---------- */

export function useBackups() {
  return useQuery({
    queryKey: ["backups"],
    queryFn: () => api("/admin/backups", { fallbackError: "Falha ao carregar backups" })
  });
}

export function useCreateBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api("/admin/backups", { method: "POST", fallbackError: "Falha ao criar backup" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["backups"] })
  });
}

/* ---------- Termos (agreement PDFs) ---------- */

/** Is the PDF generator up, and is its Telegram bot connected? */
export function useAgreementStatus({ enabled = true } = {}) {
  return useQuery({
    queryKey: ["agreement-status"],
    queryFn: () => api("/agreements/status"),
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000
  });
}

/** { fields, imageConsent } -> PDF Blob */
export function useGenerateAgreement() {
  return useMutation({
    mutationFn: (payload) => api("/agreements/pdf", { method: "POST", body: payload, blob: true, fallbackError: "Falha ao gerar o PDF" })
  });
}

/* ---------- Notas fiscais ---------- */

const invoiceKeys = {
  all: ["invoices"],
  list: (direction) => ["invoices", direction],
  clientPending: ["invoices", "client-pending"]
};

/** direction: FROM_TEAM (notas da equipe) or TO_CLIENT (notas emitidas para clientes). */
export function useInvoices(direction) {
  return useQuery({
    queryKey: invoiceKeys.list(direction),
    queryFn: () => api(`/invoices?direction=${direction}`, { fallbackError: "Falha ao carregar notas fiscais" }),
    select: useHidePendingDeletes(invoiceKeys.list(direction))
  });
}

export function useClientPendingInvoices() {
  return useQuery({
    queryKey: invoiceKeys.clientPending,
    queryFn: () => api("/invoices/client-pending", { fallbackError: "Falha ao carregar notas pendentes" })
  });
}

function useInvoiceMutation(mutationFn, alsoRefresh = []) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => Promise.all([invoiceKeys.all, ...alsoRefresh].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  });
}

/** month "2026-11" -> { created, alreadyPrepared, withoutEmail, unlinkedRows } */
export const usePrepareInvoices = () => useInvoiceMutation(
  (month) => api("/invoices/prepare", { method: "POST", body: { month }, fallbackError: "Falha ao preparar o mês" }),
  [notificationKeys.all]
);

export const useUpdateInvoice = () => useInvoiceMutation(
  ({ id, payload }) => api(`/invoices/${id}`, { method: "PUT", body: payload, fallbackError: "Falha ao salvar a nota" })
);

/** remove(invoice, { toast, message, errorMessage }) with a 6s undo window, like the other lists. */
export const useUndoableDeleteInvoice = (direction) =>
  useUndoableDelete(invoiceKeys.list(direction), (id) => `/invoices/${id}`, [invoiceKeys.clientPending, notificationKeys.all]);

export const useUploadInvoiceFile = () => useInvoiceMutation(({ id, file }) => {
  const formData = new FormData();
  formData.append("file", file);
  return api(`/invoices/${id}/files`, { method: "POST", formData, fallbackError: "Falha ao enviar o arquivo" });
});

export const useDeleteInvoiceFile = () => useInvoiceMutation(
  ({ id, fileId }) => api(`/invoices/${id}/files/${fileId}`, { method: "DELETE", fallbackError: "Falha ao excluir o arquivo" })
);

export const downloadInvoiceFile = (id, fileId) =>
  api(`/invoices/${id}/files/${fileId}`, { blob: true, fallbackError: "Falha ao baixar o arquivo" });

/** Records the nota issued to a client and optionally changes the request status. */
export const useIssueClientInvoice = () => useInvoiceMutation(
  (payload) => api("/invoices/client", { method: "POST", body: payload, fallbackError: "Falha ao registrar a nota" }),
  [keys.requests]
);

/* ---------- Notificações ---------- */

const notificationKeys = {
  all: ["notifications"],
  pendingCount: ["notifications", "pending-count"]
};

export function useNotifications() {
  return useQuery({
    queryKey: notificationKeys.all,
    queryFn: () => api("/notifications", { fallbackError: "Falha ao carregar notificações" })
  });
}

/** Messages waiting for approval (badge in the menu). */
export function usePendingNotificationCount({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: notificationKeys.pendingCount,
    queryFn: () => api("/notifications/pending-count"),
    select: (data) => data?.pending ?? 0,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000
  });
}

function useNotificationMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // sending moves the invoice from "pendente" to "solicitada"
    onSuccess: () => Promise.all([notificationKeys.all, invoiceKeys.all, keys.people]
      .map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  });
}

export const useUpdateNotification = () => useNotificationMutation(
  ({ id, payload }) => api(`/notifications/${id}`, { method: "PUT", body: payload, fallbackError: "Falha ao salvar a mensagem" })
);

export const useSendNotification = () => useNotificationMutation(
  (id) => api(`/notifications/${id}/send`, { method: "POST", fallbackError: "Falha ao enviar" })
);

export const useDiscardNotification = () => useNotificationMutation(
  (id) => api(`/notifications/${id}/discard`, { method: "POST", fallbackError: "Falha ao descartar" })
);

/* ---------- Client requests (asked on the Agenda, answered in Solicitações) ---------- */

const pendingRequestsKey = [...keys.requests, "pending"];

/** A client asks for a transport; it waits for approval. */
export function useClientRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => api("/agenda/requests", { method: "POST", body: payload, fallbackError: "Falha ao enviar o pedido" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.requests })
  });
}

export function usePendingClientRequests({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: pendingRequestsKey,
    queryFn: () => api("/transport-requests/pending", { fallbackError: "Falha ao carregar pedidos" })
  });
}

function useAnswerRequest(action, fallbackError) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => api(`/transport-requests/${id}/${action}`, {
      method: "POST", body: action === "reject" ? { reason } : undefined, fallbackError
    }),
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.requests }),
      queryClient.invalidateQueries({ queryKey: notificationKeys.all })
    ])
  });
}

export const useApproveRequest = () => useAnswerRequest("approve", "Falha ao aprovar");
export const useRejectRequest = () => useAnswerRequest("reject", "Falha ao recusar");

/* ---------- Routines (Notificações > Rotinas) ---------- */

const routinesKey = [...notificationKeys.all, "routines"];

export function useRoutines() {
  return useQuery({
    queryKey: routinesKey,
    queryFn: () => api("/notifications/routines", { fallbackError: "Falha ao carregar rotinas" })
  });
}

export function useUpdateRoutine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, payload }) => api(`/notifications/routines/${code}`, { method: "PUT", body: payload, fallbackError: "Falha ao salvar a rotina" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: routinesKey })
  });
}

/** Running one may prepare messages (and notas fiscais), so those refresh too. */
export function useRunRoutine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code) => api(`/notifications/routines/${code}/run`, { method: "POST", fallbackError: "Falha ao rodar a rotina" }),
    onSuccess: () => Promise.all([notificationKeys.all, invoiceKeys.all]
      .map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  });
}

/* ---------- Blocked dates (calendar) ---------- */

const blockedKey = ["agenda-blocked"];

export function useBlockedDates(from, to) {
  return useQuery({
    queryKey: [...blockedKey, from, to],
    queryFn: () => api(`/agenda/blocked?from=${from}&to=${to}`, { fallbackError: "Falha ao carregar dias bloqueados" }),
    placeholderData: (previous) => previous
  });
}

export function useBlockDay() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ day, reason }) => api(`/agenda/blocked/${day}`, { method: "PUT", body: { reason }, fallbackError: "Falha ao bloquear o dia" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: blockedKey })
  });
}

export function useUnblockDay() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (day) => api(`/agenda/blocked/${day}`, { method: "DELETE", fallbackError: "Falha ao desbloquear o dia" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: blockedKey })
  });
}
