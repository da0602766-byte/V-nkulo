"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { authorizeGoogle } from "../../lib/google-authorization-client";
import { navigateDocument } from "../../lib/document-navigation";
import { MAX_VISITOR_ARCHIVE_BYTES, validateVisitorArchive, type VisitorArchive } from "../../lib/visitor-drive-format";
import { ask, isAbort } from "../api";
import { k } from "../k";
import Sub from "./Sub";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Empty, Head, Item, Note, Tag, Tog, Wait } from "../ui";
import { people } from "./model";

type Data = { state: "LEGACY" | "LOCKED" | "REVIEW" | "ACTIVE"; revision: number; canManage: boolean; role: "READ" | "EDIT" | null; googleAvailable: boolean; googleConnected: boolean; googleEmail?: string; folderUrl?: string };
type Answer = { ok?: boolean; url?: string; counts?: Record<string, number>; revision?: number; message?: string };
const API = "/api/pilot/visitantes/armazenamento";
const NAMES: Record<string, string> = { visitantes: "Fichas", acompanhamentos: "Acompanhamentos", visitor_contacts: "Contatos", visitor_visits: "Visitas", visitante_categorias: "Categorias", visitante_campos: "Campos próprios" };
const STATES: Record<Data["state"], [string, string, string]> = {
  LEGACY: ["No Vínkulo", "ok", "As fichas ficam no Vínkulo. Se preferir, elas podem morar no Google Drive da comunidade."], LOCKED: ["Preparando", "warn", "A cópia para o Drive começou. Enquanto isso, a lista fica só para consulta."],
  REVIEW: ["Falta confirmar", "warn", "A cópia já está no Drive. Confira os números antes de concluir a mudança."], ACTIVE: ["No Google Drive", "ok", "Fichas, categorias e históricos são lidos do Drive. O Vínkulo guarda só o endereço do arquivo e quem tem acesso."],
};

