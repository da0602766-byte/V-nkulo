"use client";
import { useEffect, useState, type ReactNode } from "react";
import AppIcon, { type AppIconName } from "../components/AppIcon";
import VinkuloMark from "../components/VinkuloMark";
import { arrangeMenu, type MenuGroup, type MenuPrefs } from "../lib/menu-favorites";
import { subscribeThemePreference } from "../lib/theme-preference";
import { useHold } from "./hold";
import { k } from "./k";
import { onNavigate, useWide } from "./nav";
import { setDockSlot, usePageInfo } from "./page";
import { sheetsOpen } from "./Sheet";

export type Area = { id: string; t: string; i: AppIconName; g: string; n?: number; sig?: boolean; href?: string };

/** O que o menu lateral e a folha do celular precisam para favoritas e grupos. */
export type MenuControl = { prefs: MenuPrefs; /** Clicar e segurar põe ou tira das favoritas. */ star: (id: string) => void; fold: (group: string, open: boolean) => void; organize: () => void };

function RailItem({ area, at, go, warm, star, favorite }: { area: Area; at: string; go: (id: string) => void; warm?: (id: string) => void; star: (id: string) => void; favorite: boolean }) {
  const hold = useHold(() => star(area.id)), on = at === area.id;
  const inner = <><AppIcon name={area.i} size={20} /><span className={k("cut")}>{area.t}</span>{area.sig && <i className={k("sig")} />}{area.n ? <span className={k("badge")}>{Math.min(area.n, 99)}</span> : null}</>;
  const title = favorite ? "Segure para tirar das favoritas" : "Segure para deixar nas favoritas";
  return area.href ? <a className={k("n")} href={area.href} title={title} draggable={false} {...hold}>{inner}</a>
    : <button type="button" className={k("n", on && "on")} aria-current={on ? "page" : undefined} title={title} data-chama={area.id}
      data-editor-key={`menu-principal-${area.id}`} onPointerEnter={() => warm?.(area.id)} onFocus={() => warm?.(area.id)} onClick={() => go(area.id)} {...hold}>{inner}</button>;
}
/** Nome do grupo, que abre e fecha. Fechado, diz quantos avisos estão guardados nele. */
export function GroupHead({ group, fold }: { group: MenuGroup<Area>; fold: MenuControl["fold"] }) {
  return <button type="button" className={k("gl", "glb", group.open && "on")} aria-expanded={group.open} data-chama={group.open ? undefined : group.list.map((area) => area.id).join(" ")} onClick={() => fold(group.g, !group.open)}>
    {group.g}{!group.open && (group.n ? <span className={k("badge")}>{Math.min(group.n, 99)}</span> : group.sig ? <i className={k("sig")} /> : <small>{group.list.length}</small>)}<AppIcon name="down" size={16} /></button>;
}
/** Menu lateral do computador: favoritas primeiro e o resto em grupos que recolhem. */
export function Rail({ areas, at, go, warm, control, foot, children }: { areas: Area[]; at: string; go: (id: string) => void; warm?: (id: string) => void; control: MenuControl; /** Conta e saída, sempre à vista no pé do menu. */ foot?: ReactNode; children?: ReactNode }) {
  const { fav, groups } = arrangeMenu(areas, control.prefs, at);
  const item = (area: Area, favorite: boolean) => <RailItem key={area.id} area={area} at={at} go={go} warm={warm} star={control.star} favorite={favorite} />;
  return <nav className={k("rail")} aria-label="Áreas" data-editor-key="menu-lateral">
    <div className={k("br")}><VinkuloMark size={30} />Vínkulo</div>
    <section aria-label="Favoritas" style={{ display: "contents" }}>
      <div className={k("gl gla")}>Favoritas<button type="button" onClick={control.organize} data-chama="organizar">Organizar</button></div>
      {fav.map((area) => item(area, true))}
      {!fav.length && <p className={k("mute sm")} style={{ padding: "4px 12px 8px" }}>Segure uma aba para ela ficar aqui.</p>}
    </section>
    {groups.map((group) => <section key={group.g} aria-label={group.g} style={{ display: "contents" }}>
      {!group.fixed && <GroupHead group={group} fold={control.fold} />}
      {group.shown.map((area) => item(area, false))}
    </section>)}
    {children}
    {foot && <div className={k("railf")}>{foot}</div>}
  </nav>;
}

