"use client";
import { useRef, useState } from "react";
import AppIcon from "./AppIcon";
import RequestTrack from "./RequestTrack";
import { RequestReaderList, useRequestReaders } from "./RequestReaders";
import Sheet from "./Sheet";
import SlideConfirm from "./SlideConfirm";
import { REQUEST_KINDS, REQUEST_LOOK, defaultReach, isCare, reachVisibility, type RequestKind, type RequestReach } from "../lib/request-look";

export type AudienceOptions = {
  usuarios: Array<{ id: number; nome: string; papel: string }>;
  ministerios: Array<{ id: number; nome: string }>;
  papeis: string[]; allowAllMembers: boolean;
};
export type RequestDraft = {
  kind: RequestKind | ""; title: string; text: string; place: string; contact: "SISTEMA" | "WHATSAPP" | "TELEFONE";
  phone: boolean; when: string; availability: string; reach: RequestReach; audience: string[];
};
export const newRequestDraft = (kind: RequestKind | "" = ""): RequestDraft => ({
  kind, title: "", text: "", place: "", contact: "SISTEMA", phone: false, when: "", availability: "",
  reach: kind ? defaultReach(kind) : "EQUIPE", audience: [],
});

const CONTACTS = [
  { id: "SISTEMA", icon: "chat", label: "Pelo Vínkulo", hint: "Aqui mesmo, no pedido" },
  { id: "WHATSAPP", icon: "phone", label: "WhatsApp", hint: "No seu número cadastrado" },
  { id: "TELEFONE", icon: "phone", label: "Telefone", hint: "Uma ligação" },
] as const;
const TITLES = ["Do que você precisa?", "Conte para a gente", "Como falamos com você?", "Confira antes de enviar"];
const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();
const roleLabel = (value: string) => ({ MEMBRO: "Membros", LIDER: "Líderes", PASTOR: "Pastores", ADMIN_COMUNIDADE: "Administradores" } as Record<string, string>)[value] || value;
const target = (key: string) => { const [type, raw] = key.split(":"); return type === "USUARIO" || type === "MINISTERIO" ? { type, id: Number(raw) } : { type, value: raw }; };

