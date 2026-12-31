"use client";
import { useState } from "react";
import { REQUEST_KINDS, REQUEST_LOOK, defaultReach, isCare, reachVisibility, type RequestKind, type RequestReach } from "../../lib/request-look";
import { ask } from "../api";
import { k } from "../k";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Icn, Note, Opt, Slide, Tog } from "../ui";
import { groupOf, useClosed } from "./Limits";
import type { Audience } from "./model";
import { ReaderList, useReaders } from "./Readers";
import { TrackCard } from "./Track";

export type Draft = {
  kind: RequestKind | ""; title: string; text: string; place: string; contact: "SISTEMA" | "WHATSAPP" | "TELEFONE";
  phone: boolean; when: string; availability: string; reach: RequestReach; audience: string[];
};
export const newDraft = (kind: RequestKind | "" = ""): Draft => ({ kind, title: "", text: "", place: "", contact: "SISTEMA", phone: false, when: "", availability: "", reach: kind ? defaultReach(kind) : "EQUIPE", audience: [] });
export const started = (draft: Draft) => Boolean(draft.title.trim() || draft.text.trim());

const CONTACTS = [["SISTEMA", "Vínkulo", "chat", "Aqui mesmo, por mensagem"], ["WHATSAPP", "WhatsApp", "phone", "No seu número cadastrado"], ["TELEFONE", "Telefone", "phone", "Uma ligação"]] as const;
const TITLES = ["Do que você precisa?", "Conte para a gente", "Como falamos com você?", "Confira antes de enviar"];
const ROLES: Record<string, string> = { MEMBRO: "Membros", LIDER: "Líderes", PASTOR: "Pastores", ADMIN_COMUNIDADE: "Administradores" };
const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();
const target = (key: string) => { const [type, raw] = key.split(":"); return type === "USUARIO" || type === "MINISTERIO" ? { type, id: Number(raw) } : { type, value: raw }; };

