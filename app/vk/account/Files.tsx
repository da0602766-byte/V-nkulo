"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { needsFreshTap, prepareDeviceFile, savedText, savePreparedFile, syncFileToDrive } from "../../lib/device-files";
import { MAX_COPY_BYTES } from "../../lib/file-copy";
import { listLocalMedia, storeLocalMedia, type LocalMedia } from "../../lib/local-media";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Empty, Icn, Item, Seg, Wait } from "../ui";
import { connectDrive, type StorageData } from "./Drive";
import CleanupSheet, { SpaceBar, useSpace } from "./Space";

type Copy = { hash: string; id: string; name: string; size: number; type: string };
type Target = { name: string; note: string; source?: string; file?: File; local?: boolean; drive?: string };
export const FILES_CHANGED = "vinkulo:files-changed";
export const fileSize = (size: number) => size < 1048576 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1048576).toFixed(1).replace(".", ",")} MB`;
const changed = () => window.dispatchEvent(new Event(FILES_CHANGED));

/** Cópias guardadas neste aparelho; o mural e os ministérios também salvam aqui. */
export function useLocalFiles(userId: number, profile: string) {
  const [files, setFiles] = useState<LocalMedia[] | null>(null);
  useEffect(() => {
    if (!userId) return;
    let on = true;
    const read = () => { listLocalMedia(userId, profile).then((list) => { if (on) setFiles(list); }).catch(() => { if (on) setFiles([]); }); };
    read();
    window.addEventListener(FILES_CHANGED, read);
    return () => { on = false; window.removeEventListener(FILES_CHANGED, read); };
  }, [userId, profile]);
  return files;
}

/** O que fazer com um arquivo: baixar, mandar para o Drive ou guardar aqui. */
function Actions({ target, data, onBack, onClose }: { target: Target; data: StorageData; onBack: () => void; onClose: () => void }) {
  const [ready, setReady] = useState<File | null>(null), connected = Boolean(data.google?.connected);
  const prepare = async () => {
    const file = target.file || await prepareDeviceFile(target.source!, target.name);
    if (!file.size || file.size > MAX_COPY_BYTES) throw new Error("Escolha um arquivo de até 20 MB.");
    return file;
  };
  // O celular só abre a janela de salvar em um toque novo: por isso são dois passos.
  const save = async (file: File) => {
    try { say({ i: "dl", ...savedText(await savePreparedFile(file, target.source, target.local)) }); setReady(null); }
    catch (error) { if ((error as Error).name === "AbortError") return false; throw error; }
  };
  return <Sheet t={target.name} onClose={onClose} onBack={onBack}>
    <p className={k("mute")} style={{ marginBottom: 14 }}>{target.note}</p>
    <div className={k("stack")} style={{ gap: 10 }}>
      {ready ? <Btn c="w" i="dl" run={() => save(ready)}>Salvar arquivo</Btn> : <Btn c="w" i="dl" run={async () => { const file = await prepare(); if (!needsFreshTap()) return save(file); return () => { setReady(file); say({ i: "check", t: "Arquivo pronto", s: "Toque em Salvar arquivo e escolha onde guardar" }); }; }}>Baixar no aparelho</Btn>}
      {!target.drive && (connected ? <Btn c="s w" i="share" run={async () => { const result = await syncFileToDrive(await prepare()); say({ i: "check", t: result.alreadySaved ? "Já estava no seu Drive" : "Cópia salva no seu Drive", s: result.alreadySaved ? "Nenhuma cópia repetida foi criada" : target.name }); }}>Salvar no Google Drive</Btn>
        : <Btn c="s w" i="link" disabled={!data.googleAvailable} run={async () => { await connectDrive(); return false; }}>Conectar o Google Drive</Btn>)}
      {!target.local && !target.drive && <Btn c="s w" i="phone" run={async () => { await storeLocalMedia(await prepare(), data.userId, true); return () => { changed(); onBack(); say({ i: "check", t: "Cópia guardada neste aparelho", s: "Use Baixar para guardar também fora do aplicativo" }); }; }}>Guardar neste aparelho</Btn>}
      {target.drive && <a className={k("btn s w")} href={`https://drive.google.com/file/d/${encodeURIComponent(target.drive)}/view`} target="_blank" rel="noopener noreferrer"><span className={k("lbl")}>Abrir no Google Drive</span></a>}
    </div></Sheet>;
}

