"use client";
import { useState } from "react";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import { Btn, Hold, Note, Tag, Wait } from "../ui";
import { useLoad } from "./data";
import { date } from "./model";

const PATH = "/api/proprietario/integracoes/youtube";
/** A chave entra, é conferida com o Google e fica cifrada. Ela nunca volta para a tela. */
export default function YouTubeKey() {
  const { data, error, load } = useLoad((signal) => ask<{ configured: boolean; checkedAt: string | null }>(PATH, { signal, fallback: "A conexão não abriu agora." })), [key, setKey] = useState("");
  if (!data) return error ? <Note i="alert" c="warn">{error}</Note> : <Wait label="Conferindo a conexão" rows={2} />;
  return <section className={k("ocard")}><header><div><h2>Busca de músicas no YouTube</h2><p>Mostra o vídeo certo direto no repertório</p></div><Tag c={data.configured ? "ok" : ""}>{data.configured ? "Ligada" : "Desligada"}</Tag></header>
    {data.configured ? <div className={k("stack")}><p>As equipes de Louvor recebem o link do vídeo ao escolher uma música.{data.checkedAt ? ` Conferida em ${date(data.checkedAt, true)}.` : ""}</p><p className={k("mute sm")}>O plano grátis do Google permite perto de 100 buscas de vídeo por dia para toda a plataforma. Se acabar, a música continua entrando com o link de pesquisa.</p><Hold i="x" onDone={() => { ask(PATH, { method: "DELETE" }).then(async () => { say({ i: "check", t: "Chave removida" }); await load(); }).catch(sayError); }}>Segure para remover a chave</Hold></div>
      : <div className={k("stack")}><p>A busca por nome já funciona sem isso. Com a chave, o link do YouTube vem pronto em vez de abrir uma pesquisa.</p>
        <ol className={k("osteps")}><li>Entre em <a className={k("link")} href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">Google Cloud</a> e crie um projeto.</li><li>Ative a <b>YouTube Data API v3</b>.</li><li>Em Credenciais, crie uma chave de API e limite o uso a essa API.</li><li>Cole a chave abaixo.</li></ol>
        <label className={k("field")}><span>Chave de API</span><input type="password" value={key} onChange={(event) => setKey(event.target.value)} autoComplete="off" spellCheck={false} placeholder="Começa com AIza" /></label>
        <Btn i="lock" disabled={key.trim().length !== 39} run={async () => { await ask(PATH, { method: "PUT", body: { chave: key.trim() }, fallback: "Não foi possível guardar a chave." }); setKey(""); return () => { say({ i: "check", t: "Busca do YouTube ligada" }); void load(); }; }}>Conferir e guardar</Btn><p className={k("mute sm")}>Ela fica cifrada no servidor e não aparece de novo em nenhuma tela.</p></div>}</section>;
}
