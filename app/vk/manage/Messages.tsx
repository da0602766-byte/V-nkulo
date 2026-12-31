"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_COMMUNITY_HIGHLIGHT, topIsLive, TOP_TONES, type CommunityHighlight, type TopTone } from "../../lib/community-highlight";
import type { CommunityTheme } from "../../lib/community-theme";
import { ask, isAbort } from "../api";
import { communityColors } from "../central/art";
import { toneStyle, TONES } from "../central/tones";
import { HighlightCard } from "../central/Highlight";
import { k } from "../k";
import { useParam, visit } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { moment } from "../time";
import { forgetToday } from "../today";
import { Block, Btn, Chips, Ic, Item, Note, Tag, Tog } from "../ui";
import { Failed, Inline, Loading, Section } from "./parts";
import { PhotoRow } from "./Photo";

type Data = { communityId: number; highlight: CommunityHighlight; canUpload: boolean };
type Patch = Partial<CommunityHighlight>;
type Part = "mural" | "menu" | "pedidos";
const DAYS = [["1", "1 dia"], ["7", "7 dias"], ["30", "30 dias"]] as const;
const ICONS = [["heart", "Mãos unidas"], ["sparkle", "Estrela"], ["none", "Sem símbolo"]] as const;
const isPart = (value: string | null): value is Part => value === "mural" || value === "menu" || value === "pedidos";