/** Topo: o nome da comunidade dá lugar ao título da tela quando a página rola. */
export function Top({ logo, name, onWho, children }: { logo: ReactNode; name: string; onWho: () => void; children: ReactNode }) {
  const page = usePageInfo(), wide = useWide();
  const [scrolled, setScrolled] = useState(false);
  // Com a aparência em "Automático", a tela acompanha o aparelho na hora.
  useEffect(() => subscribeThemePreference(() => undefined), []);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 46);
    read();
    window.addEventListener("scroll", read, { passive: true });
    const stop = onNavigate(read);
    return () => { window.removeEventListener("scroll", read); stop(); };
  }, []);
  return <header className={k("top", scrolled && "on")} hidden={page.bare && !wide} data-editor-key="cabecalho">
    <button type="button" className={k("who")} onClick={onWho} aria-label={`${name}: conta, comunidade e aparência`}>
      {logo}<span className={k("b cname cut")}>{name}</span><span className={k("title cut")} aria-hidden="true">{page.title}</span>
    </button>
    {children}
  </header>;
}

/** Barra do polegar: atalhos na raiz; dentro de uma tela, voltar e a ação dela. */
export function Dock({ shortcuts, at, go, onCreate, onMenu, onHold, menuSignal, menuCount, hidden = [] }: {
  shortcuts: Area[]; at: string; go: (id: string) => void; onCreate: (() => void) | null; onMenu: () => void; onHold: (slot: number) => void; menuSignal?: boolean; menuCount?: number; /** Áreas que só se alcançam pelo Menu. */ hidden?: string[];
}) {
  const page = usePageInfo();
  const shortcut = (area: Area, slot: number) => <button key={`${slot}:${area.id}`} type="button" data-chama={area.id} className={k("t", at === area.id && "on")} aria-current={at === area.id ? "page" : undefined}
    onClick={() => go(area.id)} onContextMenu={(event) => { event.preventDefault(); onHold(slot); }}>
    <AppIcon name={area.i} size={24} />{area.t}{area.n ? <span className={k("badge")}>{Math.min(area.n, 99)}</span> : null}</button>;
  // Encostar na borda esquerda e puxar volta para a tela anterior.
  useEffect(() => {
    const back = page.back;
    if (!back) return;
    const down = (event: PointerEvent) => {
      if (event.clientX >= 22 || event.pointerType !== "touch" || sheetsOpen()) return;
      const from = event.clientX;
      window.addEventListener("pointerup", (up) => { if (up.clientX - from > 70) back(); }, { once: true });
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !sheetsOpen() && !document.querySelector("dialog[open]") && !/^(input|textarea|select)$/i.test((event.target as HTMLElement)?.tagName || "")) back();
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("pointerdown", down); window.removeEventListener("keydown", key); };
  }, [page.back]);
  if (page.back) return <nav className={k("dock ctx")} hidden={page.nodock} aria-label="Navegação principal">
    <button type="button" className={k("back")} onClick={page.back} aria-label="Voltar"><AppIcon name="back" size={24} /></button>
    <span className={k("slot")} ref={setDockSlot} />
    {!page.action && <button type="button" className={k("btn s")} onClick={onMenu}><span className={k("lbl")}><AppIcon name="grid" size={20} />Menu</span></button>}
  </nav>;
  // Na raiz da área a barra mostra os atalhos: a ação da tela flutua logo acima dela.
  return <>{page.action && !page.nodock && <div className={k("fab")} ref={setDockSlot} />}<nav className={k("dock")} hidden={page.nodock} aria-label="Navegação principal" data-editor-key="barra-movel">
    {shortcuts.slice(0, 2).map((area, slot) => shortcut(area, slot))}
    <button type="button" className={k("plus")} onClick={onCreate || onMenu} aria-label="Criar"><AppIcon name="plus" size={26} /></button>
    {shortcuts.slice(2, 3).map((area) => shortcut(area, 2))}
    <button type="button" className={k("t")} data-chama={hidden.join(" ")} onClick={onMenu} aria-label={menuCount ? `Menu, ${menuCount} avisos` : "Menu"}><AppIcon name="grid" size={24} />{menuSignal && <i className={k("sig")} />}Menu</button>
  </nav></>;
}

/** Miolo da página: recebe a transição entre telas. */
export function View({ wall = false, children }: { /** Papel de parede da comunidade atrás da Central. */ wall?: boolean; children: ReactNode }) {
  const page = usePageInfo();
  return <main className={k("view", page.bare && "bare", wall && "parede")} data-editor-key="conteudo-principal">{children}</main>;
}
