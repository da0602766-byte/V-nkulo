"use client";
import { useEffect, useState } from "react";
import SafeImage from "../../components/SafeImage";
import { k } from "../k";
import { say, sayError } from "../say";
import { ini } from "../face";
import Sheet from "../Sheet";
import { Btn, Chips, Empty, Head, Hold, Ic, Item, Note, Tag, Wait } from "../ui";
import { change, openCommunity, readCommunities, readPlans, useLoad } from "./data";
import { date, has, plural, safeJson, subscriptionState, text, type Go, type PlanData, type Row } from "./model";

const STATE: Record<string, [string, string]> = { ATIVA: ["Ativa", "ok"], SUSPENSA: ["Suspensa", "warn"], ARQUIVADA: ["Arquivada", ""] };
const state = (row: Row): [string, string] => STATE[text(row.status)] || [text(row.status).toLocaleLowerCase("pt-BR").replaceAll("_", " "), ""];
const PAGE = 30;
/** Todas as comunidades em linhas curtas; o resto fica em Opções. */
export default function Communities({ sub, go, now, onChanged }: { sub: string; go: Go; now: number; onChanged: () => void }) {
  const [query, setQuery] = useState(""), [at, setAt] = useState<"todas" | "ativas" | "paradas" | "sem-plano">("todas"), [page, setPage] = useState(1), [picked, setPicked] = useState(0), [stopping, setStopping] = useState(false);
  const { data, error, load } = useLoad(async (signal) => { const [list, plans] = await Promise.all([readCommunities(signal), readPlans(signal)]); return { list: list.communities, plans }; });
  const wanted = Number(/^c-(\d+)$/.exec(sub)?.[1] || 0);
  useEffect(() => { if (wanted) { const timer = window.setTimeout(() => setPicked(wanted), 0); return () => window.clearTimeout(timer); } }, [wanted]);
  const plan = (id: number, plans: PlanData) => plans.subscriptions.find((item) => item.comunidade_id === id);
  const active = (row: Row) => text(row.status) === "ATIVA", bare = (row: Row) => active(row) && Boolean(data?.plans.unassigned.some((item) => item.id === Number(row.id)));
  const groups = { todas: () => true, ativas: active, paradas: (row: Row) => !active(row), "sem-plano": bare };
  const list = data?.list.filter((row) => groups[at](row) && has(row, query, ["nome", "cidade_publica", "proprietario_nome", "slug"])) || [], row = data?.list.find((item) => Number(item.id) === picked);
  const close = () => { setPicked(0); setStopping(false); if (wanted) go("comunidades"); };
  const move = async (item: Row, status: "ATIVA" | "SUSPENSA") => { await change({ action: "ALTERAR_STATUS_COMUNIDADE", communityId: Number(item.id), status }); close(); say({ i: "check", t: status === "ATIVA" ? "Comunidade ativa" : "Comunidade suspensa", s: text(item.nome) }); onChanged(); await load(); };
  return <><Head t="Comunidades" s={data ? plural(data.list.length, "comunidade na plataforma", "comunidades na plataforma") : "Situação, responsável e plano de cada uma."} />
    <label className={k("search")}><Ic n="search" /><input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Buscar nome, cidade ou responsável" aria-label="Buscar comunidades" /></label>
    {data && <Chips label="Mostrar" at={at} go={(id) => { setAt(id); setPage(1); }} items={([["todas", "Todas"], ["ativas", "Ativas"], ["paradas", "Suspensas e arquivadas"], ["sem-plano", "Sem plano"]] as const).map(([id, t]) => ({ id, t, n: data.list.filter(groups[id]).length }))} />}
    {error && <div style={{ marginTop: 16 }}><Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={() => void load()}>Tentar de novo</button></Note></div>}
    {!data ? !error && <Wait label="Carregando comunidades" rows={7} /> : list.length ? <div className={k("list olist")}>{list.slice(0, page * PAGE).map((item) => { const contract = plan(Number(item.id), data.plans), due = contract && subscriptionState(contract, now), [label, tone] = state(item); return <button key={text(item.id)} type="button" className={k("item ln2")} aria-haspopup="dialog" onClick={() => setPicked(Number(item.id))}><Logo row={item} /><span className={k("g")}><b className={k("b cut")}>{text(item.nome)}</b><span className={k("mute sm cut")}>{[text(item.cidade_publica), contract?.plano_nome || (active(item) ? "Sem plano" : "")].filter(Boolean).join(" · ")}</span></span>{!active(item) ? <Tag c={tone}>{label}</Tag> : due && due.c !== "ok" && due.c ? <Tag c={due.c}>{due.t}</Tag> : <span className={k("mute sm num")}>{plural(Number(item.membros) || 0, "pessoa", "pessoas")}</span>}<Ic n="more" s={20} c="mute" /></button>; })}</div>
      : <Empty i="search" t={data.list.length ? "Nada com esse nome" : "Nenhuma comunidade ainda"} s={data.list.length ? "Confira a busca ou troque o filtro." : "Aprove um pedido para criar a primeira."} />}
    {list.length > page * PAGE && <div style={{ marginTop: 14 }}><Btn c="s w" onClick={() => setPage(page + 1)}>Mostrar mais {Math.min(PAGE, list.length - page * PAGE)}</Btn></div>}
    {Boolean(data && data.list.length >= 300) && <p className={k("mute sm")} style={{ marginTop: 12 }}>Mostrando as primeiras 300 em ordem alfabética.</p>}
    {row && data && <Sheet t={stopping ? "Suspender comunidade" : text(row.nome)} onClose={close} onBack={stopping ? () => setStopping(false) : undefined} stepKey={stopping ? "s" : "o"}
      foot={stopping ? <Hold i="lock" onDone={() => { move(row, "SUSPENSA").catch(sayError); }}>Segure para suspender</Hold> : active(row) ? <Btn i="eye" run={() => openCommunity(Number(row.id))}>Abrir comunidade</Btn> : undefined}>
      {stopping ? <div className={k("stack")}><p>As {plural(Number(row.membros) || 0, "pessoa", "pessoas")} de <b>{text(row.nome)}</b> param de entrar na comunidade até você reativar.</p><Note i="shield" c="v">Nada é apagado. Publicações, escalas e cadastros voltam como estavam.</Note></div>
        : <><div className={k("row")} style={{ gap: 12, marginBottom: 6 }}><Logo row={row} z={54} /><div className={k("g")}><Tag c={state(row)[1]}>{state(row)[0]}</Tag><p className={k("mute sm")} style={{ marginTop: 5 }}>{text(row.cidade_publica, "Cidade não informada")}</p></div></div>
          <dl className={k("dados")}>{([["Responsável", text(row.proprietario_nome, "Sem responsável")], ["Pessoas", String(Number(row.membros) || 0)], ["Ministérios", String(Number(row.ministerios) || 0)], ["Criada em", date(row.criado_em)], ["Plano", (() => { const item = plan(Number(row.id), data.plans); return item ? `${item.plano_nome}, ${subscriptionState(item, now).t.toLocaleLowerCase("pt-BR")}` : "Sem plano"; })()]] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <div className={k("list")} style={{ marginTop: 10 }}>{active(row) && <><Item i="star" t="Plano e assinatura" s="Trocar, renovar ou suspender o plano" onClick={() => go("planos", `c-${row.id}`)} /><Item i="send" t="Mandar um aviso" s="Só para esta comunidade" onClick={() => go("avisos", `c-${row.id}`)} /><Item i="link" t="Ver página pública" href={`/comunidades/${encodeURIComponent(text(row.slug))}`} /><Item i="lock" ic="bad" t="Suspender comunidade" s="Bloqueia a entrada sem apagar nada" onClick={() => setStopping(true)} /></>}
            {["SUSPENSA", "ARQUIVADA"].includes(text(row.status)) && <div style={{ paddingTop: 12 }}><Btn c="w" i="check" run={() => move(row, "ATIVA")}>{text(row.status) === "ARQUIVADA" ? "Restaurar e ativar" : "Reativar comunidade"}</Btn></div>}
            {!["ATIVA", "SUSPENSA", "ARQUIVADA"].includes(text(row.status)) && <Item i="shield" t="Analisar encerramento" s="Este pedido segue um caminho protegido" onClick={() => go("ajustes", "encerramentos")} />}</div></>}</Sheet>}
  </>;
}
function Logo({ row, z = 42 }: { row: Row; z?: number }) {
  const logo = text(safeJson(row.tema).logoUrl), name = text(row.nome, "?");
  return <span className={k("av olg")} style={{ "--z": `${z}px` } as React.CSSProperties} aria-hidden="true">{/^\/(?!\/)|^https:\/\//.test(logo) ? <SafeImage className={k("avf")} fallbackName={name} loading="lazy" src={logo} alt="" /> : ini(name)}</span>;
}
