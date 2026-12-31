"use client";
import { useEffect, useState } from "react";
import { sizeText, type DriveSpace } from "../../lib/drive-space";
import type { CleanupItem } from "../../lib/drive-cleanup";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { moment } from "../time";
import { Btn, Empty, Ic, Note, Wait } from "../ui";

const MAX = 50;
type List = { espaco: DriveSpace; arquivos: CleanupItem[]; protegidos: { COMUNIDADE: number; VISITANTES: number; COMPARTILHADO: number }; next: string | null };
const day = (value: string) => moment(value).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" });

/** Espaço da conta Google, com aviso antes de encher. */
export function SpaceBar({ space }: { space: DriveSpace }) {
  if (space.status === "DESCONHECIDO") return <p className={k("mute sm")}>O Google não informou o espaço agora.</p>;
  if (space.limite === null) return <p className={k("mute sm")}>{sizeText(space.usado)} em uso, sem limite nesta conta.</p>;
  const tight = space.status !== "OK";
  return <div role="group" aria-label="Espaço do Google Drive"><div className={k("row between")} style={{ marginBottom: 6 }}><b className={k("sm")}>{sizeText(space.usado)} de {sizeText(space.limite)}</b><span className={k("mute sm")}>{space.status === "CHEIO" ? "Cheio" : `${sizeText(space.livre || 0)} livres`}</span></div>
    <div className={k("bar")}><i style={{ width: `${Math.max(2, Math.round(space.parte * 100))}%`, ...(tight ? { background: space.status === "CHEIO" ? "var(--bad)" : "var(--warn)" } : {}) }} /></div>
    {tight && <div style={{ marginTop: 10 }}><Note c={space.status === "CHEIO" ? "bad" : "warn"} i="cloud">{space.status === "CHEIO" ? "Seu Drive está cheio. Novas cópias não são salvas até você liberar espaço." : "Seu Drive está quase cheio. Libere espaço antes que as cópias parem."}</Note></div>}</div>;
}
export function useSpace(on: boolean, turn: number) {
  const [space, setSpace] = useState<DriveSpace | null>(null);
  useEffect(() => {
    if (!on) return;
    const controller = new AbortController();
    ask<{ espaco: DriveSpace }>("/api/storage/limpeza?parte=espaco", { signal: controller.signal }).then((result) => setSpace(result.espaco)).catch(() => undefined);
    return () => controller.abort();
  }, [on, turn]);
  return space;
}

