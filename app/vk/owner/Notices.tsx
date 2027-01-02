"use client";
import { useEffect, useState } from "react";
import type { NoticeStep } from "../../lib/notice-step";
import type { Notice, NoticeAudience } from "../../lib/owner-notices";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { agoLong } from "../time";
import { Btn, Empty, Head, Hold, Icn, Note, Opt, Slide, Tag, Tog, Wait } from "../ui";
import { readCommunities, useLoad } from "./data";
import { plural, text, type Go, type Row } from "./model";

const PATH = "/api/proprietario/avisos";
const WHO: Record<NoticeAudience, [string, string]> = { RESPONSAVEIS: ["Responsáveis", "Só quem responde pela comunidade"], ADMINISTRADORES: ["Administração", "Responsáveis e administradores"], TODOS: ["Todas as pessoas", "Todo mundo com acesso ativo"] };
const STEP: Record<NoticeStep, [string, string]> = { LER: ["Só ler a mensagem", "Abre o recado inteiro, com um botão para responder."], ASSINATURA: ["Ver a assinatura", "Fica em “Precisa de você” de quem responde pelo plano. As outras pessoas só leem."], RESPOSTA: ["Responder ao Vínkulo", "Fica em “Precisa de você” até a pessoa responder. A resposta chega em Pedidos."] };
const MODELS: readonly (readonly [string, string, string, NoticeStep])[] = [["Manutenção", "Manutenção programada", "O Vínkulo vai passar por uma manutenção rápida. Pode ficar fora do ar por alguns minutos.", "LER"], ["Novidade", "Tem novidade no Vínkulo", "Uma nova função já está disponível na sua comunidade. Abra o menu para conhecer.", "LER"], ["Renovação", "Hora de renovar o plano", "O plano da sua comunidade está perto de vencer. Veja a assinatura para renovar ou responda por aqui se precisar de ajuda.", "ASSINATURA"]];
const readNotices = (signal: AbortSignal) => ask<{ avisos: Notice[] }>(PATH, { signal, fallback: "Os avisos não abriram agora." });
const target = (item: Notice) => `${WHO[item.publico]?.[0] || "Pessoas"}${item.comunidade ? ` de ${item.comunidade}` : " de todas as comunidades"}`;

