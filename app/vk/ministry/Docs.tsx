"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { saveFrom, savedText } from "../../lib/device-files";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { agoLong } from "../time";
import { Block, Btn, Empty, Hold, Ic, Icn, Wait } from "../ui";

type Doc = { id: string; nome: string; tipo: string; tamanho: number; autorNome: string; criado: string; meu: boolean; canDelete: boolean };
type State = { canAdd: boolean; documentos: Doc[] };
const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,.mp3,.m4a", MAX = 20 * 1024 * 1024;
export const weight = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const kind = (doc: Doc): [string, AppIconName] => doc.tipo.startsWith("image/") ? ["Imagem", "img"] : doc.tipo.startsWith("audio/") ? ["Áudio", "music"] : [({ pdf: "PDF", doc: "Word", docx: "Word", xls: "Excel", xlsx: "Excel", csv: "Planilha", ppt: "PowerPoint", pptx: "PowerPoint" } as Record<string, string>)[doc.nome.split(".").pop()!.toLowerCase()] || "Texto", "doc"];

/** Arquivos que a equipe compartilha: anexar, ver, baixar e excluir. */
export default function TeamDocs({ ministryId, now }: { ministryId: number; now: number }) {
  const path = `/api/pilot/ministerios/${ministryId}/documentos`;
  const [state, setState] = useState<State | null>(null), [failure, setFailure] = useState(""), [open, setOpen] = useState<Doc | null>(null), [sending, setSending] = useState(""), [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null), live = useRef(true);
  const load = useCallback(async () => { try { const next = await ask<State>(path, { fallback: "Os documentos não abriram agora." }); if (live.current) { setState(next); setFailure(""); } } catch (error) { if (live.current) setFailure((error as Error).message); } }, [path]);
  useEffect(() => { live.current = true; const timer = window.setTimeout(() => void load(), 0); return () => { live.current = false; window.clearTimeout(timer); }; }, [load]);
  async function send(files: File[]) {
    let sent = 0;
    try {
      for (const [index, file] of files.entries()) {
        setSending(files.length > 1 ? `Enviando ${index + 1} de ${files.length}` : "Enviando");
        if (!file.size || file.size > MAX) throw new Error(`“${file.name}” passa de 20 MB. Envie um arquivo menor.`);
        const response = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "X-Vinkulo-Name": encodeURIComponent(file.name) }, body: file });
        const data = await response.json().catch(() => null) as { error?: string } | null;
        if (!response.ok) throw new Error(data?.error || "Não foi possível enviar o documento.");
        sent++;
      }
      say({ i: "check", snd: "env", t: sent > 1 ? `${sent} documentos enviados` : "Documento enviado", s: "Quem é da equipe já pode ver" });
    } catch (error) { sayError(error); } finally { if (live.current) { setSending(""); if (sent) await load(); } }
  }
  const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), list = (state?.documentos || []).filter((doc) => plain(doc.nome).includes(plain(query.trim())));
  return <Block t="Arquivos da equipe" link={state?.canAdd && state.documentos.length > 0 ? <button type="button" className={k("link")} disabled={Boolean(sending)} onClick={() => input.current?.click()}><Ic n="plus" s={18} />{sending || "Anexar"}</button> : undefined}>
    <input ref={input} type="file" hidden multiple accept={ACCEPT} aria-label="Escolher documentos" onChange={(event) => { const files = [...event.target.files || []].slice(0, 5); event.target.value = ""; if (files.length) void send(files); }} />
    {failure ? <Empty i="alert" t="Não deu para carregar" s={failure}><Btn c="s" run={load}>Tentar de novo</Btn></Empty> : !state ? <Wait label="Carregando documentos" rows={2} />
      : !state.documentos.length ? <Empty i="doc" t="Nenhum arquivo ainda" s={state.canAdd ? "Anexe cifras, roteiros, planilhas ou fotos de até 20 MB." : "O que a equipe anexar aparece aqui."}>{state.canAdd && <Btn i="plus" disabled={Boolean(sending)} onClick={() => input.current?.click()}>{sending || "Anexar arquivo"}</Btn>}</Empty>
        : <>{state.documentos.length > 8 && <label className={k("search")} style={{ marginBottom: 10 }}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome do arquivo" aria-label="Buscar documento" /></label>}
          <div className={k("list")}>{list.map((doc) => { const [name, icon] = kind(doc); return <button key={doc.id} type="button" className={k("item")} aria-haspopup="dialog" onClick={() => setOpen(doc)}><Icn n={icon} /><span className={k("g")}><b className={k("b cut")} style={{ display: "block" }}>{doc.nome}</b><span className={k("mute sm")}>{name} · {weight(doc.tamanho)} · {agoLong(doc.criado, now)}</span></span><Ic n="next" s={18} c="mute" /></button>; })}</div>
          {!list.length && <p className={k("mute")}>Nenhum arquivo com esse nome.</p>}</>}
    <span className={k("vh")} role="status">{sending}</span>
    {open && <DocSheet doc={open} path={`${path}/${open.id}`} now={now} onClose={() => setOpen(null)} onGone={() => { setOpen(null); void load(); }} />}
  </Block>;
}

function DocSheet({ doc, path, now, onClose, onGone }: { doc: Doc; path: string; now: number; onClose: () => void; onGone: () => void }) {
  const [removing, setRemoving] = useState(false), image = doc.tipo.startsWith("image/");
  // Dentro do aplicativo não há outra aba para abrir o PDF; lá ele é baixado.
  const readable = doc.tipo === "application/pdf" && !window.VinkuloAndroid;
  const save = async () => { try { say({ i: "dl", ...savedText(await saveFrom(path, doc.nome)) }); } catch (error) { if ((error as Error).name === "AbortError") return false; throw error; } };
  if (removing) return <Sheet t="Excluir este arquivo?" stepKey="excluir" onBack={() => setRemoving(false)} onClose={onClose} foot={<><Btn c="s" onClick={() => setRemoving(false)}>Manter</Btn><Hold i="trash" onDone={() => { ask(path, { method: "DELETE", fallback: "Não foi possível excluir." }).then(() => { onGone(); say({ i: "trash", t: "Arquivo excluído" }); }).catch(sayError); }}>Segure para excluir</Hold></>}><p>“{doc.nome}” some para toda a equipe. Quem já baixou continua com a cópia.</p></Sheet>;
  return <Sheet t="Arquivo" stepKey="ver" onClose={onClose} foot={<>{readable && <a className={k("btn s")} href={`${path}?ver=1`} target="_blank" rel="noopener noreferrer"><span className={k("lbl")}><Ic n="eye" s={20} />Abrir</span></a>}<Btn i="dl" run={save}>Baixar</Btn></>}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {image ? <img src={`${path}?ver=1`} alt={doc.nome} style={{ display: "block", maxWidth: "100%", maxHeight: "52vh", margin: "0 auto 16px", borderRadius: 16 }} /> : null}
    <div className={k("row")}><Icn n={kind(doc)[1]} c="v" /><span className={k("g")}><b className={k("b")} style={{ overflowWrap: "anywhere" }}>{doc.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{kind(doc)[0]} · {weight(doc.tamanho)}</span><span className={k("mute sm")} style={{ display: "block" }}>{doc.meu ? "Você enviou" : `${doc.autorNome} enviou`} {agoLong(doc.criado, now)}</span></span></div>
    {doc.canDelete && <button type="button" className={k("link")} style={{ color: "var(--bad)", marginTop: 14 }} onClick={() => setRemoving(true)}><Ic n="trash" s={18} />Excluir arquivo</button>}
  </Sheet>;
}
