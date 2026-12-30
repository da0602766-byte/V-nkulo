"use client";
import { useCallback, useEffect, useState } from "react";
import SafeImage from "../../components/SafeImage";
import { useWorkspaceDraft } from "../../components/WorkspaceDrafts";
import { COMMUNITY_PALETTES, type CommunityPaletteId, type CommunityTheme } from "../../lib/community-theme";
import { ask, isAbort } from "../api";
import { Art, communityColors } from "../central/art";
import { EditProfileSheet, type Community } from "../central/Profile";
import { ini } from "../face";
import { k } from "../k";
import { say, sayError } from "../say";
import { snd } from "../sound";
import { Block, Btn, Ic, Item } from "../ui";
import { Failed, Inline, Loading, Section } from "./parts";
import { PhotoRow, usePhoto } from "./Photo";

type Draft = Pick<CommunityTheme, "paletteId" | "cover" | "bannerUrl">;
const FIRST: CommunityPaletteId[] = ["MAR", "VIOLETA", "TERRA", "FOLHA", "CEU", "GRAFITE"];
const palettes = [...FIRST.map((id) => COMMUNITY_PALETTES.find((item) => item.id === id)!), ...COMMUNITY_PALETTES.filter((item) => !FIRST.includes(item.id))];
const pick = ({ paletteId, cover, bannerUrl }: CommunityTheme): Draft => ({ paletteId, cover, bannerUrl });

