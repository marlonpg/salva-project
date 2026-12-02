import { useEffect, useState } from "react";
import { Spinner } from "./ui";

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18 8h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2Zm-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm3.1-9H8.9V6a3.1 3.1 0 0 1 6.2 0v2Z" fill="currentColor" />
    </svg>
  );
}

export default function LoginPage({ onSuccess, apiBase }) {
  const params = new URLSearchParams(window.location.search);
  const magicEmail = params.get("verifyEmail") || "";
  const magicCode = params.get("code") || "";

  const [mode, setMode] = useState(magicEmail && magicCode ? "verifying" : "request");
  const [email, setEmail] = useState(magicEmail);
  const [code, setCode] = useState(magicCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const authApiBase = apiBase.replace("/transport-requests", "");

  useEffect(() => {
    if (mode === "verifying") {
      autoVerify();
    }
  }, []);

  async function autoVerify() {
    try {
      const response = await fetch(`${authApiBase}/auth/verify-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: magicEmail.trim(), code: magicCode.trim() })
      });

      if (!response.ok) {
        setMode("verify");
        setError("Link inválido ou expirado. Insira o código manualmente.");
        return;
      }

      const data = await response.json();
      localStorage.setItem("sessionToken", data.token);
      window.history.replaceState({}, "", window.location.pathname);
      onSuccess();
    } catch {
      setMode("verify");
      setError("Erro ao verificar. Insira o código manualmente.");
    }
  }

  async function handleRequestAccess(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${authApiBase}/auth/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() })
      });

      if (!response.ok) throw new Error("Não foi possível enviar a solicitação. Tente novamente.");
      setMessage("Solicitação enviada! Você receberá um link por email assim que for aprovado.");
      setMode("verify");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCode(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${authApiBase}/auth/verify-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: code.trim() })
      });

      if (!response.ok) throw new Error("Código inválido ou expirado.");
      const data = await response.json();
      localStorage.setItem("sessionToken", data.token);
      onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app-shell login-shell">
      <div className="login-card">
        <header className="login-brand">
          <div className="login-logo"><LockIcon /></div>
          <h1 style={{ margin: 0 }}>Acesso ao Sistema</h1>
          <p style={{ color: "var(--muted)", margin: "6px 0 0" }}>
            {mode === "verify" ? "Digite o código de 6 dígitos" : "Digite seu email para solicitar acesso"}
          </p>
        </header>

        <section className="table-section">
          {mode === "verifying" ? (
            <div className="verifying" role="status">
              <Spinner />
              <p style={{ margin: 0 }}>Verificando seu acesso...</p>
            </div>
          ) : mode === "request" ? (
            <form className="editor-form" onSubmit={handleRequestAccess} key="request">
              <h2>Solicitar Acesso</h2>
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                autoFocus
                aria-label="Email"
                placeholder="seu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              {error && <p className="state-message error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading && <Spinner />}{loading ? "Enviando..." : "Enviar Código"}
              </button>
            </form>
          ) : (
            <form className="editor-form" onSubmit={handleVerifyCode} key="verify">
              <h2>Verificar Código</h2>
              {message && <p className="state-message success" role="status">{message}</p>}
              <input
                className="code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                aria-label="Código"
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
                maxLength="6"
              />
              {error && <p className="state-message error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading && <Spinner />}{loading ? "Verificando..." : "Verificar"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => { setMode("request"); setError(""); setMessage(""); }}
                disabled={loading}
              >
                Voltar
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