/** Onde as fichas da comunidade ficam: no Vínkulo ou no Drive, com backup. */
export default function Storage({ onBack, onShare, onState }: { onBack: () => void; onShare: () => void; onState: (state: string) => void }) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [counts, setCounts] = useState<Record<string, number> | null>(null), [verified, setVerified] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"" | "migrar" | "restaurar" | "cancelar">(""), [word, setWord] = useState(""), [backup, setBackup] = useState<VisitorArchive | null>(null), [folder, setFolder] = useState(false), input = useRef<HTMLInputElement>(null);
  const refresh = useCallback((signal?: AbortSignal) => ask<Data>(API, { signal, fallback: "Esta parte não abriu agora." }).then((next) => { setData(next); setError(""); return next; }), []);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).then(() => {
      const address = new URL(window.location.href), refused = address.searchParams.get("googleErro"), connected = address.searchParams.get("google") === "connected";
      if (refused) sayError(new Error(refused)); else if (connected) say({ i: "check", t: "Conta Google conectada", s: "Já dá para continuar" });
      if (refused || connected) { address.searchParams.delete("google"); address.searchParams.delete("googleErro"); window.history.replaceState(window.history.state, "", address); }
    }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [refresh, turn]);
  async function act(action: string, extra: Record<string, unknown> = {}) {
    if (action === "authorize") { await authorizeGoogle(API, { action }); return false as const; }
    try {
      const result = await ask<Answer>(API, { body: { action, ...extra }, fallback: "Não deu para concluir. Confira a situação antes de tentar de novo." });
      if (result.url) { navigateDocument(result.url); return false as const; }
      const next = await refresh(); onState(next.state);
      if (result.counts) setCounts(result.counts); if (next.state === "LEGACY") setCounts(null);
      setVerified(action === "verify" ? result.revision ?? null : null);
      return () => { setSheet(""); setWord(""); setBackup(null); say({ i: "check", snd: "ok", t: ({ prepare: "Cópia pronta no Drive", verify: "Arquivo conferido", activate: "A lista agora mora no Drive", cancel: "Mudança cancelada", restore: "Backup restaurado" } as Record<string, string>)[action] || "Pronto", s: result.message }); };
    } catch (cause) { await refresh().catch(() => undefined); throw cause; }
  }
  const download = async () => {
    const response = await fetch("/api/pilot/visitantes/backup", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json().catch(() => null) as { error?: string } | null)?.error || "O backup não foi baixado.");
    const url = URL.createObjectURL(await response.blob()), link = document.createElement("a");
    link.href = url; link.download = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") || "")?.[1] || "vinkulo-visitantes.json"; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    say({ i: "dl", t: "Backup baixado", s: "Confira na pasta de downloads" });
  };
  const choose = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_VISITOR_ARCHIVE_BYTES) { sayError(new Error("O backup pode ter até 4 MB.")); return; }
    try { const value = JSON.parse(await file.text()) as VisitorArchive; validateVisitorArchive(value, value.communityId); setBackup(value); setSheet("restaurar"); } catch { sayError(new Error("Este arquivo não é um backup completo. Planilhas entram em Importar e exportar.")); }
  };
  const state = data && STATES[data.state], confirm = sheet === "migrar" ? "MIGRAR VISITANTES" : "RESTAURAR BACKUP";
  return <Sub title="Onde as fichas ficam" back={onBack}><Head t="Onde as fichas ficam" s="Armazenamento e backup da lista da comunidade." /><div className={k("narrow")}>
    {!data ? error ? <Empty i="alert" t="Não abriu agora" s={error}><Btn c="s sml" onClick={() => { setError(""); setTurn(turn + 1); }}>Tentar de novo</Btn></Empty> : <Wait label="Verificando o armazenamento" rows={3} /> : <>
      <div className={k("card")}><Tag c={state![1]}>{state![0]}</Tag><p style={{ margin: "10px 0 0" }}>{state![2]}</p>{!data.canManage && <p className={k("mute sm")} style={{ marginTop: 10 }}>Só quem responde pela lista muda isto. Seu acesso: {data.role === "EDIT" ? "ver e editar" : data.role === "READ" ? "só ver" : "pelo seu perfil"}.</p>}</div>
      {data.canManage && <>
        {!data.googleAvailable && <div style={{ marginTop: 12 }}><Note i="lock">A ligação com o Google ainda não foi configurada no Vínkulo.</Note></div>}
        <div className={k("list")} style={{ marginTop: 12 }}><Item i="link" t={data.googleConnected ? "Conta Google conectada" : "Conectar conta Google"} s={data.googleEmail || "Você autoriza na página do Google"} disabled={!data.googleAvailable} onClick={() => { void act("authorize").catch(sayError); }} />
          {data.folderUrl && <a className={k("link")} href={data.folderUrl} target="_blank" rel="noopener noreferrer">Abrir a pasta privada no Drive</a>}{data.state === "ACTIVE" && <Item i="people" t="Quem tem acesso" s="Em Compartilhar lista" onClick={onShare} />}</div>
        {data.state !== "ACTIVE" && <Block t="Mudar para o Drive"><ol className={k("vord")}><li className={["REVIEW"].includes(data.state) ? k("ok") : undefined}>Copiar tudo para o Drive e conferir</li><li>Comparar os números e baixar um backup</li><li>Confirmar: as fichas saem do Vínkulo</li></ol>
          {["LEGACY", "LOCKED"].includes(data.state) && <Btn disabled={!data.googleConnected} run={() => act("prepare")}>{data.state === "LOCKED" ? "Continuar a cópia" : "Começar a cópia"}</Btn>}
          {data.state === "REVIEW" && <><div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}><Btn i="check" run={() => act("verify")}>Conferir</Btn><Btn c="s" i="dl" run={download}>Baixar backup</Btn></div>
            {counts && <dl className={k("kv rise")} style={{ marginTop: 12 }}>{Object.entries(counts).map(([name, value]) => <div key={name}><dt>{NAMES[name] || name}</dt><dd className={k("num")}>{value}</dd></div>)}</dl>}
            <div style={{ marginTop: 14 }}><Btn disabled={verified !== data.revision} onClick={() => { setWord(""); setSheet("migrar"); }}>Concluir a mudança</Btn>{verified !== data.revision && <p className={k("mute sm")} style={{ marginTop: 8 }}>Confira o arquivo primeiro.</p>}</div></>}
          {data.state !== "LEGACY" && <button type="button" className={k("link")} style={{ marginTop: 12 }} onClick={() => setSheet("cancelar")}>Cancelar a mudança</button>}</Block>}
        {data.state === "ACTIVE" && <Block t="Backup"><div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}><Btn i="dl" run={download}>Baixar backup</Btn><Btn c="s" run={() => act("verify")}>Conferir arquivo</Btn></div><p className={k("mute sm")} style={{ margin: "10px 0" }}>O arquivo tem dados pessoais. Guarde em lugar protegido.</p>
          <input ref={input} type="file" accept=".json,application/json" hidden aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void choose(file); }} /><Item i="swap" t="Restaurar um backup" s="Troca as fichas atuais pelas do arquivo" onClick={() => input.current?.click()} /></Block>}</>}
      <Block t="Bom saber"><ul className={k("vtips mute")}><li>Com as fichas no Drive, abrir a lista exige internet e a conta Google conectada.</li><li>Os avisos automáticos de post-its param depois da mudança; as datas continuam nas anotações.</li><li>O arquivo aguenta até 4 MB. Se encher, a alteração é recusada e a versão anterior fica guardada.</li></ul></Block></>}</div>
    {(sheet === "migrar" || (sheet === "restaurar" && backup)) && <Sheet pop t={sheet === "migrar" ? "Concluir a mudança?" : "Restaurar este backup?"} onClose={() => { setSheet(""); setWord(""); setBackup(null); }} foot={<Btn c="bad" disabled={word !== confirm} run={() => sheet === "migrar" ? act("activate", { revision: verified, confirmation: word }) : act("restore", { archive: backup, revision: data!.revision, confirmation: word, newFolder: folder })}>{sheet === "migrar" ? "Mudar para o Drive" : "Restaurar"}</Btn>}><div className={k("stack")}>
      <p className={k("mute")}>{sheet === "migrar" ? "As fichas saem do Vínkulo e passam a existir só no Drive. A cópia antiga no Google Planilhas, se houver, continua lá." : `O arquivo tem ${people(backup!.tables.visitantes.length)}. Ele substitui as fichas atuais; a versão de agora continua na pasta do Drive.`}</p>
      {sheet === "restaurar" && <Tog t="Criar uma pasta nova no Drive" on={folder} go={setFolder} />}
      <label className={k("field")}><span>Digite {confirm}</span><input value={word} autoComplete="off" autoCapitalize="characters" onChange={(event) => setWord(event.target.value)} /></label></div></Sheet>}
    {sheet === "cancelar" && <Sheet pop t="Cancelar a mudança?" onClose={() => setSheet("")} foot={<><Btn c="s" onClick={() => setSheet("")}>Voltar</Btn><Btn run={() => act("cancel")}>Cancelar mudança</Btn></>}><p className={k("mute")}>As fichas continuam no Vínkulo e a lista volta a aceitar alterações.</p></Sheet>}
  </Sub>;
}
