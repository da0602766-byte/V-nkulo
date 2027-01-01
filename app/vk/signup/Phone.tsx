"use client";
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { SetupData, SetupStep } from "../../lib/community-setup";
import { Art, communityColors, ministryLook } from "../central/art";
import { HqM, ini } from "../face";
import { k } from "../k";
import { Ic } from "../ui";
import { AREA_KEYS, AREAS } from "./parts";
import { hour, SHORT, teamLook } from "./teams";

/** A comunidade tomando forma dentro de um celular: cada etapa acende a parte que ela muda. */
export default function Phone({ data, at }: { data: SetupData; at: SetupStep | "" }) {
  const screen = useRef<HTMLDivElement>(null), roll = useRef<HTMLDivElement>(null), [a, b, d] = communityColors(data.paleta), areas = AREA_KEYS.filter((key) => data.modulos.includes(key));
  const sign = `${at} ${data.encontros.length} ${data.ministerios.length} ${areas.length} ${data.entrada.boas.length > 0} ${data.convites.length}`;
  // O celular rola sozinho até a parte que está sendo montada.
  useLayoutEffect(() => {
    const view = screen.current, inner = roll.current, part = at && inner?.querySelector<HTMLElement>(`[data-p="${at}"]`);
    if (!view || !inner) return;
    const place = () => { const target = part ? part.offsetTop - Math.max(12, (view.clientHeight - part.offsetHeight) / 2) : 0; inner.style.transform = `translateY(${-Math.max(0, Math.min(target, inner.scrollHeight - view.clientHeight))}px)`; };
    place();
    const watch = new ResizeObserver(place); watch.observe(view);
    return () => watch.disconnect();
  }, [at, sign]);
  const part = (step: SetupStep, children: ReactNode, c = "") => <div data-p={step} className={k("fop", c, at === step && "on")}>{children}</div>, empty = (width: string) => <i className={k("sk")} style={{ width }} />;
  return <div className={k("fone")} style={{ "--fa": a, "--fb": b, "--fd": d } as CSSProperties} role="img" aria-label={`Prévia de ${data.nome}`}><div ref={screen} className={k("fos")} aria-hidden="true"><div ref={roll} className={k("for")}>
    {part("cor", <><div className={k("foc")} key={`${data.paleta} ${data.capa}`}><Art c={[a, b, d]} k={data.capa} /></div><span className={k("fol")}>{ini(data.nome)}</span><b className={k("d")}>{data.nome}</b>{data.cidade && <small><Ic n="pin" s={12} />{data.cidade}</small>}</>, "foh")}
    {part("ent", data.entrada.boas ? <p className={k("fob")} key={data.entrada.boas.length > 0 ? "sim" : "nao"}>{data.entrada.boas}</p> : <p className={k("fob v")}>{empty("88%")}{empty("54%")}</p>)}
    {part("mod", <div className={k("foa")}>{areas.map((key) => <span key={key}><i><Ic n={AREAS[key].i} s={17} /></i>{key === "parking" ? "Vagas" : AREAS[key].t.split(" ")[0]}</span>)}</div>)}
    {part("cul", <><small>Encontros da semana</small>{data.encontros.length ? data.encontros.slice(0, 3).map((item) => <div key={`${item.dia} ${item.hora}`} className={k("foe")}><i>{SHORT[item.dia]}</i><b>Encontro</b><span>{hour(item.hora)}</span></div>) : <div className={k("foe v")}><i />{empty("58%")}</div>}</>)}
    {part("min", <><small>Ministérios</small><div className={k("fom")}>{data.ministerios.length ? data.ministerios.slice(0, 6).map((name) => { const look = ministryLook(teamLook(name)?.[2]); return <span key={name} style={{ background: look.c, color: look.k }}><Ic n={teamLook(name)?.[1] || look.i} s={15} /><b>{name}</b></span>; }) : <><i className={k("sk")} /><i className={k("sk")} /></>}</div></>)}
    {part("hie", <><small>Hierarquia</small><div className={k("fog")}>{[1, 2, 3, 4, 5].map((level) => <HqM key={level} h={level} z={30} />)}</div></>)}
    {part("con", <><small>Quem cuida</small><div className={k("foq")}><i data-me="">{ini(data.dono)}</i>{data.convites.slice(0, 4).map((item) => <i key={item.id}>{item.email.slice(0, 1).toUpperCase()}</i>)}{!data.convites.length && <i className={k("v")}>+</i>}</div></>)}
  </div></div></div>;
}
