"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ask, isAbort } from "../api";
import { Av, first } from "../face";
import { k } from "../k";
import Sub from "./Sub";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { moment } from "../time";
import { Block, Btn, Empty, Head, Ic, Item, Note, Opt, Tag, Wait } from "../ui";

type Role = "READ" | "EDIT";
type Grant = { usuario_id: number; nome: string; papel: Role; status: string; ativo: number };
type Entry = { id: number; acao: "CONCEDIDO" | "ALTERADO" | "REMOVIDO"; papel_anterior: Role | null; papel: Role | null; criado_em: string; autor: string; membro: string };
type Data = { canManage: boolean; reason?: string; locked?: boolean; hasMore?: boolean; members: { id: number; nome: string }[]; grants: Grant[]; history: Entry[]; nextCursor: number | null; myRole: Role | null; canViewList: boolean; communityName: string };
const API = "/api/pilot/visitantes/compartilhamento";
const roleName = (role: Role | null) => role === "EDIT" ? "Vê e edita" : role === "READ" ? "Só vê" : "Sem acesso";
const EVENTS = { CONCEDIDO: "recebeu acesso", ALTERADO: "teve o acesso alterado", REMOVIDO: "perdeu o acesso" };

/** Compartilhar a lista da comunidade com quem ajuda a cuidar. */
export default function Sharing({ onBack, onList, onStorage }: { onBack: () => void; onList: () => void; onStorage: () => void }) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [adding, setAdding] = useState(false), [grant, setGrant] = useState<Grant | null>(null), [past, setPast] = useState(false);
  const load = useCallback((term = "", signal?: AbortSignal) => ask<Data>(`${API}?busca=${encodeURIComponent(term)}`, { signal, fallback: "Os acessos não abriram agora." }), []);
  useEffect(() => { const controller = new AbortController(); load("", controller.signal).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); }); return () => controller.abort(); }, [load, turn]);
  const act = async (action: "grant" | "revoke", userId: number, role?: Role) => {
    const result = await ask<{ ok: boolean; action: Entry["acao"]; memberName: string; changed?: boolean; message?: string; notified?: boolean }>(API, { body: { action, userId, role }, fallback: "O acesso não foi alterado. Atualize e confira." });
    setTurn((value) => value + 1);
    return () => { setAdding(false); setGrant(null); say(result.changed === false ? { i: "info", t: result.message || "Nada mudou" } : { i: result.action === "REMOVIDO" ? "x" : "check", snd: result.action === "REMOVIDO" ? "desf" : "ok", t: `${first(result.memberName)} ${EVENTS[result.action]}`, s: result.notified ? "A pessoa recebeu um aviso" : undefined }); };
  };
  const more = async () => { if (!data?.nextCursor) return; const next = await ask<{ history: Entry[]; nextCursor: number | null }>(`${API}?history=1&before=${data.nextCursor}`, { fallback: "As alterações anteriores não abriram." }); setData((current) => current && { ...current, history: [...current.history, ...next.history.filter((item) => !current.history.some((old) => old.id === item.id))], nextCursor: next.nextCursor }); };
  const add = data?.canManage && !data.locked ? <Btn i="plus" onClick={() => setAdding(true)}>Compartilhar</Btn> : null;
  return <Sub title="Compartilhar lista" back={onBack} action={add}><Head t="Compartilhar lista" s={data?.canManage === false ? "O seu acesso aos contatos da comunidade." : "Quem ajuda a cuidar também precisa enxergar."}>{add && <span className={k("deskact")}>{add}</span>}</Head><div className={k("narrow")}>
    {!data ? error ? <Empty i="alert" t="Não abriu agora" s={error}><Btn c="s sml" onClick={() => setTurn(turn + 1)}>Tentar de novo</Btn></Empty> : <Wait label="Carregando os acessos" rows={4} /> : <>
      {error && <Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={() => setTurn(turn + 1)}>Atualizar</button></Note>}
      {!data.canManage && <div className={k("card")}><Tag c={data.canViewList ? "ok" : ""}>{data.myRole ? roleName(data.myRole) : data.canViewList ? "Acesso pelo seu perfil" : "Sem acesso"}</Tag><h3 style={{ margin: "10px 0 6px" }}>{data.canViewList ? `Lista de ${data.communityName}` : "Você ainda não tem acesso"}</h3><p className={k("mute")}>{data.reason || "Para mudar o acesso, fale com quem é responsável pela lista."}</p>{data.canViewList && <div style={{ marginTop: 14 }}><Btn onClick={onList}>Abrir contatos</Btn></div>}</div>}
      {data.canManage && data.locked && <div className={k("card")}><h3>A mudança para o Drive não terminou</h3><p className={k("mute")} style={{ margin: "6px 0 14px" }}>Enquanto isso, ninguém entra nem sai da lista. Conclua ou cancele a mudança para continuar.</p><Btn onClick={onStorage}>Resolver agora</Btn></div>}
      {data.canManage && <Block t={`Quem tem acesso${data.grants.length ? ` · ${data.grants.length}` : ""}`}>{data.grants.length ? <div className={k("list")}>{data.grants.map((item) => <Item key={item.usuario_id} lead={<Av p={{ nome: item.nome, id: item.usuario_id }} z={44} />} t={item.nome} s={item.status !== "ATIVO" || !item.ativo ? "Não está mais ativo na comunidade" : roleName(item.papel)} onClick={() => setGrant(item)} disabled={data.locked} />)}</div> : <Empty i="people" t="Só você cuida desta lista" s="Compartilhe com quem recebe e acompanha os visitantes." />}</Block>}
      <div style={{ marginTop: 18 }}><Note i="lock">A lista vai inteira, com arquivados e histórico de contatos. Post-its continuam só de quem escreveu. Excluir fichas depende do cargo da pessoa.</Note></div>
      <div className={k("list")} style={{ marginTop: 10 }}><Item i="clock" t="Mudanças de acesso" s="Últimos 30 dias" onClick={() => setPast(true)} /></div></>}</div>
    {adding && data && <AddSheet data={data} load={load} act={act} onClose={() => setAdding(false)} />}
    {grant && <GrantSheet grant={grant} act={act} onClose={() => setGrant(null)} />}
    {past && data && <Sheet t="Mudanças de acesso" onClose={() => setPast(false)}>{data.history.length ? <div className={k("list")}>{data.history.map((item) => <div key={item.id} className={k("item")}><Av p={{ nome: item.membro }} z={40} /><span className={k("g")}><b className={k("b")}>{item.membro} {EVENTS[item.acao]}</b><span className={k("mute sm")}>{item.acao === "ALTERADO" ? `${roleName(item.papel_anterior)} → ${roleName(item.papel)}` : roleName(item.papel || item.papel_anterior)} · por {item.autor}, {moment(item.criado_em).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}</span></span></div>)}</div> : <Empty i="clock" t="Nada mudou" s="Os registros somem depois de 30 dias; os acessos continuam." />}{data.nextCursor && <Btn c="s w" run={more}>Ver anteriores</Btn>}</Sheet>}
  </Sub>;
}
type Act = (action: "grant" | "revoke", userId: number, role?: Role) => Promise<() => void>;
const ROLES: [Role, string, string][] = [["READ", "Só ver", "Consulta e baixa os contatos"], ["EDIT", "Ver e editar", "Também cadastra e registra contatos"]];

