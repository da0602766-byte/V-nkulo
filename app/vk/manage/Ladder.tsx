"use client";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { HIERARCHY_ACCESS, HIERARCHY_KEYS, HIERARCHY_MODELS, OWNER_ONLY, hierarchyModel } from "../../lib/community-hierarchy.mjs";
import { motionAllowed } from "../../lib/internal-motion";
import { HqM, LEVELS, METALS } from "../face";
import { ACCESS_ICON, countAccess } from "../Hier";
import { k } from "../k";
import { buzz } from "../nav";
import { say } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Icn, Note, Seg } from "../ui";

export type Levels = Record<string, number>;
type Access = { label: string; group: string; detail: string; module?: string; sensitive?: boolean; consequence?: string };
type Model = { label: string; detail: string; levels: Levels };
export const ACCESS = HIERARCHY_ACCESS as unknown as Record<string, Access>;
const MODELS = HIERARCHY_MODELS as unknown as Record<string, Model>;
export const startsAt = (level: number) => level >= OWNER_ONLY ? "Só com você" : level === 5 ? "Só Bispo" : level ? `De ${LEVELS[level]} para cima` : "Todos os níveis";
export const accessKeys = (modules: readonly string[]) => HIERARCHY_KEYS.filter((key) => !ACCESS[key].module || modules.includes(ACCESS[key].module as string));
const grouped = (keys: string[]) => [...keys.reduce((map, key) => map.set(ACCESS[key].group, [...(map.get(ACCESS[key].group) || []), key]), new Map<string, string[]>())];

/**
 * Escada de permissões: cada acesso tem um nível em que começa e vale dali para
 * cima. A Gestão e o cadastro do assinante usam a mesma, e o servidor confere
 * tudo de novo. Devolve os degraus e o editor separados para cada tela compor.
 */
