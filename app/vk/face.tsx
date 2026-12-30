import SafeImage from "../components/SafeImage";
import { hierarchyLevel } from "../lib/community-hierarchy.mjs";
import { formatOfficialTitle } from "../lib/official-badge";
import { k } from "./k";

/** Pessoa como as telas mostram: h é o nível da hierarquia (0 a 5). */
export type Face = { nome: string; foto?: string | null; h?: number; id?: number | null; on?: boolean; titulo?: string | null };

const TINT = [["#E9E2FA", "#3E1791"], ["#DDEBFB", "#0B4A86"], ["#DFF3E8", "#0B5B3D"], ["#FBE7DA", "#8A3D0C"], ["#FBE0EA", "#8D1F4D"], ["#E6E6EC", "#33303F"], ["#FFF0CC", "#6B4700"], ["#D9F2F4", "#0B555D"]];
export const LEVELS = ["Membro", "Aspirante", "Diácono", "Presbítero", "Pastor", "Bispo"];
export const METALS = ["", "Ferro", "Bronze", "Prata", "Ouro", "Diamante"];

export const ini = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "V") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
};
export const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const tint = (face: Face) => TINT[(Number.isFinite(face.id) && face.id ? Math.abs(Number(face.id)) : [...face.nome].reduce((sum, letter) => sum + letter.charCodeAt(0), 0)) % TINT.length];

/** Monta a pessoa a partir dos campos que o servidor devolve. */
export function face(person: { nome?: string | null; name?: string | null; foto_perfil?: string | null; foto?: string | null; titulo_oficial?: string | null; titulo?: string | null; papel?: string | null; id?: number | null; usuario_id?: number | null; on?: boolean }): Face {
  const titulo = person.titulo_oficial ?? person.titulo ?? "";
  return {
    nome: person.nome || person.name || "Pessoa", foto: person.foto_perfil ?? person.foto ?? null, titulo,
    h: hierarchyLevel(titulo, person.papel || "MEMBRO"), id: person.usuario_id ?? person.id ?? null, on: person.on,
  };
}

const GLYPHS = [
  <g key="0"><circle cx="12" cy="8.5" r="3.5" /><path d="M5.5 20c.7-3.6 3.2-5.5 6.5-5.5s5.8 1.9 6.5 5.5" /></g>,
  <path key="1" d="m5 15 7-6 7 6" />,
  <path key="2" d="m5 12 7-6 7 6M5 19l7-6 7 6" />,
  <path key="3" d="m5 9.5 7-6 7 6M5 15.5l7-6 7 6M5 21.5l7-6 7 6" />,
  <path key="4" fill="currentColor" strokeWidth="1.5" d="m12 2.5 2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.5l-5.9 3.3 1.3-6.7L2.5 9.5l6.6-.8z" />,
  <path key="5" strokeWidth="2.6" d="M7 3.5h10l4.5 6L12 21.5 2.5 9.5zM2.5 9.5h19M12 21.5l-4-12L12 3.5l4 6z" />,
];
/** Desenho do nível: a forma também conta o nível, não só a cor. */
export function HqG({ h, z = 12 }: { h: number; z?: number }) {
  return <svg width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{GLYPHS[h] || GLYPHS[0]}</svg>;
}
/** Medalha do nível: decorativa, o nome do nível sempre vem escrito ao lado. */
export function HqM({ h, z = 44, c = "" }: { h: number; z?: number; c?: string }) {
  return <span className={k("hqm", c)} data-h={h} style={{ "--z": `${z}px` } as React.CSSProperties} aria-hidden="true"><i><HqG h={h} z={Math.round(z * .46)} /></i></span>;
}
/** Título com o metal do nível. Membro e funções sem nível não ganham pílula. */
export function HqT({ p }: { p: Pick<Face, "h" | "titulo"> }) {
  if (!p.h) return null;
  return <span className={k("hqt")} data-h={p.h}><HqG h={p.h} z={11} />{formatOfficialTitle(p.titulo) || LEVELS[p.h]}</span>;
}
/** Linha do nível: pílula do metal e o que vier junto (equipe, função). */
export function HqL({ p, x }: { p: Face; x?: React.ReactNode }) {
  const role = !p.h && p.titulo ? formatOfficialTitle(p.titulo) : "";
  return <span className={k("hql")}><HqT p={p} /><span className={k("mute sm cut")}>{x ?? (p.h ? "" : role || "Membro")}</span></span>;
}

export function Av({ p, z = 46, on = false }: { p: Face; z?: number; on?: boolean }) {
  const [back, ink] = tint(p);
  return <span className={k("av", on && p.on && "on")} data-h={p.h || undefined} aria-hidden="true"
    style={{ "--z": `${z}px`, "--ac": back, "--at": ink } as React.CSSProperties}>
    {p.foto ? <SafeImage className={k("avf")} loading="lazy" fallbackName={p.nome} fallbackKind="avatar" src={p.foto} alt="" /> : ini(p.nome)}
    {Boolean(p.h) && z >= 40 && <i className={k("hqbd")}><HqG h={p.h!} z={Math.max(9, Math.round(z * .2))} /></i>}
  </span>;
}
export function Avs({ list, z = 34, max = 4 }: { list: Face[]; z?: number; max?: number }) {
  return <span className={k("avs")}>{list.slice(0, max).map((person, index) => <Av key={`${person.id ?? person.nome}:${index}`} p={person} z={z} />)}</span>;
}

/** Escolher um nível. */
export function HqPk({ value, onPick, from = 0, to = 5, label = "Hierarquia" }: { value: number | null; onPick: (level: number) => void; from?: number; to?: number; label?: string }) {
  return <div className={k("hqpk")} role="radiogroup" aria-label={label}>{LEVELS.map((name, level) => level < from ? null :
    <button key={name} type="button" role="radio" aria-checked={value === level} className={value === level ? k("on") : undefined} disabled={level > to} onClick={() => onPick(level)}>
      <HqM h={level} z={34} /><b>{name}</b>
    </button>)}</div>;
}