/** O que a comunidade diz para todo mundo: topo da Central, mural, lateral e Pedidos. */
export default function Messages({ now, theme, onChanged }: { now: number; theme: CommunityTheme; onChanged: () => void }) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  const [text, setText] = useState(""), [days, setDays] = useState<(typeof DAYS)[number][0]>("7"), [saved, setSaved] = useState(0), [tone, setTone] = useState<TopTone>("COMUNIDADE");
  const field = useRef<HTMLInputElement>(null), part = useParam("parte"), colors = communityColors(theme.paletteId);
  useEffect(() => {
    const controller = new AbortController();
    ask<Data>("/api/pilot/community-highlight", { signal: controller.signal, fallback: "As mensagens não abriram agora." }).then((next) => { setData({ ...next, highlight: { ...DEFAULT_COMMUNITY_HIGHLIGHT, ...next.highlight } }); setText(next.highlight.topText || ""); setTone(next.highlight.topTone || "COMUNIDADE"); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const store = useCallback(async (highlight: Patch, topDays?: number) => {
    const next = await ask<{ highlight: CommunityHighlight }>("/api/pilot/community-highlight", { method: "PATCH", body: { communityId: data?.communityId, highlight, ...(topDays ? { topDays } : {}) }, fallback: "Não foi possível salvar. O que você escreveu continua aqui." });
    setData((current) => current && { ...current, highlight: { ...DEFAULT_COMMUNITY_HIGHLIGHT, ...next.highlight } }); setSaved(Date.now()); forgetToday(); onChanged();
  }, [data?.communityId, onChanged]);
  if (!data) return <Section t="Mensagens e imagens">{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Carregando as mensagens" />}</Section>;

  const value = data.highlight, live = topIsLive(value, Math.max(now, saved)), until = moment(value.topUntil);
  const empty = () => { if (text.trim()) return false; field.current?.focus(); say({ snd: "erro", i: "info", t: "Escreva a mensagem primeiro" }); return true; };
  const publish = <Btn i="mega" run={async () => { if (empty()) return false; await store({ topText: text, topOn: true, topTone: tone }, Number(days)); return () => say({ snd: "pub", i: "mega", t: "Aviso publicado", s: "É o primeiro do cartão do mural" }); }}>Publicar aviso</Btn>;
  const toggle = async (on: boolean) => {
    if (on && empty()) return;
    snd("toque");
    // Ligar de novo depois do prazo conta os dias a partir de agora.
    try { await store(on ? { topText: text, topOn: true, topTone: tone } : { topOn: false }, on && !(Date.parse(value.topUntil) > Date.now()) ? Number(days) : undefined); } catch (cause) { sayError(cause); }
  };
  const open = (next: Part) => visit({ parte: next }, "none", true), close = () => visit({ parte: null }, "none", true);
  return <Section t="Mensagens e imagens" actions={{ main: publish }} placed>
    <div className={k("avp")} style={toneStyle(tone, colors)}><i aria-hidden="true" /><span><Ic n="mega" s={16} />Aviso da comunidade</span><b className={k("d")}>{text.trim() || "Seu aviso aparece assim"}</b></div>
    <label className={k("field")} style={{ marginTop: 16 }}><span>Aviso</span><input ref={field} maxLength={90} value={text} onChange={(event) => setText(event.target.value)} /></label>
    <div className={k("lab")} style={{ marginTop: 16 }}>Cor</div>
    <div className={k("tons")} role="radiogroup" aria-label="Cor do aviso">{TOP_TONES.map((id) => <button key={id} type="button" role="radio" aria-checked={tone === id} className={k(tone === id && "on") || undefined} style={toneStyle(id, colors)} onClick={() => { setTone(id); snd("toque"); }}><i />{TONES[id]}</button>)}</div>
    <div className={k("lab")} style={{ marginTop: 16 }}>Fica no ar por</div>
    <Chips label="Fica no ar por" at={days} go={setDays} items={DAYS.map(([id, t]) => ({ id, t }))} />
    <Inline>{publish}</Inline>
    <div className={k("card")} style={{ padding: "4px 16px", marginTop: 18 }}><Tog t="Mostrar na Central" s={live ? `No ar agora, até ${until.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}` : value.topOn && value.topText ? "O prazo terminou" : "Guardado, sem aparecer"} on={live} go={(on) => void toggle(on)} /></div>
    <Block t="O que mais o cartão mostra"><div className={k("card")} style={{ padding: "4px 16px" }}>
      <Tog t="Palavra do dia" s="Um versículo da Bíblia Livre, novo a cada dia" on={value.cardVerse} go={(cardVerse) => void store({ cardVerse }).catch(sayError)} />
      <Tog t="Próximo evento" s="Junto do versículo, com um toque para abrir" on={value.cardEvent} go={(cardEvent) => void store({ cardEvent }).catch(sayError)} /></div></Block>
    <Block t="Outros espaços"><div className={k("list")}>
      <Item i={value.signatureIcon === "sparkle" ? "star" : "hands"} t="Frase do mural" s={value.signatureText.replace(/\s+/g, " ")} onClick={() => open("mural")} />
      <Item i="mega" t="Destaque da lateral" s={value.title.replace(/\s+/g, " ") || "Imagem, chamada e versículo"} end={<Tag c={value.enabled ? "ok" : ""}>{value.enabled ? "No ar" : "Oculto"}</Tag>} onClick={() => open("menu")} />
      <Item i="img" t="Imagem de Pedidos" s={value.prayerImageUrl ? "Foto da comunidade" : "Imagem do Vínkulo"} onClick={() => open("pedidos")} /></div></Block>
    {isPart(part) && <PartSheet key={part} part={part} value={value} canUpload={data.canUpload} save={store} onClose={close} />}
  </Section>;
}

const TITLES: Record<Part, string> = { mural: "Frase do mural", menu: "Destaque da lateral", pedidos: "Imagem de Pedidos" };
function PartSheet({ part, value, canUpload, save, onClose }: { part: Part; value: CommunityHighlight; canUpload: boolean; save: (next: Patch) => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState(value), set = (next: Patch) => setDraft((current) => ({ ...current, ...next }));
  const { signatureText, signatureIcon, enabled, eyebrow, title, content, verse, reference, imageUrl, imageAlt, prayerImageUrl, prayerImageAlt } = draft;
  const problem = part === "mural" ? !signatureText.trim() ? "Escreva a frase do mural." : ""
    : part === "menu" ? enabled && ![title, content, verse, imageUrl].some((item) => item.trim()) ? "Escreva um título, uma mensagem ou um versículo, ou coloque uma imagem." : imageUrl.trim() && !imageAlt.trim() ? "Descreva a imagem para quem usa leitor de tela." : ""
      : prayerImageUrl.trim() && !prayerImageAlt.trim() ? "Descreva a imagem para quem usa leitor de tela." : "";
  const change: Patch = part === "mural" ? { signatureText, signatureIcon } : part === "menu" ? { enabled, eyebrow, title, content, verse, reference, imageUrl, imageAlt } : { prayerImageUrl, prayerImageAlt };
  const text = (label: string, key: "eyebrow" | "title" | "content" | "verse" | "reference", max: number, tall = false, placeholder?: string): ReactNode => <label className={k("field")}><span>{label}</span>{tall ? <textarea maxLength={max} value={draft[key]} placeholder={placeholder} onChange={(event) => set({ [key]: event.target.value })} /> : <input maxLength={max} value={draft[key]} placeholder={placeholder} onChange={(event) => set({ [key]: event.target.value })} />}</label>;
  return <Sheet full t={TITLES[part]} onClose={onClose} foot={<Btn i="check" disabled={Boolean(problem)} run={async () => { await save(change); return () => { onClose(); say({ i: "check", t: `${TITLES[part]} atualizad${part === "menu" ? "o" : "a"}`, s: "Toda a comunidade já vê" }); }; }}>Salvar</Btn>}>
    <div className={k("stack")}>
      {part === "mural" && <><label className={k("field")}><span>Frase</span><textarea maxLength={100} value={signatureText} onChange={(event) => set({ signatureText: event.target.value })} /></label>
        <div className={k("lab")}>Símbolo</div><Chips label="Símbolo" at={signatureIcon} go={(id) => set({ signatureIcon: id })} items={ICONS.map(([id, t]) => ({ id, t }))} />
        <div className={k("frs")} aria-hidden="true"><span>{signatureText}</span>{signatureIcon !== "none" && <Ic n={signatureIcon === "heart" ? "hands" : "star"} s={18} />}</div></>}
      {part === "menu" && <><div className={k("dst", imageUrl && "foto")} style={{ margin: 0 }}><HighlightCard value={draft} /></div>
        <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Mostrar na lateral" s="Aparece no computador, na Central" on={enabled} go={(on) => set({ enabled: on })} /></div>
        {text("Chamada curta", "eyebrow", 60)}{text("Título", "title", 120, true)}{text("Mensagem", "content", 400, true)}{text("Versículo", "verse", 500, true, "Escreva o texto do versículo")}{text("Referência bíblica", "reference", 80, false, "Salmos 133:1")}
        <Picture url={imageUrl} alt={imageAlt} canUpload={canUpload} onUrl={(url) => set({ imageUrl: url, ...(url ? {} : { imageAlt: "" }) })} onAlt={(alt) => set({ imageAlt: alt })} /></>}
      {part === "pedidos" && <><p className={k("mute")}>Uma foto da comunidade no lugar da imagem do Vínkulo, no topo de Pedidos.</p>
        <Picture url={prayerImageUrl} alt={prayerImageAlt} canUpload={canUpload} onUrl={(url) => set({ prayerImageUrl: url, ...(url ? {} : { prayerImageAlt: "" }) })} onAlt={(alt) => set({ prayerImageAlt: alt })} /></>}
      {problem && <p className={k("mute sm")} role="status">{problem}</p>}
    </div>
  </Sheet>;
}

function Picture({ url, alt, canUpload, onUrl, onAlt }: { url: string; alt: string; canUpload: boolean; onUrl: (url: string) => void; onAlt: (alt: string) => void }) {
  return <>{canUpload && <PhotoRow t="Foto" s={url ? "Pronta para salvar" : "Fica guardada no Google Drive da comunidade"} url={url} purpose="community-banner" onChange={onUrl} />}
    <label className={k("field")}><span>Ou o endereço de uma imagem</span><input type="url" inputMode="url" autoCapitalize="none" autoComplete="off" maxLength={2000} placeholder="https://" value={url} onChange={(event) => onUrl(event.target.value)} /></label>
    {url && <label className={k("field")}><span>O que a imagem mostra</span><input maxLength={180} value={alt} placeholder="Pessoas orando de mãos dadas" onChange={(event) => onAlt(event.target.value)} /></label>}
    {!canUpload && <Note i="info">Só quem administra a comunidade envia arquivos. Você pode usar o endereço de uma imagem já publicada.</Note>}</>;
}
