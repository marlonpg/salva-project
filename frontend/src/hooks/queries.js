// Data layer: every server read/write goes through these hooks so caching,
// background refresh and cache invalidation behave the same everywhere.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";

export const keys = {
  session: ["session"],
  requests: ["transport-requests"],
  expenses: ["expenses"],
  loginRequests: ["login-requests"],
  statuses: ["statuses"]
};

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

export function useTransportRequests() {
  return useQuery({
    queryKey: keys.requests,
    queryFn: () => api("/transport-requests", { fallbackError: "Falha ao carregar solicitações" })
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.requests })
  });
}

export function useDeleteTransportRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api(`/transport-requests/${id}`, { method: "DELETE", fallbackError: "Falha ao excluir solicitação" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.requests })
  });
}

export function useImportSheet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file) => {
      const formData = new FormData();
      formData.append("file", file);
      return api("/import/sheet", { method: "POST", formData, fallbackError: "Falha ao importar arquivo" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.requests })
  });
}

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

/* ---------- Expenses ---------- */

export function useExpenses() {
  return useQuery({
    queryKey: keys.expenses,
    queryFn: () => api("/expenses", { fallbackError: "Falha ao carregar despesas" })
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

export function useDeleteExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api(`/expenses/${id}`, { method: "DELETE", fallbackError: "Falha ao excluir despesa" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.expenses })
  });
}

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

export const useApproveLoginRequest = () => useLoginRequestAction("approve", "Falha ao aprovar");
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