/** Pedido em quatro passos. O rascunho mora fora: fechar sem querer não apaga nada. */
export default function Compose({ draft, setDraft, audience, hasPhone, onClose, onSent, onTrack }: {
  draft: Draft; setDraft: (draft: Draft) => void; audience: Audience; hasPhone: boolean; onClose: (sent: boolean) => void; onSent: () => void; onTrack: (id: number) => void;
}) {
  const [step, setStep] = useState(draft.kind ? 2 : 1);
  const [choosing, setChoosing] = useState(false);
  const [sent, setSent] = useState(0);
  const [sending, setSending] = useState(false);
  const closed = useClosed("abrir");
  const kind = draft.kind || "ORACAO", stop = draft.kind ? closed[groupOf(draft.kind)] : undefined, look = REQUEST_LOOK[kind], care = isCare(kind);
  const set = (change: Partial<Draft>) => setDraft({ ...draft, ...change });
  const readers = useReaders(kind, draft.reach === "PASTORES", step === 4 && draft.reach !== "ESCOLHER" && !sent);
  const written = draft.title.trim().length > 2 && draft.text.trim().length > 9;
  const needsPhone = draft.contact !== "SISTEMA" && !draft.phone, nobody = draft.reach === "ESCOLHER" && !draft.audience.length;

  async function send() {
    if (!written || nobody) return false;
    setSending(true);
    try {
      const data = await ask<{ id?: number }>("/api/pilot/solicitacoes", { fallback: "Não foi possível enviar seu pedido.", body: {
        tipo: kind, titulo: draft.title.trim(), descricao: draft.text.trim(), localizacao: draft.place.trim(), preferenciaContato: draft.contact, disponibilidade: draft.availability.trim(),
        dataPreferencial: draft.when ? new Date(draft.when).toISOString() : "", contatoAutorizado: draft.phone, visibilidade: reachVisibility(kind, draft.reach),
        audience: draft.reach === "ESCOLHER" ? draft.audience.map(target) : undefined,
      } });
      snd("trava"); setSent(Number(data.id) || -1); onSent();
    } finally { setSending(false); }
  }

  if (sent) return <Sheet full t="" label="Pedido enviado" stepKey="enviado" onClose={() => onClose(true)} foot={<Btn onClick={() => (sent > 0 ? onTrack(sent) : onClose(true))}>Acompanhar pedido</Btn>}>
    <div style={{ textAlign: "center" }} role="status"><div className={k("seal")} aria-hidden="true"><i className={k("rg")} /><i className={k("rg")} /><Ic n="lock" s={38} /></div><h1>Seu pedido está em boas mãos</h1><p className={k("mute")} style={{ margin: "10px auto 22px", maxWidth: "32ch" }}>Você recebe um aviso assim que alguém assumir.</p>
      <TrackCard item={{ tipo: kind, titulo: draft.title.trim(), status: "ABERTA", criado_em: new Date().toISOString(), operacional_status: null, responsavel_usuario_id: null, responsavel_nome: "", responsavel_foto: "", responsavel_titulo: "", mensagem_atendimento: "" }} /></div>
  </Sheet>;
  if (choosing) return <Choose draft={draft} set={set} audience={audience} onClose={() => onClose(false)} onBack={() => setChoosing(false)} />;

  return <Sheet full t={TITLES[step - 1]} step={step} steps={4} busy={sending} onClose={() => onClose(false)} onBack={step > 1 ? () => setStep(step - 1) : undefined}
    foot={step < 4 ? <Btn disabled={Boolean(stop) || (step === 1 ? !draft.kind : step === 2 ? !written : needsPhone)} onClick={() => setStep(step + 1)}>Continuar</Btn> : <Slide disabled={nobody || Boolean(stop)} onDone={send}>Deslize para enviar</Slide>}>
    {stop && <div role="status" style={{ marginBottom: 14 }}><Note i="clock" c="warn">{stop.error} O que você escreveu continua aqui.</Note></div>}
    {step === 1 && <div className={k("stack")} role="radiogroup" aria-label="Do que você precisa?">{REQUEST_KINDS.map((id) => <Opt key={id} on={draft.kind === id} go={() => set({ kind: id, reach: defaultReach(id), audience: [] })}>
      <Icn n={REQUEST_LOOK[id].icon} c={draft.kind === id ? "v" : ""} /><span className={k("g")}><b className={k("b")}>{REQUEST_LOOK[id].label}</b><span className={k("mute sm")} style={{ display: "block" }}>{REQUEST_LOOK[id].hint}</span></span></Opt>)}</div>}
    {step === 2 && <div className={k("stack")}>
      <label className={k("field")}><span>Resumo</span><input maxLength={120} value={draft.title} placeholder={kind === "ORACAO" ? "Ex.: Oração pela minha família" : "Resuma em poucas palavras"} onChange={(event) => set({ title: event.target.value })} /></label>
      <label className={k("field")}><span>O que está acontecendo?</span><textarea maxLength={2000} value={draft.text} placeholder="Escreva no seu tempo. Pode ser curto." onChange={(event) => set({ text: event.target.value })} /></label>
      <div className={k("row between mute sm")}><span className={k("row")} style={{ gap: 6 }}><Ic n="lock" s={16} />Só a equipe escolhida lê</span><span className={k("num")}>{draft.text.length}/2000</span></div></div>}
    {step === 3 && <div className={k("stack")}>
      <div className={k("stack")} role="radiogroup" aria-label="Preferência de contato">{CONTACTS.map(([id, label, icon, hint]) => <Opt key={id} on={draft.contact === id} disabled={id !== "SISTEMA" && !hasPhone} go={() => set({ contact: id })}><Icn n={icon} /><span className={k("g")}><b className={k("b")}>{label}</b><span className={k("mute sm")} style={{ display: "block" }}>{id !== "SISTEMA" && !hasPhone ? "Precisa de um telefone no seu perfil" : hint}</span></span></Opt>)}</div>
      <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Mostrar meu telefone neste pedido" s={!hasPhone ? "Cadastre um telefone no seu perfil para usar" : draft.phone ? "A equipe de cuidado poderá ver seu número" : "Seu número fica oculto para todos"} on={draft.phone} disabled={!hasPhone} go={(phone) => set({ phone })} /></div>
      {needsPhone && <Note c="warn">Para receber {draft.contact === "WHATSAPP" ? "mensagem no WhatsApp" : "uma ligação"}, autorize o telefone acima.</Note>}
      {kind === "VISITA" && <label className={k("field")}><span>Quando seria bom? <span className={k("mute")}>(opcional)</span></span><input type="datetime-local" value={draft.when} onChange={(event) => set({ when: event.target.value })} /></label>}
      <label className={k("field")}><span>Melhor horário <span className={k("mute")}>(opcional)</span></span><input maxLength={240} value={draft.availability} placeholder="Ex.: depois das 18h" onChange={(event) => set({ availability: event.target.value })} /></label>
      <label className={k("field")}><span>{kind === "VISITA" ? "Onde é a visita?" : "Local"} <span className={k("mute")}>(opcional)</span></span><input maxLength={400} value={draft.place} placeholder={kind === "VISITA" ? "Bairro, rua e ponto de referência" : "Se ajudar no atendimento"} onChange={(event) => set({ place: event.target.value })} /></label></div>}
    {step === 4 && <>
      <div className={k("card")}><div className={k("row")}><Icn n={look.icon} c="v" /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{draft.title.trim()}</b><span className={k("mute sm")}>{look.label}</span></span><button type="button" className={k("link")} disabled={sending} onClick={() => setStep(2)}>Editar</button></div><p style={{ marginTop: 12, whiteSpace: "pre-line" }}>{draft.text.trim()}</p></div>
      <h3 style={{ margin: "22px 0 10px" }}>Quem vai ver</h3>
      {draft.reach === "ESCOLHER" ? <Chosen draft={draft} audience={audience} /> : <ReaderList state={readers} />}
      <div className={k("row")} style={{ flexWrap: "wrap", gap: "0 18px" }}>
        {!care && <button type="button" className={k("link")} disabled={sending} onClick={() => { if (draft.reach !== "ESCOLHER") set({ reach: "ESCOLHER", audience: [] }); setChoosing(true); }}><Ic n="plus" s={18} />Escolher outras pessoas</button>}
        {draft.reach !== "PASTORES" ? <button type="button" className={k("link")} disabled={sending} onClick={() => set({ reach: "PASTORES", audience: [] })}><Ic n="lock" s={18} />Só os pastores</button>
          : <button type="button" className={k("link")} disabled={sending} onClick={() => set({ reach: "EQUIPE", audience: [] })}><Ic n="people" s={18} />Toda a equipe de cuidado</button>}
      </div>
      <div style={{ marginTop: 16 }}><Note i={draft.phone ? "phone" : "lock"} c={draft.phone ? "v" : ""}>{draft.phone ? "Seu telefone será mostrado para essas pessoas." : "Seu telefone não será mostrado."} Você pode excluir este pedido a qualquer momento.</Note></div>
    </>}
  </Sheet>;
}

