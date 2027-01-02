"use client";
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type { AppIconName } from "../components/AppIcon";
import { getMotionSnapshot, setMotionPreference, subscribeMotion, type MotionPreference } from "../lib/motion-preference";
import { useThemePreference } from "../lib/use-theme-preference";
import { chatSoundsEnabled, setChatSoundsEnabled } from "../lib/chat-sounds";
import type { ThemePreference } from "../lib/theme-preference";
import { Av, face, HqL, type Face } from "./face";
import { arrangeMenu, favoriteIds, moveFavorite, toggleFavorite, type MenuPrefs } from "../lib/menu-favorites";
import { GroupHead, type Area, type MenuControl } from "./Frame";
import { useHold } from "./hold";
import { k } from "./k";
import Sheet from "./Sheet";
import { setHello, setSignals, useHelloOn, useSignalsOn } from "./signals";
import { setSoundPreference, snd, soundPreference, subscribeSound, type SoundName, type SoundPreference } from "./sound";
import { Btn, Ic, Icn, Item, Seg, Tog } from "./ui";

const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Tile({ area, at, open, star }: { area: Area; at: string; open: (id: string) => void; star: (id: string) => void }) {
  const hold = useHold(() => star(area.id));
  const inner = <><span className={k("icn", at === area.id && "v")}><Ic n={area.i} s={25} />{area.sig && <i className={k("sig")} />}{area.n ? <span className={k("badge")}>{Math.min(area.n, 99)}</span> : null}</span>{area.t}</>;
  return area.href ? <a className={k("gb")} href={area.href} draggable={false} {...hold}>{inner}</a> : <button type="button" className={k("gb")} onClick={() => open(area.id)} {...hold}>{inner}</button>;
}

/** Escolher e ordenar as favoritas sem precisar segurar nada. */
export function FavoritesSheet({ areas, prefs, save, close }: { areas: Area[]; prefs: MenuPrefs; save: (ids: string[]) => void; close: () => void }) {
  const ids = favoriteIds(areas, prefs), fav = ids.map((id) => areas.find((area) => area.id === id)!), rest = areas.filter((area) => !ids.includes(area.id));
  const star = (area: Area, on: boolean) => <button type="button" className={k("ib star", on && "on")} aria-pressed={on} aria-label={`${on ? "Tirar" : "Pôr"} ${area.t} ${on ? "das" : "nas"} favoritas`} onClick={() => { save(toggleFavorite(ids, area.id)); snd("toque"); }}><Ic n="star" s={21} /></button>;
  const move = (area: Area, step: -1 | 1, disabled: boolean) => <button type="button" className={k("ib", step < 0 && "vira")} disabled={disabled} aria-label={`${step < 0 ? "Subir" : "Descer"} ${area.t}`} onClick={() => { save(moveFavorite(ids, area.id, step)); snd("toque"); }}><Ic n="down" s={19} /></button>;
  return <Sheet t="Organizar menu" onClose={close} foot={<Btn onClick={close}>Pronto</Btn>}>
    <p className={k("mute")}>As favoritas ficam sempre à vista. Você também pode segurar qualquer aba do menu para pôr ou tirar.</p>
    <div className={k("gl2")}>Favoritas</div>
    <div className={k("fav")}>{fav.map((area, index) => <div key={area.id}><Ic n={area.i} s={21} /><b className={k("cut")}>{area.t}</b>{move(area, -1, !index)}{move(area, 1, index === fav.length - 1)}{star(area, true)}</div>)}
      {!fav.length && <p className={k("mute sm")}>Nenhuma por enquanto. Toque na estrela de uma área abaixo.</p>}</div>
    {rest.length > 0 && <><div className={k("gl2")}>Outras áreas</div><div className={k("fav")}>{rest.map((area) => <div key={area.id}><Ic n={area.i} s={21} /><b className={k("cut")}>{area.t}</b>{star(area, false)}</div>)}</div></>}
  </Sheet>;
}

