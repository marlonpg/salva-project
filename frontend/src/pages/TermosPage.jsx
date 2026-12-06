import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AgreementStatus from "../components/AgreementStatus";
import { useAgreementStatus, useGenerateAgreement, usePeople, useTransportRequests } from "../hooks/queries";
import { documentWarning, formatDocument } from "../lib/documents";
import { dateSortKey } from "../lib/format";
import { findPersonByName, formatPhone } from "../lib/people";
import { usePermissions } from "../lib/permissions";
import { Spinner, useToast } from "../ui";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro"];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const emptyForm = () => ({
  tutor: "", cpf: "", telefone: "", email: "",
  endereco: "", bairro: "", cep: "", cidade: "",
  paciente: "", especie: "", raca: "", sexo: "", idade: "",
  data: today(), cidadeAssinatura: "Porto Alegre",
  imageConsent: ""
});

const formatCep = (value) => {
  const d = String(value || "").replace(/\D/g, "");
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : String(value || "").trim();
};

/** Fill the "Termo de autorização de transporte" and get the PDF to sign. */
export default function TermosPage() {
  const toast = useToast();
  const { canAny } = usePermissions();
  const canPeople = canAny("PEOPLE_VIEW", "REQUESTS_VIEW");
  const canRequests = canAny("REQUESTS_VIEW");
  const { data: people = [] } = usePeople({ enabled: canPeople });
  const { data: requests = [] } = useTransportRequests({ enabled: canRequests });
  const statusQuery = useAgreementStatus();
  const generate = useGenerateAgreement();
  const [searchParams, setSearchParams] = useSearchParams();

  const [form, setForm] = useState(emptyForm);
  const [result, setResult] = useState(null); // { url, file }
  const [prefilledFrom, setPrefilledFrom] = useState(null);
  const tutorRef = useRef(null);

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const activePeople = useMemo(() => people.filter((p) => p.active), [people]);

  // Fill the tutor's contact from the directory when the name matches someone (only empty fields).
  function fillFromPerson(name) {
    const person = findPersonByName(people, name);
    if (!person) return;
    setForm((current) => ({
      ...current,
      cpf: current.cpf || person.document || "",
      telefone: current.telefone || formatPhone(person.phone) || "",
      email: current.email || person.email || ""
    }));
  }

  // ?solicitacao=<id> (from the requests list): start from that request's requester and date
  const requestId = searchParams.get("solicitacao");
  useEffect(() => {
    if (!requestId || !requests.length) return;
    const request = requests.find((r) => String(r.id) === requestId);
    if (request) {
      const person = findPersonByName(people, request.requester);
      setForm({
        ...emptyForm(),
        tutor: request.requester || "",
        cpf: request.requesterIdNumber || person?.document || "",
        email: request.requesterEmail || person?.email || "",
        telefone: formatPhone(person?.phone) || "",
        data: dateSortKey(request.serviceDate) || today()
      });
      setPrefilledFrom(request);
    }
    setSearchParams((params) => { params.delete("solicitacao"); return params; }, { replace: true });
  }, [requestId, requests, people, setSearchParams]);

  // free the previous PDF when a new one replaces it or the page closes
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  async function submit(event) {
    event.preventDefault();
    const [year, month, day] = (form.data || today()).split("-");
    const fields = {
      tutor: form.tutor, cpf: form.cpf, telefone: form.telefone, email: form.email,
      endereco: form.endereco, bairro: form.bairro, cep: form.cep, cidade: form.cidade,
      paciente: form.paciente, especie: form.especie, raca: form.raca, sexo: form.sexo, idade: form.idade,
      dia: String(Number(day)), mes: MONTHS[Number(month) - 1], ano: year,
      cidadeAssinatura: form.cidadeAssinatura
    };
    try {
      const blob = await generate.mutateAsync({ fields, imageConsent: form.imageConsent });
      const slug = (form.paciente || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40);
      const name = `termo-${slug ? `${slug}-` : ""}${form.data || today()}.pdf`;
      const file = new File([blob], name, { type: "application/pdf" });
      setResult({ url: URL.createObjectURL(file), file });
      toast.success("Termo gerado");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function share() {
    try {
      await navigator.share({ files: [result.file], title: "Termo de autorização" });
    } catch (error) {
      if (error?.name !== "AbortError") toast.error("Não foi possível compartilhar. Use Baixar.");
    }
  }

  function startOver() {
    setForm(emptyForm());
    setResult(null);
    setPrefilledFrom(null);
    tutorRef.current?.focus();
  }

  const canShare = Boolean(result && navigator.canShare?.({ files: [result.file] }));
  const generatorDown = statusQuery.data && !statusQuery.data.generatorUp;
  const docWarning = documentWarning(form.cpf);

  return (
    <div className="termos-layout">
      <form className="editor-form termos-form" onSubmit={submit}>
        {prefilledFrom && (
          <p className="tab-intro">
            Preenchido a partir da solicitação “{prefilledFrom.description}”. Confira e complete os dados.
          </p>
        )}

        <fieldset className="termos-section">
          <legend>Tutor(a)</legend>
          <label>
            Nome
            <input
              ref={tutorRef}
              value={form.tutor}
              onChange={(e) => update("tutor", e.target.value)}
              onBlur={(e) => fillFromPerson(e.target.value)}
              list={canPeople ? "termos-people" : undefined}
              maxLength={200}
              autoComplete="off"
              required
            />
            {canPeople && <small className="field-hint">Escolha alguém de Pessoas para preencher CPF, telefone e email.</small>}
          </label>
          <div className="grid-2">
            <label>
              CPF
              <input
                value={form.cpf}
                onChange={(e) => update("cpf", e.target.value)}
                onBlur={(e) => update("cpf", formatDocument(e.target.value))}
                inputMode="numeric"
                maxLength={64}
                aria-invalid={docWarning ? "true" : undefined}
              />
              {docWarning && <small className="field-hint field-warn" role="alert">{docWarning}</small>}
            </label>
            <label>
              Telefone
              <input
                type="tel"
                value={form.telefone}
                onChange={(e) => update("telefone", e.target.value)}
                onBlur={(e) => update("telefone", formatPhone(e.target.value))}
                maxLength={40}
              />
            </label>
          </div>
          <label>
            Email
            <input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} maxLength={200} />
          </label>
          <label>
            Endereço
            <input value={form.endereco} onChange={(e) => update("endereco", e.target.value)} maxLength={200} autoComplete="street-address" />
          </label>
          <div className="grid-3">
            <label>
              Bairro
              <input value={form.bairro} onChange={(e) => update("bairro", e.target.value)} maxLength={200} />
            </label>
            <label>
              CEP
              <input
                value={form.cep}
                onChange={(e) => update("cep", e.target.value)}
                onBlur={(e) => update("cep", formatCep(e.target.value))}
                inputMode="numeric"
                maxLength={20}
              />
            </label>
            <label>
              Cidade
              <input value={form.cidade} onChange={(e) => update("cidade", e.target.value)} maxLength={200} />
            </label>
          </div>
        </fieldset>

        <fieldset className="termos-section">
          <legend>Paciente</legend>
          <div className="grid-2">
            <label>
              Nome do animal
              <input value={form.paciente} onChange={(e) => update("paciente", e.target.value)} maxLength={200} />
            </label>
            <label>
              Espécie
              <input value={form.especie} onChange={(e) => update("especie", e.target.value)} list="termos-species" maxLength={200} />
            </label>
          </div>
          <div className="grid-3">
            <label>
              Raça
              <input value={form.raca} onChange={(e) => update("raca", e.target.value)} maxLength={200} />
            </label>
            <label>
              Sexo
              <select value={form.sexo} onChange={(e) => update("sexo", e.target.value)}>
                <option value="">—</option>
                <option value="Macho">Macho</option>
                <option value="Fêmea">Fêmea</option>
              </select>
            </label>
            <label>
              Idade
              <input value={form.idade} onChange={(e) => update("idade", e.target.value)} placeholder="ex.: 8 anos" maxLength={200} />
            </label>
          </div>
        </fieldset>

        <fieldset className="termos-section">
          <legend>Uso de imagem</legend>
          <div className="choice-row" role="radiogroup" aria-label="Uso de imagem">
            {[
              ["SIM", "Autoriza"],
              ["NAO", "Não autoriza"],
              ["", "Deixar em branco (o tutor marca à mão)"]
            ].map(([value, label]) => (
              <label key={value || "blank"} className="checkbox-label">
                <input
                  type="radio"
                  name="imageConsent"
                  value={value}
                  checked={form.imageConsent === value}
                  onChange={() => update("imageConsent", value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="termos-section">
          <legend>Assinatura</legend>
          <div className="grid-2">
            <label>
              Cidade
              <input value={form.cidadeAssinatura} onChange={(e) => update("cidadeAssinatura", e.target.value)} maxLength={200} />
            </label>
            <label>
              Data
              <input type="date" value={form.data} onChange={(e) => update("data", e.target.value)} required />
            </label>
          </div>
          <small className="field-hint">Campos vazios saem em branco no PDF, para preencher à mão.</small>
        </fieldset>

        <div className="form-actions">
          <button type="button" className="btn" onClick={startOver} disabled={generate.isPending}>Limpar</button>
          <button type="submit" className="btn btn-primary" disabled={generate.isPending || generatorDown}>
            {generate.isPending && <Spinner />}{generate.isPending ? "Gerando..." : "Gerar PDF"}
          </button>
        </div>
      </form>

      <aside className="termos-side">
        <AgreementStatus />
        {result && (
          <section className="termos-result" aria-label="PDF gerado">
            <h3>PDF pronto</h3>
            <p className="field-hint">{result.file.name}</p>
            <div className="termos-result-actions">
              <a className="btn btn-primary" href={result.url} target="_blank" rel="noreferrer">Abrir PDF</a>
              <a className="btn" href={result.url} download={result.file.name}>Baixar</a>
              {canShare && <button type="button" className="btn" onClick={share}>Compartilhar</button>}
            </div>
            <button type="button" className="btn btn-sm" onClick={startOver}>Novo termo</button>
          </section>
        )}
      </aside>

      {canPeople && (
        <datalist id="termos-people">
          {activePeople.map((p) => <option key={p.id} value={p.name} />)}
        </datalist>
      )}
      <datalist id="termos-species">
        <option value="Canina" />
        <option value="Felina" />
      </datalist>
    </div>
  );
}