export function useLadder({ levels, onChange, modules }: { levels: Levels; onChange: (levels: Levels) => void; modules: readonly string[] }) {
  const [at, setAt] = useState({ level: 2, compare: false, open: false });
  const [asking, setAsking] = useState<{ key: string; level: number } | null>(null);
  const body = useRef<HTMLDivElement>(null), slide = useRef(0), touch = useRef<{ x: number; y: number } | null>(null), swiped = useRef(0);
  const { level } = at, keys = accessKeys(modules), total = (value: number) => keys.filter((key) => levels[key] <= value).length;
  const model = hierarchyModel(levels) as string;
  useLayoutEffect(() => {
    const from = slide.current; slide.current = 0;
    if (from && motionAllowed()) body.current?.animate([{ opacity: 0, transform: `translateX(${from > 0 ? 26 : -26}px)` }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
  }, [at]);

  const show = (next: number) => {
    if (next < 0 || next > 5 || (next === level && !at.compare)) return;
    slide.current = next > level ? 1 : -1; buzz(8); snd("toque");
    setAt({ level: next, compare: false, open: false });
  };
  const put = (key: string, next: number) => { onChange({ ...levels, [key]: next }); buzz(8); snd("toque"); };
  // Liberar algo sensível para os primeiros níveis pede uma confirmação.
  const choose = (key: string, next: number) => {
    if (next === levels[key]) return;
    if (ACCESS[key].sensitive && next < 1) { say({ snd: "erro", i: "lock", t: "Comece em Aspirante ou acima", s: "Todo mundo entra como Membro" }); return; }
    if (ACCESS[key].sensitive && next < 3 && next < levels[key]) setAsking({ key, level: next });
    else put(key, next);
  };
  const toggle = (key: string) => choose(key, ACCESS[key].sensitive && !level ? 0 : levels[key] <= level ? level + 1 : level);
  const describe = (key: string) => {
    const start = levels[key];
    return ACCESS[key].sensitive && !level ? "Não vale para quem acabou de entrar" : start > level && start < OWNER_ONLY ? `Começa em ${LEVELS[start]}` : startsAt(start);
  };

  const stairs = <div className={k("hqe")} role="tablist" aria-label="Hierarquias da comunidade">{LEVELS.map((name, index) => { const count = total(index); return <button key={name} type="button" role="tab" aria-selected={level === index}
    onClick={() => show(index)} style={{ "--bh": `${30 + index * 8 + count * 2.1}px`, "--i": index } as CSSProperties} aria-label={`${name}${METALS[index] ? `, ${METALS[index].toLowerCase()}` : ""}, ${countAccess(count)}`}>
    <HqM h={index} z={36} /><span className={k("hqb")} data-h={index}><b className={k("num")}>{count}</b></span><small>{name}</small></button>; })}</div>;

  const inherited = keys.filter((key) => levels[key] < level), own = keys.filter((key) => levels[key] >= level);
  const editor = <div className={k("hqed")}>
    <div className={k("hqm0")}><div className={k("chips hqmo")} role="group" aria-label="Modelos prontos">{Object.entries(MODELS).map(([id, item]) => <button key={id} type="button" className={k("chip", model === id && "on")} aria-pressed={model === id}
      onClick={() => { slide.current = 1; buzz(10); snd("ok"); onChange({ ...item.levels }); setAt((now) => ({ ...now })); }}>{item.label}</button>)}</div><p className={k("mute sm hqmd")} role="status">{model ? MODELS[model].detail : "Ajustado por você"}</p></div>
    <div className={k("hqvs")}><Seg label="Como mostrar" items={["Por hierarquia", "Comparar"]} at={at.compare ? 1 : 0} go={(index) => { slide.current = 1; setAt({ level, compare: index === 1, open: false }); }} /></div>
    <div className={k("hqco")} ref={body} onPointerDown={(event) => { touch.current = event.pointerType === "mouse" ? null : { x: event.clientX, y: event.clientY }; }} onPointerCancel={() => { touch.current = null; }}
      onPointerUp={(event) => {
        const from = touch.current; touch.current = null;
        if (!from || at.compare) return;
        const distance = event.clientX - from.x;
        if (Math.abs(distance) < 64 || Math.abs(event.clientY - from.y) > 44) return;
        swiped.current = event.timeStamp; show(level + (distance < 0 ? 1 : -1));
      }} onClickCapture={(event) => { if (event.timeStamp - swiped.current < 60) { event.preventDefault(); event.stopPropagation(); } }}>
      {at.compare ? <><p className={k("mute sm")} style={{ margin: "2px 0 6px" }}>Toque no nível em que cada acesso começa.</p>
        {grouped(keys).map(([group, items]) => <div key={group}><div className={k("gl2")}>{group}</div>{items.map((key) => { const start = levels[key]; return <div key={key} className={k("hqcp")}>
          <div className={k("row between")}><b className={k("b")}>{ACCESS[key].label}</b><span className={k("mute sm hqx")}>{startsAt(start)}</span></div>
          <div className={k("hqds")} role="radiogroup" aria-label={`${ACCESS[key].label}: a partir de`}>{[0, 1, 2, 3, 4, 5, OWNER_ONLY].map((value) => <button key={value} type="button" role="radio" aria-checked={start === value} aria-label={startsAt(value)}
            className={(value < OWNER_ONLY ? value >= start : start === OWNER_ONLY) ? k("on") : undefined} onClick={() => choose(key, value)}>{value === OWNER_ONLY ? <Ic n="lock" s={16} /> : <HqM h={value} z={26} />}</button>)}</div></div>; })}</div>)}</>
        : <><div className={k("hqh")}><button type="button" className={k("ib")} disabled={!level} onClick={() => show(level - 1)} aria-label="Nível anterior"><Ic n="back" s={22} /></button><HqM h={level} z={42} c="br" />
          <span className={k("g")} aria-live="polite"><b className={k("d")}>{LEVELS[level]}</b><span className={k("mute sm hqn")}>{[METALS[level], countAccess(total(level))].filter(Boolean).join(" · ")}</span></span>
          <button type="button" className={k("ib")} disabled={level > 4} onClick={() => show(level + 1)} aria-label="Próximo nível"><Ic n="next" s={22} /></button></div>
          {!level && <Note i="check">Todo membro já vê o mural e a agenda, faz pedidos, confirma escala e fala com a liderança.</Note>}
          {inherited.length > 0 && <><button type="button" className={k("hqhe")} aria-expanded={at.open} onClick={() => { slide.current = 1; setAt({ ...at, open: !at.open }); }}><span className={k("hqst")}>{[...new Set(inherited.map((key) => levels[key]))].sort().map((value) => <HqM key={value} h={value} z={24} />)}</span>
            <span className={k("g")}><b className={k("b")}>{inherited.length > 1 ? `${inherited.length} acessos já vêm` : "1 acesso já vem"} de baixo</b></span><Ic n={at.open ? "down" : "next"} s={17} c="mute" /></button>
            {at.open && <div className={k("hqhl rise")}>{inherited.map((key) => <button key={key} type="button" onClick={() => show(levels[key])}><HqM h={levels[key]} z={22} /><span className={k("g")}>{ACCESS[key].label}</span><span className={k("mute sm")}>{LEVELS[levels[key]]}</span></button>)}</div>}</>}
          {grouped(own).map(([group, items]) => <div key={group}><div className={k("gl2")}>{group}</div>{items.map((key) => { const locked = Boolean(ACCESS[key].sensitive) && !level; return <button key={key} type="button" className={k("hqr", locked && "tr")} role="switch" aria-checked={levels[key] <= level} onClick={() => toggle(key)}>
            <Icn n={ACCESS_ICON[key] || "check"} s={19} /><span className={k("g")}><b className={k("b")}>{ACCESS[key].label}</b><span className={k("mute sm")}>{ACCESS[key].detail && `${ACCESS[key].detail}. `}<span className={k("hqx")}>{describe(key)}</span></span></span>
            {locked ? <Ic n="lock" s={18} c="mute" /> : <i className={k("hqw")} />}</button>; })}</div>)}</>}
    </div>
    <div className={k("hqyo")}><Icn n="lock" s={19} /><span className={k("g")}><b className={k("b")}>Sempre com você</b><span className={k("mute sm")}>Plano, permissões e encerramento da comunidade</span></span></div>
    {asking && <Sheet pop t="" label={`Liberar para ${LEVELS[asking.level].toLowerCase()}?`} onClose={() => setAsking(null)} foot={<><Btn c="s" onClick={() => setAsking(null)}>Agora não</Btn><Btn i="check" onClick={() => { put(asking.key, asking.level); snd("trava"); setAsking(null); }}>Liberar</Btn></>}>
      <div className={k("hqcf")}><HqM h={asking.level} z={72} c="br" /><h2>Liberar para {LEVELS[asking.level].toLowerCase()}?</h2><p>Todo {LEVELS[asking.level].toLowerCase()} {ACCESS[asking.key].consequence}.</p><p className={k("mute sm")}>Para uma pessoa só, abra a ficha dela e libere apenas esse acesso.</p></div></Sheet>}
  </div>;
  return { stairs, editor };
}
