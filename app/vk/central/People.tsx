"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { prayerStatus } from "../../components/FeedPrayer";
import VerifiedOwnerName from "../../components/VerifiedOwnerName";
import { openArea } from "../../lib/open-area";
import { ask, isAbort } from "../api";
import { Av, face, first, HqT } from "../face";
import { k } from "../k";
import { sayError } from "../say";
import Sheet from "../Sheet";
import { agoLong } from "../time";
import { Block, Btn, Empty, Icn, Tag, Tog, Wait } from "../ui";

type Person = { userId: number; name: string; avatarUrl?: string | null; hierarchy: string; online: boolean; lastSeen?: string | null; biography: string; canMessage: boolean; ownerVerified?: boolean; officialTitle?: string | null };
type PresenceData = { people?: Person[]; currentUserSharesLastSeen?: boolean; currentUserId?: number };
export type Presence = { people: Person[]; me: number; shares: boolean; loading: boolean; error: string; setShares: (value: boolean) => Promise<void> };

/** Presença: avisa que a pessoa está aqui e traz quem mais está, a cada minuto. */
export function usePresence(enabled: boolean): Presence {
  const [state, setState] = useState<Omit<Presence, "setShares">>({ people: [], me: 0, shares: true, loading: true, error: "" });
  const apply = useCallback((data: PresenceData) => setState({ people: data.people || [], me: Number(data.currentUserId || 0), shares: data.currentUserSharesLastSeen !== false, loading: false, error: "" }), []);
  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      if (document.visibilityState !== "visible") return;
      ask<PresenceData>("/api/pilot/presenca", { method: "POST", fallback: "Não foi possível atualizar a presença." }).then(apply)
        .catch((cause) => setState((current) => ({ ...current, loading: false, error: (cause as Error).message })));
    };
    const start = window.setTimeout(sync, 0), timer = window.setInterval(sync, 60_000);
    document.addEventListener("visibilitychange", sync);
    return () => { window.clearTimeout(start); window.clearInterval(timer); document.removeEventListener("visibilitychange", sync); };
  }, [apply, enabled]);
  const setShares = useCallback(async (value: boolean) => {
    setState((current) => ({ ...current, shares: value }));
    try { apply(await ask<PresenceData>("/api/pilot/presenca", { method: "PATCH", body: { shareLastSeen: value }, fallback: "Não foi possível salvar a privacidade." })); }
    catch (cause) { setState((current) => ({ ...current, shares: !value })); sayError(cause); }
  }, [apply]);
  return { ...state, setShares };
}
const faceOf = (person: Person) => face({ nome: person.name, foto: person.avatarUrl, titulo: person.officialTitle, papel: person.hierarchy, id: person.userId, on: person.online });