/** "Tudo do Vínkulo": todas as áreas, busca e os ajustes deste aparelho. */
export function MenuSheet({ areas, at, go, notices, onNotices, onShortcuts, onSounds, onAppearance, onHelp, onLeave, canSearchPeople, onPerson, control, close, extra, search = "Buscar pessoa, área ou escala", bell = "Avisos" }: {
  areas: Area[]; at: string; go: (id: string) => void; search?: string; /** Nome do botão do sino, para não repetir o de uma área. */ bell?: string; notices: number; onNotices: () => void; onShortcuts: () => void; onSounds: () => void; onAppearance: () => void; onHelp: () => void; onLeave: () => void;
  canSearchPeople: boolean; onPerson: (id: number) => void; control: MenuControl; close: () => void; extra?: ReactNode;
}) {
  const [term, setTerm] = useState("");
  const [people, setPeople] = useState<{ term: string; list: { id: number; p: Face }[] }>({ term: "", list: [] });
  const sound = useSyncExternalStore(subscribeSound, () => soundPreference().on, () => true);
  const query = plain(term.trim());
  useEffect(() => {
    if (!canSearchPeople || query.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/pilot/pessoas?limite=6&busca=${encodeURIComponent(term.trim())}`, { cache: "no-store", signal: controller.signal })
        .then((response) => response.ok ? response.json() : null)
        .then((data: { people?: Record<string, unknown>[] } | null) => {
          if (!data?.people || controller.signal.aborted) return;
          setPeople({ term: query, list: data.people.slice(0, 6).map((person) => ({ id: Number(person.membership_id), p: face(person as Parameters<typeof face>[0]) })) });
        }).catch(() => undefined);
    }, 260);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [canSearchPeople, query, term]);
  const found = query ? areas.filter((area) => plain(`${area.t} ${ALIASES[area.id] || ""}`).includes(query)) : areas;
  const matches = query && people.term === query ? people.list : [];
  const tile = (area: Area) => <Tile key={area.id} area={area} at={at} open={(id) => { close(); go(id); }} star={control.star} />, { fav, groups } = arrangeMenu(areas, control.prefs, at);
  return <Sheet t="Tudo do Vínkulo" onClose={close}>
    <label className={k("search")} style={{ marginBottom: 22 }}><Ic n="search" /><input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder={search} aria-label={search} autoComplete="off" /></label>
    {matches.length > 0 && <div style={{ marginBottom: 20 }}>{matches.map((match) => <button key={match.id} type="button" className={k("item")} onClick={() => { close(); onPerson(match.id); }}>
      <Av p={match.p} /><span className={k("g")}><b className={k("b")}>{match.p.nome}</b><HqL p={match.p} /></span><Ic n="next" s={18} c="mute" /></button>)}</div>}
    {!query && <div className={k("gl2 gla")}>Favoritas<button type="button" className={k("link")} onClick={control.organize}>Organizar</button></div>}
    <div className={k("grid4 rise")}>{(query ? found : fav).map(tile)}
      {(!query || "avisos notificacoes".includes(query)) && <button type="button" className={k("gb")} onClick={() => { close(); onNotices(); }}><span className={k("icn")}><Ic n="bell" s={25} />{notices > 0 && <span className={k("badge")}>{Math.min(notices, 99)}</span>}</span>{bell}</button>}</div>
    {!query && groups.map((group) => <section key={group.g} aria-label={group.g}><GroupHead group={{ ...group, open: group.fixed ? control.prefs.open?.[group.g] ?? true : group.open }} fold={control.fold} />{(group.fixed ? control.prefs.open?.[group.g] ?? true : group.open) && <div className={k("grid4 rise")}>{group.list.map(tile)}</div>}</section>)}
    {query && !found.length && !matches.length && <p className={k("mute")} role="status" style={{ padding: "4px 2px 10px" }}>Nada encontrado com esse nome.</p>}
    {!query && <div className={k("stack")} style={{ marginTop: 26 }}>
      <Item i="sun" t="Tema claro ou escuro" s="Vale só para este aparelho" onClick={onAppearance} end={null} />
      <Item i="grid" t="Personalizar a barra" s="Escolha os três atalhos do polegar" onClick={onShortcuts} end={null} />
      <Item i="som" t="Sons e avisos" s={`${sound ? "Ligados" : "Desligados"} neste aparelho`} onClick={onSounds} end={null} />
      <Item i="info" t="Ajuda" s="Tire dúvidas ou fale com o suporte" onClick={onHelp} end={null} />
      {extra}
      <Item i="sair" t="Sair da conta" s="Volta para a tela de entrada" onClick={onLeave} end={null} />
    </div>}
  </Sheet>;
}
const ALIASES: Record<string, string> = {
  inicio: "mural publicacoes inicio", ministerios: "escalas equipes escala", eventos: "agenda eventos", comunidade: "relatorios configuracoes conta permissoes cores convites",
  solicitacoes: "oracao visita apoio", mensagens: "chat conversa", estacionamento: "vagas carro", celulas: "grupos encontro", fio: "diario registros post-it",
};

export type CreateAction = { i: AppIconName; t: string; s: string; run: () => void };
export function CreateSheet({ actions, close }: { actions: CreateAction[]; close: () => void }) {
  return <Sheet t="O que você quer fazer?" onClose={close}><div className={k("rise")}>
    {actions.map((action) => <Item key={action.t} i={action.i} ic="v" t={action.t} s={action.s} onClick={() => { close(); action.run(); }} />)}
  </div></Sheet>;
}

/** Trocar um dos três atalhos da barra do polegar. */
export function ShortcutSheet({ options, current, slot: first = 0, save, close }: { options: Area[]; current: string[]; slot?: number; save: (ids: string[]) => void; close: () => void }) {
  const [slot, setSlot] = useState(first);
  const [picked, setPicked] = useState(current);
  const choose = (id: string) => {
    const next = [...picked], repeated = next.indexOf(id);
    if (repeated >= 0 && repeated !== slot) next[repeated] = next[slot];
    next[slot] = id;
    setPicked(next); save(next); snd("ok");
  };
  return <Sheet t="Personalizar a barra" onClose={close}>
    <p className={k("mute")} style={{ marginBottom: 14 }}>Escolha qual atalho trocar e depois a área que entra no lugar.</p>
    <Seg label="Atalho para trocar" at={slot} go={setSlot} items={picked.map((id) => options.find((option) => option.id === id)?.t || "Vazio")} />
    <div className={k("mmg")} style={{ marginTop: 16 }} role="radiogroup" aria-label="Áreas disponíveis">{options.map((option) =>
      <button key={option.id} type="button" role="radio" aria-checked={picked[slot] === option.id} className={picked[slot] === option.id ? k("on") : undefined} onClick={() => choose(option.id)}><Ic n={option.i} s={24} /><span>{option.t}</span></button>)}</div>
  </Sheet>;
}

const SOUND_ROWS: { id: "aviso" | "msg" | "pub" | "acao" | "toque"; t: string; sample: SoundName }[] = [
  { id: "aviso", t: "Notificações", sample: "aviso" }, { id: "msg", t: "Mensagens", sample: "msg" }, { id: "pub", t: "Publicações e reações", sample: "pub" },
  { id: "acao", t: "Confirmações e erros", sample: "ok" }, { id: "toque", t: "Toque em botões", sample: "toque" },
];
let soundSnapshot: SoundPreference | null = null;
const readSound = () => { const now = soundPreference(); if (soundSnapshot !== now) soundSnapshot = now; return now; };
const SILENT: SoundPreference = { on: true, vol: .7, aviso: true, msg: true, pub: true, acao: true, toque: false, noite: false };

export function SoundSheet({ close, children }: { close: () => void; children?: ReactNode }) {
  const pref = useSyncExternalStore(subscribeSound, readSound, () => SILENT);
  const signals = useSignalsOn(), hello = useHelloOn();
  const card: CSSProperties = { padding: "4px 16px" };
  // O chat guarda a própria chave por conta; as duas andam juntas.
  useEffect(() => { if (pref.msg !== chatSoundsEnabled()) setSoundPreference({ msg: chatSoundsEnabled() }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (id: typeof SOUND_ROWS[number]["id"], value: boolean, sample: SoundName) => { setSoundPreference({ [id]: value }); if (id === "msg") setChatSoundsEnabled(value); if (value) snd(sample); };
  return <Sheet t="Sons e avisos" onClose={close}>
    <div className={k("card")} style={card}><Tog t="Sons do Vínkulo" s={pref.on ? "Tocam só com o aplicativo aberto" : "Tudo em silêncio"} on={pref.on} go={(on) => { setSoundPreference({ on }); if (on) snd("ok"); }} /></div>
    {pref.on && <div className={k("rise")}>
      <div className={k("row")} style={{ gap: 12, margin: "18px 2px 8px" }}><Ic n="som" s={20} c="mute" />
        <input className={k("vol")} type="range" min={10} max={100} value={Math.round(pref.vol * 100)} aria-label="Volume dos sons" style={{ "--v0": `${Math.round((pref.vol * 100 - 10) / .9)}%` } as CSSProperties}
          onChange={(event) => setSoundPreference({ vol: Number(event.target.value) / 100 })} onPointerUp={() => snd("aviso", true)} onKeyUp={() => snd("aviso", true)} /></div>
      <div className={k("list")}>{SOUND_ROWS.map((row) => <div key={row.id} className={k("item")} style={{ minHeight: 56 }}>
        <button type="button" className={k("icn play")} aria-label={`Ouvir ${row.t}`} onClick={() => snd(row.sample, true)}><Ic n="play" s={17} /></button>
        <span className={k("g")}><b className={k("b")}>{row.t}</b></span>
        <button type="button" className={k("tog so")} role="switch" aria-checked={pref[row.id]} aria-label={row.t} onClick={() => set(row.id, !pref[row.id], row.sample)}><i /></button></div>)}</div>
      <div className={k("card")} style={{ ...card, marginTop: 10 }}><Tog t="Silêncio à noite" s="Das 22h às 7h" on={pref.noite} go={(noite) => setSoundPreference({ noite })} /></div>
    </div>}
    <div className={k("card")} style={{ ...card, marginTop: 10 }}><Tog t="Sinais de cuidado" s="Balõezinhos com convites e lembretes, até três por dia" on={signals} go={setSignals} />
      <Tog t="Recepção do dia" s="Boas-vindas com atalhos na primeira entrada do dia" on={hello} go={setHello} /></div>
    {children}
  </Sheet>;
}

const THEMES: ThemePreference[] = ["CLARO", "ESCURO", "AUTO"];
const MOTIONS: MotionPreference[] = ["auto", "full", "reduced"];
/** Aparência deste aparelho: tema, tamanho do texto e animações. */
export function AppearanceSheet({ storageId, scale, onScale, close }: { storageId: string; scale: number; onScale: (value: number) => void; close: () => void }) {
  const { theme, updateTheme } = useThemePreference(storageId);
  const motion = useSyncExternalStore(subscribeMotion, getMotionSnapshot, () => "auto:normal").split(":")[0] as MotionPreference;
  return <Sheet t="Aparência" onClose={close}>
    <h3 style={{ margin: "4px 0 10px" }}>Tema</h3>
    <Seg label="Tema" items={["Claro", "Escuro", "Automático"]} at={Math.max(0, THEMES.indexOf(theme))} go={(index) => updateTheme(THEMES[index])} />
    <h3 style={{ margin: "24px 0 10px" }}>Tamanho do texto</h3>
    <div className={k("cnt")} role="group" aria-label="Tamanho de todo o sistema">
      <button type="button" aria-label="Diminuir todo o sistema" disabled={scale <= .85} onClick={() => onScale(scale - .05)}><Ic n="minus" s={24} /></button>
      <button type="button" onClick={() => onScale(1)} aria-label="Restaurar tamanho padrão" style={{ background: "none", boxShadow: "none" }}><b>{Math.round(scale * 100)}%</b></button>
      <button type="button" aria-label="Aumentar todo o sistema" disabled={scale >= 1.25} onClick={() => onScale(scale + .05)}><Ic n="plus" s={24} /></button></div>
    <h3 style={{ margin: "24px 0 10px" }}>Animações</h3>
    <Seg label="Animações" items={["Do aparelho", "Completas", "Reduzidas"]} at={Math.max(0, MOTIONS.indexOf(motion))} go={(index) => setMotionPreference(MOTIONS[index])} />
  </Sheet>;
}

/** Conta e comunidade: quem entrou, em qual comunidade, e para onde trocar. */
export function AccountSheet({ me, email, role, community, communities, switching, onSwitch, onAccount, onNotes, onAppearance, slug, owner, onLeave, close, about }: {
  me: Face; email: string; role: string; community: { id: number; name: string; logo: ReactNode; detail: string }; communities: { id: number; name: string }[]; switching: boolean; onSwitch: (id: number) => void;
  onAccount: () => void; onNotes?: () => void; onAppearance: () => void; slug: string; owner: boolean; onLeave: () => void; close: () => void; about: string;
}) {
  const [term, setTerm] = useState("");
  const others = useMemo(() => communities.filter((item) => item.id !== community.id && plain(item.name).includes(plain(term.trim()))), [communities, community.id, term]);
  const many = communities.length > 6;
  return <Sheet t="Sua conta" onClose={close} busy={switching}>
    <button type="button" className={k("item")} onClick={() => { close(); onAccount(); }}><Av p={me} z={56} /><span className={k("g")}><b className={k("b")} style={{ fontSize: 17 }}>{me.nome}</b><HqL p={me} x={role} /><span className={k("mute sm cut")}>{email}</span></span><Ic n="next" s={18} c="mute" /></button>
    <div className={k("card")} style={{ margin: "14px 0 6px", padding: 14 }}>
      <div className={k("row")}>{community.logo}<span className={k("g")}><b className={k("b")}>{community.name}</b><span className={k("mute sm")} style={{ display: "block" }}>{community.detail}</span></span><span className={k("tag v")}>Aberta</span></div>
      {about && <p style={{ marginTop: 10, color: "var(--ink2)" }}>{about}</p>}
      <a className={k("btn s sml w")} style={{ marginTop: 12 }} href={`/comunidades/${slug}`}><span className={k("lbl")}><Ic n="sala" s={18} />Ver página pública</span></a>
    </div>
    {communities.length > 1 && <>
      <div className={k("gl2")}>Trocar comunidade</div>
      {many && <label className={k("search")} style={{ margin: "8px 0" }}><Ic n="search" /><input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Pesquisar comunidade" aria-label="Pesquisar comunidade vinculada" /></label>}
      <div className={k("list")}>{others.map((item) => <button key={item.id} type="button" className={k("item li")} disabled={switching} onClick={() => onSwitch(item.id)}><Av p={{ nome: item.name, id: item.id }} z={40} /><span className={k("g")}><b className={k("b")}>{item.name}</b></span><Ic n="swap" s={18} c="mute" /></button>)}
        {!others.length && <p className={k("mute")} role="status" style={{ padding: "10px 0" }}>Nenhuma comunidade encontrada.</p>}</div></>}
    <div className={k("stack")} style={{ marginTop: 14, gap: 0 }}>
      <Item i="gear" t="Meu perfil e conta" s="Foto, dados e arquivos" onClick={() => { close(); onAccount(); }} />
      {onNotes && <Item i="people" t="Meus vínculos" s="Seus dados, equipes e células nesta comunidade" onClick={() => { close(); onNotes(); }} />}
      <Item i="sun" t="Aparência" s="Tema, tamanho do texto e animações" onClick={onAppearance} />
      {owner && <Item i="shield" t="Área do proprietário" s="Gestão da plataforma" href="/proprietario" />}
      <Item i="sair" t="Sair da conta" s="Volta para a tela de entrada" onClick={onLeave} />
    </div>
  </Sheet>;
}

export function LeaveSheet({ close, before }: { close: () => void; before: () => void }) {
  return <Sheet t="Sair da conta?" mid onClose={close} foot={<><Btn c="s" onClick={close}>Continuar</Btn>
    <form action="/api/auth/logout" method="post" style={{ flex: 1, display: "flex" }} onSubmit={before}><button type="submit" className={k("btn bad w")}><span className={k("lbl")}><Ic n="sair" s={20} />Sair</span></button></form></>}>
    <p style={{ color: "var(--ink2)" }}>Você vai precisar entrar de novo para abrir a sua comunidade. Os avisos em segundo plano deste aparelho param.</p>
    <div style={{ marginTop: 12 }}><Icn n="lock" c="v" /></div>
  </Sheet>;
}
