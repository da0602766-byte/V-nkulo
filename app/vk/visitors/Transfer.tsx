"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { authorizeGoogle } from "../../lib/google-authorization-client";
import { ask, isAbort } from "../api";
import { k } from "../k";
import Sub from "./Sub";
import { say, sayError } from "../say";
import { moment } from "../time";
import { Block, Btn, Head, Item, Note, Tag, Wait } from "../ui";
import ImportSheet, { readSheet, type Loaded } from "./Import";
import { people, type Store } from "./model";

/** Trazer uma planilha, baixar a lista e a cópia que se atualiza no Google. */
export default function Transfer({ store, drive, onBack }: { store: Store; drive: string; onBack: () => void }) {
  const input = useRef<HTMLInputElement>(null), [reading, setReading] = useState(false), [loaded, setLoaded] = useState<Loaded | null>(null);
  const read = async (file?: File) => { if (!file) return; setReading(true); try { setLoaded(await readSheet(file)); } catch (error) { sayError(error); } finally { setReading(false); } };
  const save = (format: "xlsx" | "csv") => async () => { const total = await store.exportFile(format); say({ i: "dl", snd: "ok", t: "Planilha pronta", s: `${people(total)}, com arquivados` }); };
  return <Sub title="Importar e exportar" back={onBack}><Head t="Importar e exportar" s="Traga uma planilha pronta ou leve a sua." /><div className={k("narrow")}>
    <div className={k("card")}><h3>Importar planilha</h3><p className={k("mute")} style={{ margin: "6px 0 14px" }}>{store.can.create ? "Excel ou CSV, com uma coluna Nome. Você confere cada coluna antes de salvar." : "Seu acesso é de consulta. Importar é para quem cadastra visitantes."}</p>
      {store.can.create && <><input ref={input} type="file" accept=".xlsx,.xls,.csv" hidden aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void read(file); }} /><Btn i="in" disabled={reading} aria-busy={reading} onClick={() => input.current?.click()}>{reading ? "Lendo o arquivo…" : "Escolher arquivo"}</Btn></>}</div>
    <div className={k("card")} style={{ marginTop: 12 }}><h3>Baixar a lista</h3><p className={k("mute")} style={{ margin: "6px 0 14px" }}>Vai tudo: ativos, arquivados e os campos da comunidade. Guarde em lugar seguro, são dados pessoais.</p><div className={k("row")} style={{ gap: 8 }}><Btn i="dl" run={save("xlsx")}>Excel</Btn><Btn c="s" run={save("csv")}>CSV</Btn></div></div>
    {store.can.categories && (!drive || drive === "LEGACY") && <Google />}
  </div>{loaded && <ImportSheet key={loaded.file} store={store} loaded={loaded} onClose={() => setLoaded(null)} />}</Sub>;
}

type Config = { spreadsheet_id: string; sheet_id: number; habilitada: number; versao: number; versao_sincronizada: number; linhas: number; sincronizado_em: string | null; ultimo_erro: string | null };
type Data = { config: Config | null; google: { authorized: boolean; available: boolean; email: string | null }; communityId: number; userId: number };
const API = "/api/pilot/visitantes/planilha", linkOf = (config: Config) => `https://docs.google.com/spreadsheets/d/${config.spreadsheet_id}/edit`;
const pendingKey = (data: Data) => `vinkulo:sheet-setup:${data.communityId}:${data.userId}`;