export function OnlineBlock({ presence, now }: { presence: Presence; now: number }) {
  const [open, setOpen] = useState<"" | "lista" | number>("");
  const { people, me, shares, setShares } = presence, online = people.filter((person) => person.online);
  const person = typeof open === "number" ? people.find((item) => item.userId === open) : undefined;
  const seen = (item: Person) => item.online ? "Está aqui agora" : item.lastSeen ? `Visto ${agoLong(item.lastSeen, now)}` : "Atividade oculta";
  return <Block t="Quem está por aqui" link={<button type="button" className={k("link")} onClick={() => setOpen("lista")}>Ver todos</button>}>
    {presence.loading ? <Wait label="Verificando quem está por aqui" rows={1} /> : presence.error && !people.length ? <p className={k("mute sm")}>{presence.error}</p>
      : <div className={k("onl")}>{(online.length ? online : people).slice(0, 12).map((item) => <button key={item.userId} type="button" onClick={() => setOpen(item.userId)} aria-label={`${item.name}. ${seen(item)}`}><Av p={faceOf(item)} z={56} on /><span className={k("cut")} style={{ maxWidth: "100%" }}>{item.userId === me ? "Você" : first(item.name)}</span></button>)}</div>}
    {open === "lista" && <Sheet t="Quem está por aqui" onClose={() => setOpen("")}>
      <Tog t="Mostrar minha última atividade" s="Desligado, ninguém vê quando você passou por aqui" on={shares} go={(value) => void setShares(value)} />
      <div className={k("list")} style={{ marginTop: 8 }}>{people.map((item) => <button key={item.userId} type="button" className={k("item")} onClick={() => setOpen(item.userId)}><Av p={faceOf(item)} z={46} on /><span className={k("g")}><b className={k("b")}><VerifiedOwnerName name={item.name} verified={Boolean(item.ownerVerified)} /></b><span className={k("mute sm")}>{seen(item)}</span></span></button>)}</div></Sheet>}
    {person && <Sheet t="" label={`Perfil de ${person.name}`} onClose={() => setOpen("")} foot={person.canMessage && person.userId !== me ? <Btn i="chat" onClick={() => { setOpen(""); window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId: person.userId } })); }}>Enviar mensagem</Btn>
      : person.userId === me ? <Btn c="s" i="edit" onClick={() => { setOpen(""); openArea("conta"); }}>Editar meu perfil</Btn> : undefined}>
      <div className={k("hero-p")}><Av p={faceOf(person)} z={84} on /><h2>{person.name}</h2><HqT p={faceOf(person)} /><p className={k("mute")} style={{ marginTop: 6 }}>{seen(person)}</p></div>
      <p className={k("ptx")} style={{ textAlign: "center", maxWidth: "40ch", margin: "0 auto" }}>{person.biography || (person.userId === me ? "Conte um pouco sobre você no seu perfil." : "Esta pessoa ainda não escreveu sobre ela.")}</p></Sheet>}
  </Block>;
}

type Prayer = { id: number; titulo: string; descricao: string; status: string; atualizacao: string; criado_em: string };
/** Os próprios pedidos de oração, com o andamento. Nunca os de outra pessoa. */
export function PrayerBlock({ communityId, userId, now }: { communityId: number; userId: number; now: number }) {
  const [list, setList] = useState<Prayer[] | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const load = useCallback(() => {
    if (document.visibilityState === "hidden") return;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    ask<{ communityId: number; userId: number; items?: Prayer[] }>("/api/pilot/solicitacoes?feedPrayer=1", { signal: controller.signal, fallback: "Não foi possível atualizar seus pedidos." })
      .then((data) => { if (data.communityId !== communityId || data.userId !== userId) { setList([]); return; } setList(data.items || []); setError(""); })
      .catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
  }, [communityId, userId]);
  useEffect(() => {
    const start = window.setTimeout(load, 0), timer = window.setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => { window.clearTimeout(start); window.clearInterval(timer); window.removeEventListener("focus", load); request.current?.abort(); };
  }, [load]);
  const go = () => openArea("solicitacoes");
  return <Block t="Seus pedidos de oração" link={list?.length ? <button type="button" className={k("link")} onClick={go}>Ver tudo</button> : undefined}>
    {error && !list ? <Empty i="hands" t="Não abriu agora" s={error}><Btn c="s sml" onClick={load}>Tentar de novo</Btn></Empty> : !list ? <Wait label="Carregando seus pedidos" rows={1} />
      : <><div className={k("list")}>{list.slice(0, 3).map((prayer) => <button key={prayer.id} type="button" className={k("item")} onClick={go}><Icn n="hands" c="v" /><span className={k("g")}><b className={k("b cut")}>{prayer.titulo}</b><span className={k("mute sm")}>{agoLong(prayer.criado_em, now)}</span></span><Tag c={/CONCLUIDA|FINALIZADO|ATENDIDA/.test(prayer.status) ? "ok" : "v"}>{prayerStatus(prayer.status)}</Tag></button>)}</div>
        {!list.length && <p className={k("mute sm")} style={{ marginBottom: 12 }}>Só a equipe de cuidado lê. Nada vai para o mural.</p>}
        <Btn c="s w" i="hands" onClick={() => openArea("solicitacoes", "vinkulo:new-request")}>Pedir oração</Btn></>}
  </Block>;
}
