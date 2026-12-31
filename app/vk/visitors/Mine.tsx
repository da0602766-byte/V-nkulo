"use client";
import { useRef, useState } from "react";
import { savedText } from "../../lib/device-files";
import type { PersonalVisitors } from "../../lib/personal-visitors";
import { k } from "../k";
import Page from "../page";
import Sub from "./Sub";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Empty, Head, Icn, Item, Note, Tag, Wait } from "../ui";
import { moment } from "../time";
import { today } from "./data";
import { days, localDay, people } from "./model";
import type { Personal } from "./personal";

/** Primeira vez: escolher onde a lista da pessoa fica. */
export function Setup({ mine, onLists }: { mine: Personal; onLists: () => void }) {
  const input = useRef<HTMLInputElement>(null), [backup, setBackup] = useState<PersonalVisitors | null>(null), { storage, loading, store } = mine, here = storage?.provider === "LOCAL";
  const pick = async (file?: File) => { if (file) try { setBackup(await mine.readBackup(file)); } catch (error) { sayError(error); } };
  const choose = (place: "LOCAL" | "GOOGLE_DRIVE") => async () => { if (!await mine.choose(place)) return false; say({ i: "sprout", snd: "ok", t: "Sua lista está pronta", s: place === "LOCAL" ? "Guardada neste aparelho" : "Guardada no seu Drive" }); };
  return <Page title="Visitantes"><Head t="Sua lista de visitantes" s="Só você vê. Separada da lista da comunidade."><button type="button" className={k("link")} onClick={onLists}>Trocar lista</button></Head><div className={k("narrow")}>
    {loading ? <Wait label="Abrindo sua lista" rows={4} /> : !storage ? <Empty i="alert" t="Sua lista não abriu" s={store.error || "Tente de novo em instantes."}><Btn c="s sml" run={store.reload}>Tentar de novo</Btn></Empty>
      : storage.provider === "GOOGLE_DRIVE" ? <Empty i="link" t="Seu Drive não respondeu" s={store.error || "Tente de novo ou conecte a conta mais uma vez."}><div className={k("row")} style={{ gap: 8, justifyContent: "center" }}><Btn c="s sml" run={store.reload}>Tentar de novo</Btn><Btn c="sml" run={async () => { await mine.connect(); }}>Conectar meu Drive</Btn></div></Empty>
        : <>{store.error && <Note i="alert" c="warn">{store.error}</Note>}<div className={k("vplace")}><div className={k("card")}><Icn n="phone" c="v" /><h3>Neste aparelho</h3><p className={k("mute")}>{here ? "Não achamos sua lista neste navegador. Comece outra ou restaure um backup." : "Rápido e sem conta. Limpar os dados do navegador apaga a lista, então baixe um backup de vez em quando."}</p><Btn run={choose("LOCAL")}>{here ? "Começar lista aqui" : "Usar este aparelho"}</Btn>{here && <Btn c="s" onClick={() => input.current?.click()}>Restaurar backup</Btn>}</div>
          {!here && <div className={k("card")}><Icn n="link" c="v" /><h3>No meu Google Drive</h3><p className={k("mute")}>{storage.googleConnected ? `Conectado em ${storage.googleEmail}. ` : ""}Abra em qualquer aparelho entrando na sua conta do Vínkulo.</p><Btn c="s" disabled={!storage.googleAvailable} run={choose("GOOGLE_DRIVE")}>{storage.googleConnected ? "Usar meu Drive" : "Conectar meu Drive"}</Btn>{!storage.googleAvailable && <p className={k("mute sm")}>Indisponível no momento.</p>}</div>}</div></>}</div>
    <input ref={input} type="file" accept=".json,application/json" hidden aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void pick(file); }} />
    {backup && <RestoreSheet mine={mine} backup={backup} onClose={() => setBackup(null)} />}
  </Page>;
}
function RestoreSheet({ mine, backup, onClose }: { mine: Personal; backup: PersonalVisitors; onClose: () => void }) {
  return <Sheet pop t="Restaurar sua lista?" onClose={onClose} foot={<><Btn c="s" onClick={onClose}>Voltar</Btn><Btn run={async () => { await mine.restore(backup); return () => { onClose(); say({ i: "check", snd: "ok", t: "Backup restaurado", s: people(backup.people.length) }); }; }}>Restaurar</Btn></>}><p className={k("mute")}>O backup tem {people(backup.people.length)}{mine.doc ? ` e substitui a lista atual, que tem ${people(mine.doc.people.length)}. Baixe um backup dela antes, se precisar.` : "."}</p></Sheet>;
}

/** Onde a lista pessoal fica, backup e o que mudou no último mês. */
export function MyStorage({ mine, onBack }: { mine: Personal; onBack: () => void }) {
  const input = useRef<HTMLInputElement>(null), [backup, setBackup] = useState<PersonalVisitors | null>(null), { storage, doc } = mine, date = today();
  if (!storage || !doc) return null;
  const local = storage.provider === "LOCAL", events = doc.events.filter((item) => days(localDay(item.at), date) <= 30).slice().reverse();
  const pick = async (file?: File) => { if (file) try { setBackup(await mine.readBackup(file)); } catch (error) { sayError(error); } };
  return <Sub title="Onde minha lista fica" back={onBack}><Head t="Onde minha lista fica" s={`${people(doc.people.length)}, com arquivados.`} /><div className={k("narrow")}>
    <div className={k("card")}><Tag c="ok">{local ? "Neste aparelho" : "No meu Google Drive"}</Tag><p style={{ margin: "10px 0 14px" }}>{local ? "Fica só neste navegador. Baixe um backup antes de trocar de aparelho ou limpar os dados." : `Abre em qualquer aparelho com a sua conta${storage.googleEmail ? `. Drive de ${storage.googleEmail}` : ""}.`}</p><div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}><Btn i="dl" run={async () => { try { const how = await mine.backup(); if (how) say({ i: "dl", ...savedText(how) }); } catch (error) { if ((error as Error).name === "AbortError") return false; throw error; } }}>Baixar backup</Btn>{local && <Btn c="s" onClick={() => input.current?.click()}>Restaurar backup</Btn>}</div></div>
    <div className={k("list")} style={{ marginTop: 10 }}>{local && storage.googleAvailable && <Item i="link" ic="v" t={storage.googleConnected ? "Passar para o meu Drive" : "Conectar meu Drive"} s="A cópia deste aparelho continua guardada" onClick={() => { void mine.choose("GOOGLE_DRIVE").then((ok) => { if (ok) say({ i: "check", snd: "ok", t: "Sua lista está no Drive", s: people(doc.people.length) }); }).catch(sayError); }} />}
      {!local && <Item i="swap" t="Conectar meu Drive de novo" onClick={() => { void mine.connect().catch(sayError); }} />}{storage.folderUrl && <a className={k("link")} href={storage.folderUrl} target="_blank" rel="noopener noreferrer">Abrir a pasta no Drive</a>}</div>
    <Block t="O que mudou">{events.length ? <div className={k("list")}>{events.slice(0, 60).map((item) => <div key={item.id} className={k("item")}><Icn n="clock" s={18} /><span className={k("g")}><b className={k("b")}>{item.message}</b><span className={k("mute sm")}>{moment(item.at).toLocaleString("pt-BR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span></span></div>)}</div> : <p className={k("mute sm")}>Nada nos últimos 30 dias.</p>}</Block></div>
    <input ref={input} type="file" accept=".json,application/json" hidden aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void pick(file); }} />
    {backup && <RestoreSheet mine={mine} backup={backup} onClose={() => setBackup(null)} />}
  </Sub>;
}