const names = (draft: Draft, audience: Audience) => draft.audience.map((key) => {
  const [type, raw] = key.split(":");
  return type === "USUARIO" ? audience.usuarios.find((person) => person.id === Number(raw))?.nome || "Pessoa" : type === "MINISTERIO" ? audience.ministerios.find((item) => item.id === Number(raw))?.nome || "Ministério" : type === "PAPEL" ? ROLES[raw] || raw : "Todos os membros ativos";
});
const Chosen = ({ draft, audience }: { draft: Draft; audience: Audience }) => draft.audience.length
  ? <div className={k("row")} style={{ flexWrap: "wrap", gap: 8 }}>{names(draft, audience).map((name, index) => <span key={index} className={k("tag v")}>{name}</span>)}</div>
  : <Note c="warn">Escolha pelo menos uma pessoa para enviar.</Note>;

function Choose({ draft, set, audience, onClose, onBack }: { draft: Draft; set: (change: Partial<Draft>) => void; audience: Audience; onClose: () => void; onBack: () => void }) {
  const [search, setSearch] = useState("");
  const people = audience.usuarios.filter((person) => plain(person.nome).includes(plain(search))).slice(0, 40);
  const toggle = (key: string) => set({ audience: draft.audience.includes(key) ? draft.audience.filter((item) => item !== key) : [...draft.audience, key] });
  const line = (key: string, label: string, hint = "") => { const on = draft.audience.includes(key); return <button key={key} type="button" className={k("item")} role="checkbox" aria-checked={on} onClick={() => toggle(key)}><span className={k("g")}><b className={k("b")}>{label}</b>{hint && <span className={k("mute sm")}>{hint}</span>}</span><span className={k("ck2", on && "on")}><Ic n="check" s={15} /></span></button>; };
  return <Sheet full t="Quem vai ver" onClose={onClose} onBack={onBack} foot={<Btn disabled={!draft.audience.length} onClick={onBack}>{draft.audience.length ? `Usar ${draft.audience.length} ${draft.audience.length === 1 ? "escolha" : "escolhas"}` : "Escolha quem vai ver"}</Btn>}>
    <p className={k("mute")}>Só quem você marcar aqui vai ler este pedido.</p>
    <label className={k("search")} style={{ margin: "14px 0" }}><Ic n="search" /><input type="search" aria-label="Procurar pessoa" placeholder="Procurar pessoa" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    <div className={k("list")}>{people.map((person) => line(`USUARIO:${person.id}`, person.nome, ROLES[person.papel] && person.papel !== "MEMBRO" ? ROLES[person.papel] : ""))}{search && !people.length && <p className={k("mute")}>Ninguém com esse nome.</p>}</div>
    {audience.ministerios.length > 0 && <><h3 style={{ margin: "22px 0 4px" }}>Ministérios</h3><div className={k("list")}>{audience.ministerios.map((item) => line(`MINISTERIO:${item.id}`, item.nome, "Todos os integrantes"))}</div></>}
    {(audience.papeis.length > 0 || audience.allowAllMembers) && <><h3 style={{ margin: "22px 0 4px" }}>Grupos</h3><div className={k("list")}>{audience.papeis.map((role) => line(`PAPEL:${role}`, ROLES[role] || role))}{audience.allowAllMembers && line("TODOS_MEMBROS:*", "Todos os membros ativos", "A comunidade inteira lê")}</div></>}
  </Sheet>;
}
