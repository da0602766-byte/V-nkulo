"use client";
import { useRef, useState } from "react";
import { useWorkspaceDraft } from "../../components/WorkspaceDrafts";
import { readCustomValues } from "../../lib/visitor-spreadsheet";
import { first } from "../face";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { Btn, Chips, Note, Opt, Seg, Tog } from "../ui";
import { statuses, today, type Pessoa, type Raw } from "./data";
import { TRI, type Store } from "./model";

const STEPS = ["Quem é", "Na igreja", "Apoio", "Cuidado"] as const;
/** campo enviado → coluna da ficha */
const FIELDS = { nomeCompleto: "nome_completo", dataNascimento: "data_nascimento", telefone: "telefone", email: "email", dataEntrada: "data_entrada", tipoPessoa: "tipo_pessoa", endereco: "endereco", acompanhante: "acompanhante", parente: "parente", status: "status",
  ministerio: "ministerio", batizado: "batizado", certificadoBatismo: "certificado_batismo", discipulado: "discipulado", discipulador: "discipulador", oficial: "oficial", funcaoOficial: "funcao_oficial", doaADoa: "doa_a_doa", doaReceber: "doa_receber", doacoesRealizadas: "doacoes_realizadas",
  responsavelAcompanhamento: "responsavel_acompanhamento", dataProximaAcao: "data_proxima_acao", proximaAcao: "proxima_acao", observacoes: "observacoes" } as const;
type Name = keyof typeof FIELDS | "categoriaId" | "celulaId" | "categoriaNome" | "celulaNome";
const ASK = ["batizado", "certificadoBatismo", "discipulado", "oficial", "doaADoa", "doaReceber"];
function start(raw: Raw): Record<Name, string> {
  const values = Object.fromEntries(Object.entries(FIELDS).map(([name, column]) => [name, String(raw[column] ?? "") || (ASK.includes(name) ? "NAO_INFORMADO" : "")])) as Record<Name, string>;
  return { ...values, dataEntrada: values.dataEntrada || today(), tipoPessoa: values.tipoPessoa || "VISITANTE", status: values.status in statuses ? values.status : "NOVO", categoriaId: String(raw.categoria_id || ""), celulaId: String(raw.celula_id || ""), categoriaNome: String(raw.categoria_nome || ""), celulaNome: String(raw.celula_nome || "") };
}