export function Google() {
  const [data, setData] = useState<Data | null>(null), [url, setUrl] = useState(""), [error, setError] = useState<{ t: string; help?: string } | null>(null), [turn, setTurn] = useState(0), working = useRef(false), resumed = useRef(false);
  const act = useCallback(async (action: "connect" | "sync" | "pause" | "authorize", link: string, now: Data) => {
    if (working.current) return false;
    working.current = true; setError(null);
    try {
      const result = action === "authorize" ? { authorizationRequired: true } as Data & { authorizationRequired?: boolean } : await ask<Data & { authorizationRequired?: boolean }>(API, { body: { action, url: link }, fallback: "A planilha não respondeu. Tente de novo." });
      if (result.authorizationRequired) { sessionStorage.setItem(pendingKey(now), JSON.stringify({ url: link, at: Date.now() })); await authorizeGoogle(API, { action: "authorize" }); return false; }
      if (action === "pause") { setData((current) => current && { ...current, config: current.config && { ...current.config, habilitada: 0 } }); say({ i: "clock", t: "Atualizações pausadas", s: "A planilha continua no Google" }); }
      else { setData(result); if (!result.config?.ultimo_erro && result.config?.sincronizado_em) say({ i: "check", snd: "ok", t: "Planilha atualizada", s: people(Math.max(0, result.config.linhas - 1)) }); }
      return true;
    } catch (cause) {
      setError({ t: (cause as Error).message, help: (cause as { data?: { helpUrl?: string } }).data?.helpUrl });
      void ask<Data>(API).then(setData).catch(() => undefined);
      return false;
    } finally { working.current = false; }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    ask<Data>(API, { signal: controller.signal, fallback: "A conexão com o Google não abriu agora." }).then((next) => {
      if (controller.signal.aborted) return;
      setData(next); if (next.config) setUrl(linkOf(next.config));
      // Volta do Google: termina o que foi começado, uma vez só.
      const address = new URL(window.location.href), outcome = address.searchParams.get("sheetSetup");
      if (!outcome || resumed.current) return;
      resumed.current = true;
      let pending: { url?: string; at?: number } = {};
      try { pending = (JSON.parse(sessionStorage.getItem(pendingKey(next)) || "null") || {}) as { url?: string; at?: number }; sessionStorage.removeItem(pendingKey(next)); } catch { /* A conexão manual continua disponível. */ }
      const refused = address.searchParams.get("googleErro");
      for (const name of ["sheetSetup", "google", "googleErro"]) address.searchParams.delete(name);
      window.history.replaceState(window.history.state, "", address);
      if (outcome === "error") setError({ t: refused || "O Google não confirmou. Conecte de novo." });
      else if (!next.google.authorized) setError({ t: "Faltou permitir o acesso às planilhas. Conecte de novo e marque todas as permissões." });
      else if (pending.url && pending.at && Date.now() - pending.at < 15 * 60_000) { setUrl(pending.url); void act("connect", pending.url, next); }
      else say({ i: "check", t: "Conta Google conectada", s: "Confirme o link da planilha para terminar" });
    }).catch((cause) => { if (!isAbort(cause)) setError({ t: (cause as Error).message }); });
    return () => controller.abort();
  }, [act, turn]);
  const config = data?.config, active = Boolean(config?.habilitada), behind = Boolean(config && config.versao > config.versao_sincronizada), problem = error?.t || config?.ultimo_erro;
  return <Block t="Cópia no Google Planilhas" link={data ? <Tag c={problem ? "bad" : active ? behind ? "warn" : "ok" : ""}>{problem ? "Precisa de atenção" : active ? behind ? "Atualizando" : "Em dia" : config?.sincronizado_em ? "Pausada" : "Desligada"}</Tag> : undefined}>
    {!data ? error ? <Note i="alert" c="warn">{error.t} <button type="button" className={k("link")} onClick={() => { setError(null); setTurn(turn + 1); }}>Tentar de novo</button></Note> : <Wait label="Verificando a conexão" rows={2} /> : <div className={k("stack")}>
      {problem && <Note i="alert" c="warn">{problem}{error?.help && <> <a className={k("link")} href={error.help} target="_blank" rel="noopener noreferrer">Abrir no Google</a></>}</Note>}
      {!data.google.available ? <Note i="lock">A ligação com o Google ainda não foi configurada no Vínkulo.</Note> : active ? <><p className={k("mute")}>O que você cadastra aqui segue sozinho para a planilha. Mudanças feitas lá são substituídas.</p>
        <div className={k("row")} style={{ gap: 8 }}><Btn i="swap" run={async () => (await act("sync", url, data)) ? undefined : false}>Atualizar agora</Btn><Btn c="s" run={async () => (await act("pause", url, data)) ? undefined : false}>Pausar</Btn></div></>
        : <><p className={k("mute")}>Usamos a aba “Vínkulo — Pessoas”; as outras ficam como estão. Deixe a planilha restrita à sua equipe.</p><label className={k("field")}><span>Link da planilha</span><input type="url" value={url} autoComplete="off" placeholder="https://docs.google.com/spreadsheets/…" onChange={(event) => setUrl(event.target.value)} /></label>
          <div className={k("row")} style={{ gap: 8 }}><Btn disabled={!url.trim()} run={async () => (await act("connect", url.trim(), data)) ? undefined : false}>{config?.sincronizado_em ? "Retomar" : "Conectar planilha"}</Btn>{config && <Btn c="s" onClick={() => setUrl("")}>Usar outra</Btn>}</div></>}
      <div className={k("list")}>{config?.sincronizado_em && <a className={k("link")} href={`${linkOf(config)}#gid=${config.sheet_id}`} target="_blank" rel="noopener noreferrer">Ver a planilha · {people(Math.max(0, config.linhas - 1))}, {moment(config.sincronizado_em).toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</a>}
        {data.google.available && <Item i="lock" t={data.google.authorized ? "Conta Google conectada" : "Conectar conta Google"} s={data.google.email || "Você autoriza na página do Google"} onClick={() => void act("authorize", url, data)} />}</div></div>}
  </Block>;
}
