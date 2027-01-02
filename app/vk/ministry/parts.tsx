"use client";
import type { ReactNode } from "react";
import { face, Av, HqL } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import { moment } from "../time";
import { Ic, Icn, Tag } from "../ui";
import { groupScheduleResources } from "../../lib/schedule-resources";
import { fileOf } from "../../lib/ministry-file-link";
import { linkLabel, openFile } from "./song-files";
import { ANSWER, month, type Assignment, type Check, type Link, type Schedule } from "./model";
import SongLine from "./SongLine";
import type { Store } from "./store";

export const DateBox = ({ at }: { at: string }) => { const date = moment(at); return <span className={k("date")}><span>{month(date)}</span><b>{String(date.getDate()).padStart(2, "0")}</b></span>; };

/** Tarefas da escala. Marca na hora e volta atrás se o servidor recusar. */
export function Checks({ store, schedule, items }: { store: Store; schedule: Schedule; items: Check[] }) {
  const toggle = async (item: Check) => {
    const next = item.status === "FEITO" ? "PENDENTE" : "FEITO";
    buzz(10); store.patchCheck(item.id, next);
    try {
      await store.act("/api/pilot/ministerios/recursos", { acao: "ATUALIZAR_CHECKLIST", itemId: item.id, status: next, observacao: item.observacao || "" }, "PATCH", "Não foi possível marcar a tarefa.");
      if (next === "FEITO" && items.every((other) => other.id === item.id || other.status === "FEITO")) say({ t: "Checklist completo", s: `Tudo pronto para ${moment(schedule.inicia_em).toLocaleDateString("pt-BR", { weekday: "long" })}` });
    } catch (error) { store.patchCheck(item.id, item.status); sayError(error); }
  };
  return <div className={k("list")}>{items.map((item) => { const owner = schedule.designacoes.find((person) => person.id === item.designacao_id), done = item.status === "FEITO"; return <button key={item.id} type="button" className={k("chk li", done && "on")} aria-pressed={done} disabled={!schedule.can_manage && !item.is_mine} onClick={() => void toggle(item)}>
    <span className={k("bx")}><Ic n="check" s={16} /></span><span className={k("g")}>{item.tarefa}{owner && <span className={k("mute sm")} style={{ display: "block" }}>{owner.is_mine ? "Com você" : `Com ${owner.nome}`}</span>}</span></button>; })}</div>;
}

/** Músicas ou materiais, cada um com os seus links. */
export function Songs({ items, links, onOpen, ministryId = 0 }: { items: string[]; links: Link[]; onOpen: (title: string, links: Link[]) => void; /** Só no Louvor: tocar na música ouve. */ ministryId?: number }) {
  const { groups, unmatched } = groupScheduleResources(items, links);
  const rows = [...groups, ...unmatched.map((link) => ({ title: link.titulo, links: [link] }))];
  return <div className={k("list")}>{rows.map((row, index) => { const list = row.links as Link[]; if (ministryId) return <SongLine key={`${row.title}:${index}`} id={`escala:${index}:${row.title}`} ministryId={ministryId} title={row.title} links={list} sub={list.length ? [...new Set(list.map((link) => linkLabel(link)))].join(" · ") : "Toque para ouvir"} end={list.length > 0 && <button type="button" className={k("ib")} aria-label={`Abrir links de ${row.title}`} onClick={() => onOpen(row.title, list)}><Ic n="share" s={20} /></button>} />;
    return <div key={`${row.title}:${index}`} className={k("item")}><Icn n="music" c="v" /><span className={k("g")}><b className={k("b")}>{row.title}</b><span className={k("mute sm")}>{list.length ? [...new Set(list.map((link) => linkLabel(link)))].join(" · ") : "Sem links"}</span></span>
    {list.length > 0 && <button type="button" className={k("ib")} aria-label={`Abrir links de ${row.title}`} onClick={() => onOpen(row.title, list)}><Ic n="share" s={20} /></button>}</div>; })}</div>;
}
export const Person = ({ item, end, x }: { item: Pick<Assignment, "nome" | "usuario_id" | "foto_perfil" | "titulo_oficial">; end?: ReactNode; x?: ReactNode }) => {
  const person = face({ nome: item.nome, foto: item.foto_perfil, id: item.usuario_id, titulo: item.titulo_oficial });
  return <div className={k("item")}><Av p={person} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><HqL p={person} x={x} /></span>{end}</div>;
};
export const Answer = ({ item }: { item: Assignment }) => { const [tone, name] = ANSWER[item.status] || ANSWER.PENDENTE; return <Tag c={tone}>{name}</Tag>; };
export const LinkItems = ({ links }: { links: Link[] }) => <div className={k("list")}>{links.map((link) => <a key={link.id} className={k("item")} href={link.url} target="_blank" rel="noopener noreferrer" onClick={(event) => openFile(event, link.url)}><Icn n={fileOf(link.url) ? "doc" : "share"} /><span className={k("g")}><b className={k("b")}>{linkLabel(link)}</b><span className={k("mute sm cut")}>{link.titulo}</span></span><Ic n="next" s={18} c="mute" /></a>)}</div>;
