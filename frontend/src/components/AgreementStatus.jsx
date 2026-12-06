import { useAgreementStatus } from "../hooks/queries";
import { Spinner } from "../ui";

/**
 * Is the PDF generator up, and is its Telegram bot talking to Telegram?
 * State is always text + symbol, never color alone.
 */
export default function AgreementStatus({ compact = false }) {
  const statusQuery = useAgreementStatus();
  const status = statusQuery.data;
  const telegram = status?.telegram;

  let generator;
  if (statusQuery.isPending) generator = { tone: "muted", icon: "…", text: "Verificando o gerador de termos…" };
  else if (statusQuery.isError) generator = { tone: "bad", icon: "✕", text: statusQuery.error.message };
  else if (status.generatorUp) generator = { tone: "ok", icon: "✓", text: "Gerador de termos no ar" };
  else generator = { tone: "bad", icon: "✕", text: "Gerador de termos fora do ar" };

  let bot = null;
  if (status?.generatorUp) {
    if (!telegram?.enabled) bot = { tone: "muted", icon: "–", text: "Bot do Telegram desligado" };
    else if (telegram.connected && telegram.polling) bot = { tone: "ok", icon: "✓", text: `Bot do Telegram @${telegram.username} conectado` };
    else if (telegram.connected) bot = { tone: "warn", icon: "!", text: `Bot @${telegram.username} conectado, mas não está recebendo mensagens` };
    else bot = { tone: "bad", icon: "✕", text: telegram.error || "Bot do Telegram sem conexão" };
  }

  return (
    <section className={`service-status${compact ? " compact" : ""}`} aria-live="polite">
      <ul>
        {[generator, bot].filter(Boolean).map((item) => (
          <li key={item.text} className={`service-${item.tone}`}>
            <span className="service-icon" aria-hidden="true">{item.icon}</span>
            {item.text}
          </li>
        ))}
      </ul>
      {status && !status.generatorUp && (
        <small className="field-hint">
          No computador do sistema, rode <code>start-salva.bat</code> (ele liga o gerador junto com o resto).
        </small>
      )}
      <button type="button" className="btn btn-sm" onClick={() => statusQuery.refetch()} disabled={statusQuery.isFetching}>
        {statusQuery.isFetching && <Spinner />}Verificar de novo
      </button>
    </section>
  );
}
