"use client";
import { useEffect, useState } from "react";
import { openArea } from "../../lib/open-area";
import { visit } from "../nav";
import { ask } from "../api";
import { Av, HqT, type Face } from "../face";
import { accessFrom, AccessSheet } from "../Hier";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { cap, moment } from "../time";
import { ContactSheet, MeCard, meFace } from "../people/Me";
import type { Me } from "../people/model";
import { cepMask, Field, useCep } from "../signup/parts";
import { Btn, Ic, Note, Wait } from "../ui";
import { Art } from "./art";
import type { EventItem } from "./feed";

export type Community = { id: number; nome: string; slug: string; descricao: string; cidade: string; criadoEm: string; /** Só para quem pode mudar o perfil. */ cep?: string; bairro?: string; localizada?: boolean };

export function EditProfileSheet({ community, onSaved, onClose, onAppearance, fixedName }: { community: Community; onSaved: (community: Community) => void; onClose: () => void; onAppearance?: () => void; /** Quem só cuida da página pública não troca o nome. */ fixedName?: boolean }) {
  const [nome, setNome] = useState(community.nome), [descricao, setDescricao] = useState(community.descricao), [cidade, setCidade] = useState(community.cidade), [cep, setCep] = useState(cepMask(community.cep || "")), [byHand, setByHand] = useState(false);
  const found = useCep(cep), digits = cep.replace(/\D/g, ""), saved = Boolean(community.cep) && digits === community.cep, place = found.place;
  const problem = nome.trim().length < 3 ? "O nome precisa de pelo menos 3 letras." : descricao.trim().length < 20 ? "Conte um pouco mais na descrição, com pelo menos 20 letras." : byHand ? cidade.trim().length < 2 ? "Informe a cidade." : "" : found.missing ? "Este CEP não existe. Confira os números." : digits ? digits.length < 8 ? "O CEP tem 8 números." : "" : cidade.trim().length < 2 || community.cep ? "Informe o CEP." : "";
  const changed = nome.trim() !== community.nome || descricao.trim() !== community.descricao || (byHand ? cidade.trim() !== community.cidade || Boolean(community.cep) : digits !== (community.cep || ""));
  return <Sheet t="Editar perfil" onClose={onClose} foot={<Btn disabled={Boolean(problem) || !changed} run={async () => {
    const result = await ask<{ cidade: string }>("/api/pilot/comunidades", { method: "PATCH", body: { nome: nome.trim(), descricao: descricao.trim(), cidade: cidade.trim(), ...(byHand ? { cep: "" } : digits ? { cep: digits } : {}) }, fallback: "Não foi possível salvar o perfil." });
    return () => { onSaved({ ...community, nome: nome.trim(), descricao: descricao.trim(), cidade: result.cidade, cep: byHand ? "" : digits, bairro: byHand ? "" : place?.bairro ?? community.bairro }); onClose(); say({ i: "check", t: "Perfil atualizado", s: "Toda a comunidade já vê" }); };
  }}>Salvar</Btn>}>
    <div className={k("stack")}>
      {!fixedName && <label className={k("field")}><span>Nome</span><input maxLength={120} value={nome} onChange={(event) => setNome(event.target.value)} /></label>}
      <label className={k("field")}><span>Sobre a comunidade</span><textarea maxLength={600} value={descricao} onChange={(event) => setDescricao(event.target.value)} placeholder="Quem são vocês e quando se encontram" /></label>
      {byHand ? <label className={k("field")}><span>Cidade</span><input maxLength={120} value={cidade} onChange={(event) => setCidade(event.target.value)} placeholder="Campinas, SP" /></label>
        : <Field id="local-cep" label="CEP de onde vocês se reúnem" inputMode="numeric" autoComplete="postal-code" maxLength={9} placeholder="00000-000" value={cep} onChange={(event) => setCep(cepMask(event.target.value))} ok={Boolean(place) || saved} error={found.missing ? "Este CEP não existe. Confira os números." : ""} />}
      {!byHand && <div className={k("row card")} style={{ alignItems: "flex-start" }}><Ic n="pin" s={20} /><span className={k("g")}><b className={k("b")}>{place ? [place.bairro, `${place.cidade}, ${place.estado}`].filter(Boolean).join(" · ") : [saved && community.bairro, community.cidade].filter(Boolean).join(" · ") || "Cidade ainda não informada"}</b><span className={k("mute sm")} style={{ display: "block" }}>{digits ? "O público vê a cidade e a distância aproximada, nunca o CEP." : "Com o CEP, a comunidade aparece para quem procura igrejas por perto."}</span></span></div>}
      <button type="button" className={k("link")} style={{ justifySelf: "start" }} onClick={() => setByHand(!byHand)}>{byHand ? "Usar o CEP" : "Não sei o CEP"}</button>
      {changed && problem && <p className={k("mute sm")} role="status">{problem}</p>}
      {onAppearance && <button type="button" className={k("item")} onClick={onAppearance}><span className={k("icn")}><Ic n="cor" /></span><span className={k("g")}><b className={k("b")}>Capa, logo e cores</b><span className={k("mute sm")}>Abre a aparência na Gestão</span></span><Ic n="next" s={18} c="mute" /></button>}
    </div>
  </Sheet>;
}

