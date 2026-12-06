// Single place that knows how to talk to the backend.

const queryApiBase = new URLSearchParams(window.location.search).get("apiBase");
if (queryApiBase) {
  localStorage.setItem("apiBaseOverride", queryApiBase);
}

// Historical override format points at /api/transport-requests; normalise to the /api root.
const transportBase = queryApiBase
  || localStorage.getItem("apiBaseOverride")
  || `${window.location.origin}/api/transport-requests`;

export const API_ROOT = transportBase.replace(/\/transport-requests\/?$/, "");

const TOKEN_KEY = "sessionToken";

export const session = {
  token: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY)
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function errorMessage(response, fallback) {
  try {
    const text = await response.text();
    if (!text) return fallback;
    try {
      const body = JSON.parse(text);
      return body.message || body.error || fallback;
    } catch {
      return text;
    }
  } catch {
    return fallback;
  }
}

/**
 * Calls API_ROOT + path with the session token. Sends `body` as JSON or `formData` as multipart.
 * Returns parsed JSON (or null for empty responses), or a Blob when `blob` is true (PDF downloads). Throws ApiError on failure; a 401 ends the session.
 */
export async function api(path, { method = "GET", body, formData, auth = true, keepalive = false, blob = false, fallbackError = "Falha na comunicação com o servidor" } = {}) {
  const headers = {};
  const token = session.token();
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      method,
      headers,
      keepalive,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined)
    });
  } catch {
    throw new ApiError("Sem conexão com o servidor. Verifique sua internet.", 0);
  }

  if (response.status === 401 && auth) {
    session.clear();
    window.location.reload();
    throw new ApiError("Sessão expirada", 401);
  }

  if (!response.ok) {
    throw new ApiError(await errorMessage(response, fallbackError), response.status);
  }

  if (blob) return response.blob();
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