/** Recado do proprietário que chega no sino e no celular das igrejas. */
export default function Notices({ sub, go, now }: { sub: string; go: Go; now: number }) {
  const { data, error, load } = useLoad(readNotices), [picked, setPicked] = useState<Notice | null>(null), chosen = Number(/^c-(\d+)$/.exec(sub)?.[1] || 0), writing = sub === "novo" || chosen > 0;
  return <><Head t="Avisos" s="Fale com as comunidades. O recado chega no sino e no celular."><Btn c="sml" i="send" onClick={() => go("avisos", "novo")}>Escrever</Btn></Head>
    {error && <Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={() => void load()}>Tentar de novo</button></Note>}
    {!data ? !error && <Wait label="Carregando avisos" rows={4} /> : data.avisos.length ? <div className={k("list olist")}>{data.avisos.map((item) => { const open = item.total ? Math.min(100, Math.round((item.abertos || 0) / item.total * 100)) : 0; return <button key={item.id} type="button" className={k("item")} onClick={() => setPicked(item)}><Icn n={item.importante ? "alert" : "bell"} c={item.importante ? "warn" : "v"} /><span className={k("g")}><b className={k("b cut")}>{item.titulo}</b><span className={k("mute sm cut")}>{target(item)}</span></span><span className={k("oend")}><b className={k("num")}>{open}% abriram</b><small>{agoLong(item.em, now)}</small></span></button>; })}</div>
      : <Empty i="bell" t="Nenhum aviso enviado" s="Use para avisar de manutenção, novidade ou renovação."><Btn c="k" onClick={() => go("avisos", "novo")}>Escrever o primeiro</Btn></Empty>}
    {writing && <Compose community={chosen} onClose={() => go("avisos")} onSent={async () => { go("avisos"); await load(); }} />}
    {picked && <Sheet t={picked.titulo} onClose={() => setPicked(null)} foot={<Hold i="x" onDone={() => { ask(`${PATH}?id=${picked.id}`, { method: "DELETE", fallback: "Não foi possível recolher." }).then(async () => { setPicked(null); say({ i: "check", t: "Aviso recolhido", s: "Saiu do sino de quem ainda não tinha visto." }); await load(); }).catch(sayError); }}>Segure para recolher</Hold>}>
      <div className={k("stack")}>{picked.importante && <div><Tag c="warn">Importante</Tag></div>}<p className={k("omsg")}>{picked.texto}</p><dl className={k("dados")} style={{ margin: 0 }}><div><dt>Para</dt><dd>{target(picked)}</dd></div><div><dt>Ao abrir</dt><dd>{STEP[picked.passo || "LER"][0]}</dd></div><div><dt>Enviado</dt><dd>{agoLong(picked.em, now)}</dd></div><div><dt>Receberam</dt><dd>{plural(picked.total, "pessoa", "pessoas")}</dd></div><div><dt>Abriram</dt><dd>{plural(picked.abertos || 0, "pessoa", "pessoas")}</dd></div></dl><p className={k("mute sm")}>Recolher tira o aviso do sino. Quem já leu no celular continua tendo visto.</p></div></Sheet>}
  </>;
}
function Compose({ community, onClose, onSent }: { community: number; onClose: () => void; onSent: () => Promise<void> }) {
  const [form, setForm] = useState({ titulo: "", texto: "", importante: false, passo: "LER" as NoticeStep }), [audience, setAudience] = useState<NoticeAudience>("RESPONSAVEIS"), [where, setWhere] = useState(community), [turn, setTurn] = useState(0), [communities, setCommunities] = useState<Row[]>([]), [count, setCount] = useState<{ key: string; total: number } | null>(null);
  const key = `${audience}:${where}:${turn}`;
  useEffect(() => { const controller = new AbortController(); readCommunities(controller.signal).then((data) => setCommunities(data.communities.filter((row) => text(row.status) === "ATIVA"))).catch(() => undefined); return () => controller.abort(); }, []);
  useEffect(() => { const controller = new AbortController(); ask<{ total: number }>(`${PATH}?publico=${audience}&comunidadeId=${where}`, { signal: controller.signal }).then(({ total }) => setCount({ key, total })).catch(() => undefined); return () => controller.abort(); }, [audience, where, key]);
  const total = count?.key === key ? count.total : null, ready = form.titulo.trim().length > 2 && form.texto.trim().length > 4 && Boolean(total);
  return <Sheet t="Escrever aviso" onClose={onClose} foot={<Slide key={turn} disabled={!ready} onDone={async () => { try { await ask(PATH, { method: "POST", body: { ...form, publico: audience, comunidadeId: where, total }, fallback: "O aviso não saiu." }); say({ i: "send", t: "Aviso enviado", s: `Para ${plural(total || 0, "pessoa", "pessoas")}` }); await onSent(); } catch (error) { sayError(error); setTurn(turn + 1); } }}>{total ? `Deslize para enviar a ${total}` : "Deslize para enviar"}</Slide>}><div className={k("stack")}>
    <div className={k("omods")} role="group" aria-label="Modelos prontos">{MODELS.map(([label, titulo, texto, passo]) => <button key={label} type="button" className={k("chip")} onClick={() => setForm({ ...form, titulo, texto, passo })}>{label}</button>)}</div>
    <label className={k("field")}><span>Título</span><input maxLength={120} value={form.titulo} onChange={(event) => setForm({ ...form, titulo: event.target.value })} /></label>
    <label className={k("field")}><span>Mensagem</span><textarea rows={4} maxLength={500} value={form.texto} onChange={(event) => setForm({ ...form, texto: event.target.value })} /><small className={k("mute num")}>{form.texto.length} de 500</small></label>
    <label className={k("field")}><span>O que a pessoa faz</span><select value={form.passo} onChange={(event) => setForm({ ...form, passo: event.target.value as NoticeStep })}>{(Object.keys(STEP) as NoticeStep[]).map((id) => <option key={id} value={id}>{STEP[id][0]}</option>)}</select><small className={k("mute")}>{STEP[form.passo][1]}</small></label>
    <label className={k("field")}><span>Comunidade</span><select value={where} onChange={(event) => setWhere(Number(event.target.value))}><option value={0}>Todas as comunidades</option>{communities.map((row) => <option key={text(row.id)} value={Number(row.id)}>{text(row.nome)}</option>)}</select></label>
    <b className={k("b")}>Quem recebe</b>{(Object.keys(WHO) as NoticeAudience[]).map((id) => <Opt key={id} on={audience === id} go={() => setAudience(id)}><span className={k("g")}><b className={k("b")}>{WHO[id][0]}</b><span className={k("mute sm")} style={{ display: "block" }}>{WHO[id][1]}</span></span></Opt>)}
    <Tog t="Importante" s="Fica em “Precisa de você” até a pessoa marcar como resolvido" on={form.importante} go={(on) => setForm({ ...form, importante: on })} />
    <p className={k("mute sm")} role="status">{total == null ? "Contando quem recebe…" : total ? `${plural(total, "pessoa recebe", "pessoas recebem")} este aviso.` : "Ninguém receberia este aviso. Troque o público ou a comunidade."}</p></div></Sheet>;
}