export function MeSheet({ me, permissions, access: granted, onClose }: { me: Face; permissions: string[]; access?: string[]; onClose: () => void }) {
  const [data, setData] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<"" | "access" | "edit">("");
  useEffect(() => {
    const controller = new AbortController();
    ask<{ me: Me | null }>("/api/pilot/pessoas?limite=1", { signal: controller.signal, fallback: "Seus dados não abriram agora." }).then((result) => { if (result.me) setData(result.me); else setError("Seus dados não abriram agora."); }).catch((cause) => { if (!controller.signal.aborted) setError((cause as Error).message); });
    return () => controller.abort();
  }, []);
  const keys = granted || accessFrom(permissions), person = data ? meFace(data) : me;
  if (open === "access") return <AccessSheet mine p={person} keys={keys} onClose={onClose} onBack={() => setOpen("")} />;
  if (open === "edit" && data) return <ContactSheet me={data} onSaved={(change) => setData({ ...data, ...change })} onClose={onClose} onBack={() => setOpen("")} />;
  return <Sheet t="Minha participação" onClose={onClose}>
    {error ? <Note i="alert">{error}</Note> : data ? <><MeCard me={data} keys={keys} onAccess={() => setOpen("access")} onEdit={() => setOpen("edit")} /><div style={{ marginTop: 10 }}><Btn c="s w" i="list" onClick={() => { onClose(); openArea("membro"); }}>Ver todos os meus vínculos</Btn></div></>
      : <><div className={k("hero-p")}><Av p={me} z={84} /><h2>{me.nome}</h2><HqT p={me} /></div><Wait label="Carregando seus dados" /></>}
  </Sheet>;
}

export const eventWhen = (event: EventItem) => { const date = moment(event.inicia_em); return `${cap(date.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, ${date.getMinutes() ? date.toLocaleTimeString("pt-BR", { hour: "numeric", minute: "2-digit" }) : `${date.getHours()}h`}`; };
export function EventSheet({ event, colors, canPark, onClose }: { event: EventItem; colors: readonly [string, string, string]; canPark: boolean; onClose: () => void }) {
  const date = moment(event.inicia_em);
  return <Sheet t={event.titulo} onClose={onClose} foot={<><Btn c="s" i="cal" onClick={() => { onClose(); visit({ view: "eventos", evento: event.id }); }}>Calendário</Btn>{canPark && <Btn i="car" onClick={() => { onClose(); visit({ view: "estacionamento", aba: "reservar", evento: event.id }); }}>Reservar vaga</Btn>}</>}>
    <div style={{ height: 150, borderRadius: 22, overflow: "hidden" }}><Art c={colors} k={1} /></div>
    <dl className={k("kv")} style={{ marginTop: 8 }}><div><dt>Quando</dt><dd>{eventWhen(event)}<span className={k("mute sm")} style={{ display: "block", fontWeight: 400 }}>{date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}</span></dd></div><div><dt>Onde</dt><dd>{event.local || "A confirmar"}</dd></div>
      {Number(event.confirmacoes) > 0 && <div><dt>Vão participar</dt><dd className={k("num")}>{event.confirmacoes}</dd></div>}</dl>
    {event.descricao && <p className={k("ptx")} style={{ marginTop: 14 }}>{event.descricao}</p>}
  </Sheet>;
}