/** Fotos e arquivos pessoais, no aparelho e no Drive. */
export default function FilesSheet({ data, local, cleaning = false, onClose }: { data: StorageData; local: LocalMedia[] | null; /** Veio do aviso de Drive cheio. */ cleaning?: boolean; onClose: () => void }) {
  const connected = Boolean(data.google?.connected), [tab, setTab] = useState(cleaning ? 1 : 0), [clean, setClean] = useState(cleaning && connected), [target, setTarget] = useState<Target | null>(null);
  const [drive, setDrive] = useState<Copy[] | null>(null), [next, setNext] = useState<string | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [progress, setProgress] = useState(""), input = useRef<HTMLInputElement>(null);
  const space = useSpace(tab === 1 && connected, turn);
  const page = (cursor?: string, signal?: AbortSignal) => ask<{ files: Copy[]; next?: string }>(`/api/storage/copies${cursor ? `?before=${encodeURIComponent(cursor)}` : ""}`, { signal, fallback: "Não foi possível listar o Drive." });
  useEffect(() => {
    if (tab !== 1 || !connected) return;
    const controller = new AbortController(), read = () => page(undefined, controller.signal).then((result) => { setDrive(result.files); setNext(result.next || null); setError(""); }).catch((cause) => { if (!controller.signal.aborted) setError((cause as Error).message); });
    void read();
    window.addEventListener(FILES_CHANGED, read);
    return () => { controller.abort(); window.removeEventListener(FILES_CHANGED, read); };
  }, [tab, connected, turn]);
  const syncAll = async () => {
    let done = 0; const list = local || [];
    try { for (const item of list) { setProgress(`Enviando ${done + 1} de ${list.length}`); await syncFileToDrive(new File([item.blob], item.name, { type: item.type }), false); done += 1; } say({ i: "check", t: `${done} ${done === 1 ? "arquivo conferido" : "arquivos conferidos"} no Drive`, s: "As cópias deste aparelho foram mantidas" }); }
    catch (cause) { throw new Error(`${done} de ${list.length} enviados. ${(cause as Error).message} Tentar de novo não repete os que já foram.`); }
    finally { setProgress(""); changed(); }
  };
  if (clean) return <CleanupSheet onBack={() => setClean(false)} onClose={onClose} onDone={() => { setDrive(null); setTurn((value) => value + 1); }} />;
  if (target) return <Actions target={target} data={data} onBack={() => setTarget(null)} onClose={onClose} />;
  const row = (key: string, item: Target, lead?: ReactNode) => <Item key={key} lead={lead || <Icn n={item.drive ? "link" : "note"} />} t={<span className={k("cut")}>{item.name}</span>} s={item.note} onClick={() => setTarget(item)} />;
  return <Sheet t="Fotos e arquivos" onClose={onClose} busy={Boolean(progress)} foot={<Btn i="plus" onClick={() => input.current?.click()}>Adicionar arquivo</Btn>}>
    <input ref={input} type="file" hidden aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (!file) return; if (file.size > MAX_COPY_BYTES) { sayError("Escolha um arquivo de até 20 MB."); return; } setTarget({ name: file.name, note: `${fileSize(file.size)}. Escolha para onde ele vai.`, file }); }} />
    <Seg label="Onde estão os arquivos" items={["Neste aparelho", "No Drive"]} at={tab} go={setTab} />
    {tab === 1 && connected && <div style={{ marginTop: 14 }}>{space && <SpaceBar space={space} />}<div className={k("list")} style={{ marginTop: 6 }}><Item i="trash" t="Liberar espaço" s="Escolha cópias antigas para mover à lixeira" onClick={() => setClean(true)} /></div></div>}
    <div className={k("list")} style={{ marginTop: 10 }}>{tab === 0 ? <>
      {data.profilePhoto && !data.profilePhoto.startsWith("/local-media/") && row("perfil", { name: "Sua foto de perfil", note: "A imagem que aparece para a comunidade", source: data.profilePhoto })}
      {local === null ? <Wait label="Procurando arquivos" rows={3} /> : local.map((item) => row(item.id, { name: item.name, note: `${fileSize(item.size)} · Guardado neste aparelho`, source: `/local-media/${item.id}`, local: true }))}
      {local?.length === 0 && <Empty i="note" t="Nada guardado aqui" s="As fotos do mural e os PDFs que você salvar aparecem nesta lista." />}</>
      : !connected ? <Empty i="link" t="Drive não conectado" s="Com ele, suas cópias abrem em outros aparelhos. Baixar no celular continua funcionando sem conectar."><Btn c="s" disabled={!data.googleAvailable} run={async () => { await connectDrive(); return false; }}>Conectar</Btn></Empty>
        : error ? <Empty i="alert" t="Seu Drive não respondeu" s={error}><Btn c="s" onClick={() => setTurn(turn + 1)}>Tentar de novo</Btn></Empty>
          : drive === null ? <Wait label="Buscando no Drive" rows={3} /> : drive.length ? drive.map((item) => row(item.hash, { name: item.name, note: `${fileSize(item.size)} · Cópia no Drive`, source: `/api/storage/copies?file=${item.hash}`, drive: item.id })) : <Empty i="link" t="Nenhuma cópia ainda" s="O que você mandar para o Drive aparece aqui." />}</div>
    {tab === 1 && next && drive && <div style={{ marginTop: 12 }}><Btn c="s w" run={async () => { const result = await page(next); setDrive((list) => [...(list || []), ...result.files.filter((file) => !(list || []).some((item) => item.hash === file.hash))]); setNext(result.next || null); }}>Carregar mais</Btn></div>}
    {tab === 0 && connected && Boolean(local?.length) && <div style={{ marginTop: 12 }}><Btn c="s w" i="share" run={syncAll}>{`Enviar ${local!.length === 1 ? "o arquivo" : `os ${local!.length} arquivos`} ao Drive`}</Btn></div>}
    <p className={k("mute sm")} role="status" style={{ marginTop: 12 }}>{progress || (tab ? "Arquivos iguais não são repetidos. O que você muda no Drive não altera a comunidade." : "Limpar os dados do navegador apaga estas cópias. Baixe ou envie ao Drive o que quiser manter.")}</p>
  </Sheet>;
}