/** Pedido em quatro passos: o que é, o texto, o contato e quem vai ler. */
export default function RequestComposer({ draft, onDraft, audienceOptions, hasPhone, onClose, onSent, onTrack }: {
  draft: RequestDraft; onDraft: (draft: RequestDraft) => void; audienceOptions: AudienceOptions; hasPhone: boolean;
  onClose: (sent: boolean) => void; onSent: (id: number) => void; onTrack: (id: number) => void;
}) {
  const [step, setStep] = useState(draft.kind ? 2 : 1);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(0);
  const sending = useRef(false);
  const kind = draft.kind || "ORACAO";
  const look = REQUEST_LOOK[kind];
  const set = (change: Partial<RequestDraft>) => onDraft({ ...draft, ...change });
  const readers = useRequestReaders(kind, draft.reach === "PASTORES", step === 4 && draft.reach !== "ESCOLHER" && !sent);
  const written = draft.title.trim().length >= 3 && draft.text.trim().length >= 10;
  const needsPhone = draft.contact !== "SISTEMA" && !draft.phone;
  const nobody = draft.reach === "ESCOLHER" && !draft.audience.length;

  function pick(next: RequestKind) {
    onDraft({ ...draft, kind: next, reach: defaultReach(next), audience: [] });
    setStep(2);
  }

  async function send() {
    if (sending.current || !written || nobody) return;
    sending.current = true; setSaving(true); setError("");
    try {
      const response = await fetch("/api/pilot/solicitacoes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: kind, titulo: draft.title.trim(), descricao: draft.text.trim(), localizacao: draft.place.trim(),
          preferenciaContato: draft.contact, disponibilidade: draft.availability.trim(),
          dataPreferencial: draft.when ? new Date(draft.when).toISOString() : "", contatoAutorizado: draft.phone,
          visibilidade: reachVisibility(kind, draft.reach),
          audience: draft.reach === "ESCOLHER" ? draft.audience.map(target) : undefined,
        }),
      });
      const payload = await response.json().catch(() => ({})) as { id?: number; error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível enviar seu pedido.");
      setSent(Number(payload.id) || -1);
      onSent(Number(payload.id));
    } catch (failure) {
      setError(failure instanceof TypeError ? "Sem conexão no momento." : (failure as Error).message);
      sending.current = false;
    } finally { setSaving(false); }
  }

  if (sent) return <Sheet title="Pedido enviado" onClose={() => onClose(true)}>
    <div className="v-sheet-body rq-body rq-sent" role="status">
      <div className="rq-seal" aria-hidden="true"><i /><i /><AppIcon name="lock" size={38} /></div>
      <h3>Seu pedido está em boas mãos</h3>
      <p>Você recebe um aviso a cada novidade.</p>
      <div className="rq-card"><b>{draft.title.trim()}</b><RequestTrack item={{ tipo: kind, status: "ABERTA" }} /></div>
    </div>
    <footer className="v-sheet-foot"><button type="button" className="v-btn act" onClick={() => (sent > 0 ? onTrack(sent) : onClose(true))}>Acompanhar pedido</button></footer>
  </Sheet>;

  const people = audienceOptions.usuarios.filter((person) => plain(person.nome).includes(plain(search))).slice(0, 40);
  const toggle = (key: string) => set({ audience: draft.audience.includes(key) ? draft.audience.filter((item) => item !== key) : [...draft.audience, key] });
  const choice = (key: string, label: string, detail = "") => <button key={key} type="button" className="rq-pick" aria-pressed={draft.audience.includes(key)} disabled={saving} onClick={() => toggle(key)}>
    <span><b>{label}</b>{detail && <small>{detail}</small>}</span><i><AppIcon name="check" size={15} /></i></button>;

  return <Sheet title={TITLES[step - 1]} step={step} steps={4} busy={saving} onClose={() => onClose(false)}
    onBack={step > 1 ? () => { setError(""); setStep(step - 1); } : undefined}>
    {step === 1 && <div className="v-sheet-body rq-body">
      <div className="rq-options">{REQUEST_KINDS.map((id) => <button key={id} type="button" className="rq-option" aria-pressed={draft.kind === id} onClick={() => pick(id)}>
        <span className="rq-icon"><AppIcon name={REQUEST_LOOK[id].icon} size={22} /></span><span><b>{REQUEST_LOOK[id].label}</b><small>{REQUEST_LOOK[id].hint}</small></span><AppIcon name="next" size={18} /></button>)}</div>
    </div>}

    {step === 2 && <form className="rq-form" onSubmit={(event) => { event.preventDefault(); if (written) setStep(3); }}>
      <div className="v-sheet-body rq-body">
        <button type="button" className="rq-kind" onClick={() => setStep(1)}><AppIcon name={look.icon} size={20} /><b>{look.label}</b><span>Trocar</span></button>
        <label className="v-field">Resumo
          <input autoFocus value={draft.title} minLength={3} maxLength={120} required placeholder={kind === "ORACAO" ? "Ex.: Oração pela minha família" : "Resuma em poucas palavras"} onChange={(event) => set({ title: event.target.value })} />
        </label>
        <label className="v-field">O que está acontecendo?
          <textarea value={draft.text} rows={5} minLength={10} maxLength={2000} required placeholder="Escreva no seu tempo. Pode ser curto." onChange={(event) => set({ text: event.target.value })} />
        </label>
        <p className="rq-under"><span><AppIcon name="lock" size={16} />Só quem você escolher lê</span><span>{draft.text.length}/2000</span></p>
      </div>
      <footer className="v-sheet-foot"><button type="submit" className="v-btn act" disabled={!written}>Continuar</button></footer>
    </form>}

    {step === 3 && <form className="rq-form" onSubmit={(event) => { event.preventDefault(); if (!needsPhone) setStep(4); }}>
      <div className="v-sheet-body rq-body">
        <div className="rq-options" role="group" aria-label="Preferência de contato">{CONTACTS.map((item) => <button key={item.id} type="button" className="rq-option" aria-pressed={draft.contact === item.id} disabled={item.id !== "SISTEMA" && !hasPhone} onClick={() => set({ contact: item.id })}>
          <span className="rq-icon"><AppIcon name={item.icon} size={22} /></span><span><b>{item.label}</b><small>{item.id !== "SISTEMA" && !hasPhone ? "Precisa de um telefone no seu perfil" : item.hint}</small></span><i className="rq-radio" /></button>)}</div>
        <label className="rq-toggle"><span><b>Mostrar meu telefone neste pedido</b><small>{!hasPhone ? "Cadastre um telefone no seu perfil para usar" : draft.phone ? "Quem vai ler poderá ver seu número" : "Seu número fica oculto para todos"}</small></span>
          <input type="checkbox" role="switch" checked={draft.phone} disabled={!hasPhone} onChange={(event) => set({ phone: event.target.checked })} /></label>
        {needsPhone && <p className="v-note warn"><AppIcon name="info" size={20} /><span>Para receber {draft.contact === "WHATSAPP" ? "mensagem no WhatsApp" : "uma ligação"}, autorize o telefone acima.</span></p>}
        {kind === "VISITA" && <label className="v-field"><span>Quando seria bom? <small>(opcional)</small></span>
          <input type="datetime-local" value={draft.when} onChange={(event) => set({ when: event.target.value })} /></label>}
        <label className="v-field"><span>Melhor horário <small>(opcional)</small></span>
          <input value={draft.availability} maxLength={240} placeholder="Ex.: depois das 18h" onChange={(event) => set({ availability: event.target.value })} /></label>
        <label className="v-field"><span>Local <small>(opcional)</small></span>
          <input value={draft.place} maxLength={400} placeholder={kind === "VISITA" ? "Bairro, rua e ponto de referência" : "Se ajudar no atendimento"} onChange={(event) => set({ place: event.target.value })} /></label>
      </div>
      <footer className="v-sheet-foot"><button type="submit" className="v-btn act" disabled={needsPhone}>Continuar</button></footer>
    </form>}

    {step === 4 && <>
      <div className="v-sheet-body rq-body">
        <div className="rq-card">
          <div className="rq-row"><span className="rq-icon v"><AppIcon name={look.icon} size={22} /></span><span><b>{draft.title.trim()}</b><small>{look.label}</small></span>
            <button type="button" className="rq-link" disabled={saving} onClick={() => setStep(2)}>Editar</button></div>
          <p>{draft.text.trim()}</p>
        </div>
        <h3>Quem vai ver</h3>
        <div className="rq-reach" role="group" aria-label="Quem vai ver">
          {([["EQUIPE", "Equipe de cuidado"], ["PASTORES", "Só os pastores"], ...(isCare(kind) ? [] : [["ESCOLHER", "Escolher"]])] as Array<[RequestReach, string]>).map(([id, label]) =>
            <button key={id} type="button" aria-pressed={draft.reach === id} disabled={saving} onClick={() => set({ reach: id })}>{label}</button>)}
        </div>
        {draft.reach === "ESCOLHER" ? <div className="rq-choose">
          <p>A visibilidade escolhida limita o pedido a estes públicos.</p>
          <label className="v-field">Pesquisar pessoa<input type="search" value={search} placeholder="Digite um nome" onChange={(event) => setSearch(event.target.value)} /></label>
          {people.length > 0 && <div role="group" aria-label="Pessoas">{people.map((person) => choice(`USUARIO:${person.id}`, person.nome))}</div>}
          {search && !people.length && <p>Ninguém com esse nome.</p>}
          {audienceOptions.ministerios.length > 0 && <><h4>Ministérios</h4><div role="group" aria-label="Ministérios">{audienceOptions.ministerios.map((item) => choice(`MINISTERIO:${item.id}`, item.nome, "Todos os integrantes"))}</div></>}
          {audienceOptions.papeis.length > 0 && <><h4>Funções</h4><div role="group" aria-label="Funções">{audienceOptions.papeis.map((role) => choice(`PAPEL:${role}`, roleLabel(role)))}</div></>}
          {audienceOptions.allowAllMembers && <div role="group" aria-label="Comunidade">{choice("TODOS_MEMBROS:*", "Todos os membros ativos", "A comunidade inteira lê")}</div>}
        </div> : <RequestReaderList {...readers} />}
        <p className={`v-note${draft.phone ? " warn" : ""}`}><AppIcon name={draft.phone ? "phone" : "lock"} size={20} /><span>{draft.phone ? "Seu telefone será mostrado para essas pessoas." : "Seu telefone não será mostrado."} Você pode excluir este pedido a qualquer momento.</span></p>
        {error && <p className="v-note bad" role="alert"><AppIcon name="alert" size={20} /><span>{error} O que você escreveu continua aqui.</span></p>}
      </div>
      <footer className="v-sheet-foot">{nobody
        ? <button type="button" className="v-btn act" disabled>Escolha quem vai ver</button>
        : <SlideConfirm key={error} label="Deslize para enviar" busyLabel="Enviando…" busy={saving} onConfirm={() => void send()} />}</footer>
    </>}
  </Sheet>;
}