/** Cadastro: o essencial cabe no primeiro passo, o resto pode vir depois. */
export default function VisitorForm({ store, person, step: from = 0, onClose, onDone }: { store: Store; person: Pessoa | null; step?: number; onClose: () => void; onDone: (id: string) => void }) {
  const raw = person?.raw || {}, personal = store.kind === "personal";
  const [initial] = useState(() => start(raw)), [v, setV] = useState(initial), [step, setStep] = useState(from), [flags, setFlags] = useState({ encontro: Boolean(raw.encontro_com_deus), curso: Boolean(raw.curso_membros) });
  const [custom, setCustom] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(readCustomValues(raw.campos_personalizados)).map(([id, value]) => [id, String(value)])));
  const [twins, setTwins] = useState<Raw[]>([]), [sure, setSure] = useState(false), [touched, setTouched] = useState(false), [leaving, setLeaving] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useWorkspaceDraft(touched, person ? `Ficha de ${person.nome}` : "Novo visitante");
  const set = (name: Name, value: string) => { setTouched(true); setV((current) => ({ ...current, [name]: value })); if (twins.length && ["nomeCompleto", "telefone", "email"].includes(name)) { setTwins([]); setSure(false); } };
  const go = (next: number) => { setStep(next); top.current?.scrollIntoView({ block: "nearest" }); };
  /** O que falta e em que passo está, para levar a pessoa direto ao campo. */
  const problem = (): [number, string] | null => {
    if (!v.nomeCompleto.trim()) return [0, "Escreva o nome da pessoa"];
    if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return [0, "Confira o e-mail"];
    if (!v.dataEntrada || v.dataEntrada > today()) return [0, "Confira a data de chegada"];
    if (v.dataNascimento && v.dataNascimento > today()) return [0, "Confira a data de nascimento"];
    if (v.discipulado === "SIM" && !v.discipulador.trim()) return [1, "Diga quem acompanha o discipulado"];
    if (v.oficial === "SIM" && !v.funcaoOficial.trim()) return [1, "Diga qual é a função do oficial"];
    if (v.batizado !== "SIM" && v.certificadoBatismo === "SIM") return [1, "O certificado é só para quem já se batizou"];
    if (v.dataProximaAcao && !v.proximaAcao.trim()) return [3, "Escreva o próximo passo para ter um prazo"];
    return null;
  };
  const save = async () => {
    const wrong = problem();
    if (wrong) { go(wrong[0]); say({ snd: "erro", i: "alert", t: wrong[1] }); return false; }
    if (twins.length && !sure) { say({ snd: "erro", i: "people", t: "Confira as fichas parecidas", s: "Marque que é outra pessoa para continuar" }); return false; }
    const { categoriaId, celulaId, categoriaNome, celulaNome, ...rest } = v;
    const body: Record<string, unknown> = { ...Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, value.trim()])), ...(personal ? { categoriaNome: categoriaNome.trim(), celulaNome: celulaNome.trim() } : { categoriaId, celulaId, camposPersonalizados: JSON.stringify(custom) }), encontroComDeus: flags.encontro, cursoMembros: flags.curso, confirmarDuplicidade: sure };
    try {
      const id = await store.save(person, body);
      return () => { setTouched(false); onDone(id); say({ i: person ? "check" : "sprout", snd: "ok", t: person ? "Ficha atualizada" : `${first(v.nomeCompleto)} está na lista`, s: person ? person.nome : v.telefone ? "Que tal mandar uma mensagem hoje?" : undefined }); };
    } catch (error) {
      const found = (error as { duplicates?: Raw[] }).duplicates;
      if (found?.length) { setTwins(found); setSure(false); go(0); }
      throw error;
    }
  };
  const text = (name: Name, label: string, max = 120, type = "text", more: { place?: string; note?: string; auto?: string; mode?: "tel" | "email" } = {}) => <label className={k("field")}><span>{label}</span><input type={type} value={v[name]} maxLength={type === "date" ? undefined : max} max={type === "date" && name !== "dataProximaAcao" ? today() : undefined} placeholder={more.place} inputMode={more.mode} autoComplete="off" autoCapitalize={type === "text" ? "words" : undefined} onChange={(event) => set(name, event.target.value)} />{more.note && <small className={k("mute")}>{more.note}</small>}</label>;
  const area = (name: Name, label: string, max: number, place = "") => <label className={k("field")}><span>{label}</span><textarea style={{ minHeight: 88 }} value={v[name]} maxLength={max} placeholder={place} onChange={(event) => set(name, event.target.value)} /></label>;
  const tri = (name: Name, label: string) => <div><div className={k("lab")} style={{ marginBottom: 7 }}>{label}</div><Seg label={label} items={TRI.map((item) => item[1])} at={Math.max(0, TRI.findIndex((item) => item[0] === v[name]))} go={(index) => set(name, TRI[index][0])} /></div>;
  const pick = (name: Name, label: string, none: string, items: { id: number; nome: string }[]) => <label className={k("field")}><span>{label}</span><select value={v[name]} onChange={(event) => set(name, event.target.value)}><option value="">{none}</option>{items.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select></label>;
  const close = () => { if (touched) setLeaving(true); else onClose(); };
  return <><Sheet full t={person ? "Editar ficha" : "Novo visitante"} onClose={close} step={step} steps={STEPS.length} foot={<>{step < STEPS.length - 1 && <Btn c="s" onClick={() => go(step + 1)}>{person ? "Próximo" : "Completar mais"}</Btn>}<Btn i="check" run={save}>Salvar</Btn></>}>
    <div ref={top} /><Chips label="Partes da ficha" c="edge" at={String(step)} go={(id) => go(Number(id))} items={STEPS.map((name, index) => ({ id: String(index), t: name }))} />
    <div className={k("stack")} style={{ marginTop: 14 }}>
      {step === 0 && <>{twins.length > 0 && <div className={k("card")}><b className={k("b")}>Pode ser a mesma pessoa?</b><ul style={{ margin: "8px 0 12px", padding: 0, listStyle: "none" }}>{twins.map((twin) => <li key={String(twin.id)} className={k("mute sm")}>{String(twin.nome_completo || twin.nome)} · {String(twin.telefone || twin.email || "sem contato")}</li>)}</ul><Opt on={sure} go={() => setSure(!sure)}><b className={k("b g")}>Conferi, é outra pessoa</b></Opt></div>}
        {text("nomeCompleto", "Nome completo", 120, "text", { place: "Como a pessoa se chama" })}{text("telefone", "WhatsApp", 30, "tel", { place: "(11) 90000-0000", mode: "tel" })}
        <div className={k("duo")}>{text("dataEntrada", "Chegou em", 10, "date")}{text("dataNascimento", "Nascimento", 10, "date")}</div>
        <div><div className={k("lab")} style={{ marginBottom: 7 }}>Vínculo</div><Seg label="Vínculo" items={["Visitante", "Membro"]} at={v.tipoPessoa === "MEMBRO" ? 1 : 0} go={(index) => set("tipoPessoa", index ? "MEMBRO" : "VISITANTE")} /></div>
        {text("acompanhante", "Quem recebeu", 120)}{text("email", "E-mail", 180, "email", { mode: "email" })}{text("endereco", "Endereço", 250)}{text("parente", "Parente ou contato de referência")}</>}
      {step === 1 && <><div><div className={k("lab")} style={{ marginBottom: 7 }}>Etapa</div><Chips label="Etapa" c="edge" at={v.status} go={(id) => set("status", id)} items={Object.entries(statuses).map(([id, t]) => ({ id, t }))} /></div>
        {personal ? <>{text("categoriaNome", "Categoria", 80)}{text("celulaNome", "Célula", 120)}</> : <>{pick("categoriaId", "Categoria", "Pela idade, ou sem categoria", store.categories)}{pick("celulaId", "Célula", "Ainda sem célula", store.cells)}</>}{text("ministerio", "Ministério")}
        {tri("batizado", "Já se batizou?")}{v.batizado === "SIM" || v.certificadoBatismo === "SIM" ? tri("certificadoBatismo", "Recebeu o certificado?") : null}
        {tri("discipulado", "Participa de discipulado?")}{v.discipulado === "SIM" && text("discipulador", "Quem acompanha o discipulado")}{tri("oficial", "É oficial da igreja?")}{v.oficial === "SIM" && text("funcaoOficial", "Função")}
        <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Participou do Encontro com Deus" on={flags.encontro} go={(value) => { setTouched(true); setFlags({ ...flags, encontro: value }); }} /><Tog t="Fez o curso de membros" on={flags.curso} go={(value) => { setTouched(true); setFlags({ ...flags, curso: value }); }} /></div></>}
      {step === 2 && <>{tri("doaReceber", "Precisa receber apoio?")}{v.doaReceber === "SIM" && <Note i="hands">A ficha entra em “Apoio social”, para a equipe não esquecer.</Note>}{tri("doaADoa", "Participa do Doa a Doa?")}{area("doacoesRealizadas", "Doações realizadas", 1500, "Data, itens ou valor e para quem foi")}</>}
      {step === 3 && <>{text("responsavelAcompanhamento", "Quem cuida desta pessoa")}{area("proximaAcao", "Próximo passo", 300, "Ex.: convidar para a célula do bairro")}{text("dataProximaAcao", "Até quando", 10, "date")}{area("observacoes", "Observações", 1000)}
        {store.fields.length > 0 && <h3>Campos da comunidade</h3>}
        {store.fields.map((field) => { const value = custom[field.id] ?? "", put = (next: string) => { setTouched(true); setCustom((current) => ({ ...current, [field.id]: next })); }; return <label key={field.id} className={k("field")}><span>{field.nome}</span>{field.tipo === "SIM_NAO" ? <select value={value} onChange={(event) => put(event.target.value)}><option value="">Não informado</option><option value="SIM">Sim</option><option value="NAO">Não</option></select>
          : field.tipo === "TEXTO" ? <textarea style={{ minHeight: 72 }} maxLength={2000} value={value} onChange={(event) => put(event.target.value)} /> : <input type={field.tipo === "DATA" ? "date" : field.tipo === "DATA_HORA" ? "datetime-local" : "number"} step={field.tipo === "DATA_HORA" ? "0.001" : field.tipo === "NUMERO" ? "any" : undefined} value={value} onChange={(event) => put(event.target.value)} />}</label>; })}</>}
    </div>
  </Sheet>
    {leaving && <Sheet pop t="Sair sem salvar?" onClose={() => setLeaving(false)} foot={<><Btn c="s" onClick={() => setLeaving(false)}>Continuar</Btn><Btn c="bad" onClick={() => { setTouched(false); onClose(); }}>Descartar</Btn></>}><p className={k("mute")}>O que você escreveu nesta ficha será perdido.</p></Sheet>}</>;
}