/** Cores, capa, logo e nome da comunidade. */
export default function Look({ members, onTheme, onName }: { members: number | null; onTheme: (theme: CommunityTheme) => void; onName: (name: string) => void }) {
  const [theme, setTheme] = useState<CommunityTheme | null>(null), [draft, setDraft] = useState<Draft | null>(null);
  const [profile, setProfile] = useState<{ community: Community; canEdit: boolean; canDescribe: boolean } | null>(null);
  const [error, setError] = useState(""), [turn, setTurn] = useState(0), [more, setMore] = useState(false), [editing, setEditing] = useState(false);
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    Promise.all([ask<{ theme: CommunityTheme }>("/api/pilot/community-theme", { signal, fallback: "A aparência não abriu agora." }), ask<{ community: Community; canEdit: boolean; canDescribe: boolean }>("/api/pilot/comunidades", { signal, fallback: "O perfil da comunidade não abriu agora." })])
      .then(([look, about]) => { setTheme(look.theme); setDraft(pick(look.theme)); setMore(!FIRST.includes(look.theme.paletteId)); setProfile(about); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const change = (next: Partial<Draft>) => { setDraft((current) => current && { ...current, ...next }); snd("toque"); };
  const cover = usePhoto("community-banner", (bannerUrl) => { change({ bannerUrl }); });
  const dirty = Boolean(theme && draft && JSON.stringify(pick(theme)) !== JSON.stringify(draft));
  useWorkspaceDraft(dirty, "Aparência");
  const store = useCallback(async (next: Partial<CommunityTheme>) => {
    const result = await ask<{ theme: CommunityTheme }>("/api/pilot/community-theme", { method: "PATCH", body: next, fallback: "Não foi possível salvar a aparência." });
    setTheme(result.theme); onTheme(result.theme); return result.theme;
  }, [onTheme]);
  // Logo e papel de parede valem assim que a imagem chega; o que está em edição continua em edição.
  const image = async (key: "logoUrl" | "wallpaperUrl", url: string) => {
    const before = theme?.[key] || "";
    try { await store({ [key]: url }); say({ i: "img", t: url ? "Imagem atualizada" : "Imagem removida", l: "Desfazer", f: () => { void store({ [key]: before }).catch(sayError); } }); } catch (cause) { sayError(cause); }
  };
  if (!theme || !draft || !profile) return <Section t="Aparência">{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Carregando a aparência" />}</Section>;

  const colors = communityColors(draft.paletteId), { community } = profile, name = community.nome;
  const save = <Btn i="check" run={async () => { const saved = await store(draft); setDraft(pick(saved)); return () => say({ i: "cor", t: "Aparência atualizada", s: "Todos já veem a nova capa" }); }}>Salvar aparência</Btn>;
  return <Section t="Aparência" actions={{ main: save }} placed>
    <div className={k("gpv")}><div className={k("art")}>{draft.bannerUrl ? <SafeImage className={k("cimg")} src={draft.bannerUrl} alt="" /> : <Art c={colors} k={draft.cover} />}</div>
      <span className={k("col")} style={{ "--z": "64px", background: colors[0] } as React.CSSProperties}>{theme.logoUrl ? <SafeImage src={theme.logoUrl} alt="" /> : ini(name)}</span><b className={k("d")}>{name}</b>
      <span className={k("mute sm")}>{[community.cidade, members !== null && `${members} ${members === 1 ? "membro" : "membros"}`].filter(Boolean).join(" · ")}</span></div>
    <div className={k("lab")} style={{ margin: "20px 0 10px" }}>Paleta</div>
    <div className={k("pals")}>{palettes.slice(0, more ? undefined : FIRST.length).map((palette) => { const [a, b, d] = communityColors(palette.id), on = draft.paletteId === palette.id; return <button key={palette.id} type="button" className={k(on && "on") || undefined} aria-pressed={on} title={palette.description} onClick={() => change({ paletteId: palette.id })}><i style={{ background: `linear-gradient(135deg,${a} 50%,${b} 50% 78%,${d} 78%)` }} />{palette.name}</button>; })}</div>
    {!more && <button type="button" className={k("link")} style={{ marginTop: 4 }} onClick={() => setMore(true)}>Mais cores</button>}
    <div className={k("lab")} style={{ margin: "20px 0 10px" }}>Capa</div>
    <div className={k("caps")}>{([0, 1, 2] as const).map((kind) => { const on = !draft.bannerUrl && draft.cover === kind; return <button key={kind} type="button" className={k(on && "on") || undefined} aria-pressed={on} aria-label={`Capa ${kind + 1}`} onClick={() => change({ cover: kind, bannerUrl: "" })}><Art c={colors} k={kind} /></button>; })}
      {cover.slot}<button type="button" className={k(draft.bannerUrl && "on") || undefined} aria-label={draft.bannerUrl ? "Trocar a imagem da capa" : "Enviar imagem"} aria-busy={cover.busy || undefined} disabled={cover.busy} onClick={cover.pick}>{draft.bannerUrl ? <SafeImage className={k("cimg")} src={draft.bannerUrl} alt="" /> : <Ic n="img" s={24} />}</button></div>
    <Inline>{save}</Inline>
    <p className={k("mute sm")} style={{ marginTop: 16 }}>A paleta colore a capa e o perfil. Botões e avisos continuam iguais para todos.</p>
    <Block t="Identidade"><div className={k("list")}>
      <PhotoRow t="Logo" s={theme.logoUrl ? "Aparece no topo e no perfil" : "Sem logo, aparecem as iniciais"} url={theme.logoUrl} purpose="community-logo" onChange={(url) => image("logoUrl", url)} />
      <PhotoRow t="Papel de parede" s={theme.wallpaperUrl ? "Aparece atrás do mural da Central" : "Opcional, atrás do mural da Central"} url={theme.wallpaperUrl} purpose="community-banner" onChange={(url) => image("wallpaperUrl", url)} />
      {profile.canDescribe && <Item i="edit" t={profile.canEdit ? "Nome, cidade e apresentação" : "Cidade e apresentação"} s={community.cidade || "Cidade ainda não informada"} onClick={() => setEditing(true)} />}</div></Block>
    {editing && <EditProfileSheet community={community} fixedName={!profile.canEdit} onClose={() => setEditing(false)} onSaved={(next) => { setProfile({ ...profile, community: next }); if (next.nome !== name) onName(next.nome); }} />}
  </Section>;
}