/** Escolher, conferir e só então mover para a lixeira do Google. */
export default function CleanupSheet({ onBack, onClose, onDone }: { onBack: () => void; onClose: () => void; onDone: () => void }) {
  const [list, setList] = useState<List | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [picked, setPicked] = useState<Set<string>>(new Set()), [sure, setSure] = useState(false);
  const read = (cursor: string, signal?: AbortSignal) => ask<List>(`/api/storage/limpeza${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { signal, fallback: "O Drive não respondeu." });
  useEffect(() => {
    const controller = new AbortController();
    read("", controller.signal).then((result) => { setList(result); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const files = list?.arquivos || [], chosen = files.filter((file) => picked.has(file.id)), total = chosen.reduce((sum, file) => sum + file.tamanho, 0), kept = list ? list.protegidos.COMUNIDADE + list.protegidos.VISITANTES + list.protegidos.COMPARTILHADO : 0;
  const toggle = (id: string) => setPicked((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else if (next.size < MAX) next.add(id); return next; });
  const first = files.slice(0, MAX), all = first.length > 0 && first.every((file) => picked.has(file.id)), count = `${chosen.length} ${chosen.length === 1 ? "arquivo" : "arquivos"}`;
  if (sure) return <Sheet t={`Mover ${count}?`} step={1} stepKey="certeza" onClose={onClose} onBack={() => setSure(false)} foot={<><Btn c="s" onClick={() => setSure(false)}>Voltar</Btn><Btn c="bad" i="trash" run={async () => {
    const result = await ask<{ movidos: string[]; mantidos: { id: string; motivo: string }[] }>("/api/storage/limpeza", { body: { ids: chosen.map((file) => file.id), confirmar: true }, fallback: "Nada foi movido. Tente de novo." });
    return () => { setPicked(new Set()); setSure(false); setList(null); setTurn(turn + 1); onDone(); say({ i: result.movidos.length ? "check" : "info", t: `${result.movidos.length} ${result.movidos.length === 1 ? "arquivo foi" : "arquivos foram"} para a lixeira`, s: result.mantidos.length ? `${result.mantidos.length} ${result.mantidos.length === 1 ? "ficou" : "ficaram"} no Drive. ${result.mantidos[0].motivo}` : "Esvazie a lixeira do Google para o espaço voltar" }); };
  }}>Mover para a lixeira</Btn></>}>
    <p className={k("mute")} style={{ marginBottom: 12 }}>São {sizeText(total)}. Eles saem dos seus arquivos no Vínkulo e ficam na lixeira do Google por até 30 dias, de onde você pode recuperar.</p>
    <div className={k("list")}>{chosen.slice(0, 6).map((file) => <div key={file.id} className={k("item")}><span className={k("g")}><b className={k("b cut")} style={{ display: "block" }}>{file.nome}</b><span className={k("mute sm")}>{sizeText(file.tamanho)}</span></span></div>)}</div>
    {chosen.length > 6 && <p className={k("mute sm")} style={{ marginTop: 8 }}>e mais {chosen.length - 6}.</p>}</Sheet>;
  return <Sheet t="Liberar espaço no Drive" onClose={onClose} onBack={onBack} foot={files.length ? <Btn i="trash" disabled={!chosen.length} onClick={() => setSure(true)}>{chosen.length ? `Mover ${count} · ${sizeText(total)}` : "Escolha os arquivos"}</Btn> : undefined}>
    {error ? <Empty i="alert" t="Seu Drive não respondeu" s={error}><Btn c="s" onClick={() => { setError(""); setTurn(turn + 1); }}>Tentar de novo</Btn></Empty> : !list ? <Wait label="Conferindo o Drive" rows={4} /> : <>
      <SpaceBar space={list.espaco} />
      {files.length ? <><div className={k("row between")} style={{ marginTop: 16 }}><p className={k("mute sm")}>Cópias pessoais que o Vínkulo criou nesta conta.</p><button type="button" className={k("link")} style={{ whiteSpace: "nowrap" }} onClick={() => setPicked(all ? new Set() : new Set(first.map((file) => file.id)))}>{all ? "Desmarcar" : files.length > MAX ? `Marcar ${MAX}` : "Marcar todos"}</button></div>
        <div className={k("list")} style={{ marginTop: 6 }}>{files.map((file) => { const on = picked.has(file.id); return <button key={file.id} type="button" className={k("item")} role="checkbox" aria-checked={on} onClick={() => toggle(file.id)}>
          <span className={k("ckb", on && "on")} aria-hidden="true">{on && <Ic n="check" s={15} />}</span><span className={k("g")}><b className={k("b cut")} style={{ display: "block" }}>{file.nome}</b><span className={k("mute sm")}>{sizeText(file.tamanho)} · {day(file.data)}{file.tipo === "VERSAO" ? " · versão antiga da sua lista" : ""}</span></span></button>; })}</div></>
        : <Empty i="check" t="Nada para limpar aqui" s="Não há cópias pessoais do Vínkulo que possam sair com segurança." />}
      {list.next && <div style={{ marginTop: 12 }}><Btn c="s w" run={async () => { const more = await read(list.next!); setList({ ...more, arquivos: [...files, ...more.arquivos.filter((file) => !files.some((item) => item.id === file.id))], protegidos: { COMUNIDADE: list.protegidos.COMUNIDADE + more.protegidos.COMUNIDADE, VISITANTES: list.protegidos.VISITANTES + more.protegidos.VISITANTES, COMPARTILHADO: list.protegidos.COMPARTILHADO + more.protegidos.COMPARTILHADO } }); }}>Procurar mais</Btn></div>}
      {kept > 0 && <div style={{ marginTop: 14 }}><Note i="shield">{`${kept} ${kept === 1 ? "arquivo ficou protegido" : "arquivos ficaram protegidos"}: ${[list.protegidos.COMUNIDADE && "em uso pela comunidade", list.protegidos.VISITANTES && "listas de Visitantes", list.protegidos.COMPARTILHADO && "compartilhados com alguém"].filter(Boolean).join(", ")}.`}</Note></div>}
      <p className={k("mute sm")} style={{ marginTop: 14 }}>Gmail e Google Fotos usam o mesmo espaço. <a className={k("link")} href="https://drive.google.com/drive/trash" target="_blank" rel="noopener noreferrer">Abrir a lixeira do Google</a></p></>}</Sheet>;
}