function AddSheet({ data, load, act, onClose }: { data: Data; load: (term?: string, signal?: AbortSignal) => Promise<Data>; act: Act; onClose: () => void }) {
  const [term, setTerm] = useState(""), [found, setFound] = useState({ list: data.members, more: Boolean(data.hasMore) }), [user, setUser] = useState<{ id: number; nome: string } | null>(null), [role, setRole] = useState<Role>("READ");
  const started = useRef(false);
  useEffect(() => {
    if (!started.current && !term) { started.current = true; return; }
    const controller = new AbortController(), timer = window.setTimeout(() => { load(term.trim(), controller.signal).then((next) => setFound({ list: next.members, more: Boolean(next.hasMore) })).catch((error) => { if (!isAbort(error)) sayError(error); }); }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [term, load]);
  const had = (id: number) => data.grants.find((item) => item.usuario_id === id);
  if (user) return <Sheet t={`Acesso de ${first(user.nome)}`} step={2} onBack={() => setUser(null)} onClose={onClose} foot={<Btn i="check" disabled={had(user.id)?.papel === role} run={() => act("grant", user.id, role)}>{had(user.id) ? "Mudar acesso" : "Compartilhar"}</Btn>}><div className={k("row")} style={{ gap: 12, marginBottom: 14 }}><Av p={{ nome: user.nome, id: user.id }} z={48} /><b className={k("b")}>{user.nome}</b></div><div className={k("stack")} role="radiogroup" aria-label="O que pode fazer">{ROLES.map(([id, t, s]) => <Opt key={id} on={role === id} go={() => setRole(id)}><span className={k("g")}><b className={k("b")}>{t}</b><span className={k("mute sm")} style={{ display: "block" }}>{s}</span></span></Opt>)}</div>{had(user.id)?.papel === role && <p className={k("mute sm")} style={{ marginTop: 12 }}>{first(user.nome)} já tem esse acesso.</p>}</Sheet>;
  return <Sheet full t="Com quem compartilhar" step={1} onClose={onClose}><label className={k("search")}><Ic n="search" /><input type="search" value={term} maxLength={80} placeholder="Nome da pessoa" aria-label="Buscar membro" autoComplete="off" onChange={(event) => setTerm(event.target.value)} /></label>
    {found.list.length ? <div className={k("list")} style={{ marginTop: 8 }}>{found.list.map((item) => <Item key={item.id} lead={<Av p={{ nome: item.nome, id: item.id }} z={42} />} t={item.nome} s={had(item.id) ? roleName(had(item.id)!.papel) : undefined} onClick={() => { setUser(item); setRole(had(item.id)?.papel || "READ"); }} />)}</div> : <Empty i="search" t="Ninguém encontrado" s="A pessoa precisa fazer parte da comunidade." />}
    {found.more && <p className={k("mute sm")} style={{ marginTop: 12 }}>Há mais pessoas. Busque pelo nome.</p>}</Sheet>;
}
function GrantSheet({ grant, act, onClose }: { grant: Grant; act: Act; onClose: () => void }) {
  const [role, setRole] = useState<Role>(grant.papel), [leaving, setLeaving] = useState(false), active = grant.status === "ATIVO" && Boolean(grant.ativo);
  if (leaving) return <Sheet pop t={`Tirar o acesso de ${first(grant.nome)}?`} onClose={() => setLeaving(false)} foot={<><Btn c="s" onClick={() => setLeaving(false)}>Voltar</Btn><Btn c="bad" run={() => act("revoke", grant.usuario_id)}>Tirar acesso</Btn></>}><p className={k("mute")}>Planilhas já baixadas não voltam, e o que o cargo da pessoa permite continua valendo.</p></Sheet>;
  return <Sheet t={grant.nome} onClose={onClose} foot={<Btn i="check" disabled={!active || role === grant.papel} run={() => act("grant", grant.usuario_id, role)}>Salvar acesso</Btn>}>{active ? <div className={k("stack")} role="radiogroup" aria-label="O que pode fazer">{ROLES.map(([id, t, s]) => <Opt key={id} on={role === id} go={() => setRole(id)}><span className={k("g")}><b className={k("b")}>{t}</b><span className={k("mute sm")} style={{ display: "block" }}>{s}</span></span></Opt>)}</div> : <p className={k("mute")}>Esta pessoa não está mais ativa na comunidade. Você pode tirar o acesso dela.</p>}
    <button type="button" className={k("link")} style={{ color: "var(--bad)", marginTop: 14 }} onClick={() => setLeaving(true)}>Tirar acesso</button></Sheet>;
}
