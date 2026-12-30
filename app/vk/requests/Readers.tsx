"use client";
import { useEffect, useState } from "react";
import type { RequestReader, RequestType } from "../../lib/request-look";
import { ask, isAbort } from "../api";
import { Av, face, HqL } from "../face";
import { k } from "../k";
import Sheet from "../Sheet";
import { Ic, Icn, Note, Wait } from "../ui";

type Readers = { list: RequestReader[] | null; more: boolean; failed: boolean };
/** Lista real de quem lê, pedida ao servidor antes de enviar. */
export function useReaders(type: RequestType, pastoral: boolean, active = true): Readers {
  const key = `${type}:${pastoral ? 1 : 0}`;
  const [state, setState] = useState<Readers & { key: string }>({ key: "", list: null, more: false, failed: false });
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    ask<{ leitores?: RequestReader[]; mais?: boolean }>(`/api/pilot/solicitacoes?leitores=${type}${pastoral ? "&alcance=PASTORAL" : ""}`, { signal: controller.signal })
      .then((data) => setState({ key, list: data.leitores || [], more: Boolean(data.mais), failed: false }))
      .catch((error) => { if (!isAbort(error) && !controller.signal.aborted) setState({ key, list: null, more: false, failed: true }); });
    return () => controller.abort();
  }, [active, key, pastoral, type]);
  return state.key === key ? state : { list: null, more: false, failed: false };
}
const ROLES = new Set(["ADMIN_COMUNIDADE", "SUPERADMIN", "LIDER", "PASTOR", "MEMBRO"]);
const NAMES: Record<string, string> = { ADMIN_COMUNIDADE: "Administração", SUPERADMIN: "Administração", LIDER: "Liderança" };
export const reader = (person: { id: number; nome: string; foto?: string; titulo?: string; papel?: string }) => {
  const role = ROLES.has(person.titulo || "") ? person.titulo! : person.papel || "MEMBRO";
  return face({ id: person.id, nome: person.nome, foto: person.foto, papel: role, titulo: ROLES.has(person.titulo || "") ? "" : person.titulo });
};
export const roleName = (person: { titulo?: string; papel?: string }) => NAMES[person.titulo || ""] || NAMES[person.papel || ""] || "";

export function ReaderList({ state, except }: { state: Readers; except?: string }) {
  if (state.failed) return <Note i="info" c="warn">Não deu para carregar os nomes agora. O pedido continua indo só para quem você escolheu.</Note>;
  if (!state.list) return <Wait label="Carregando quem vai ler" rows={3} />;
  if (!state.list.length) return <Note i="info">Ainda não há outra pessoa nesta equipe. O pedido fica guardado e só você o vê até alguém entrar.</Note>;
  return <div className={k("stack")}>{state.list.map((person) => { const p = reader(person); return <div key={person.id} className={k("row")}><Av p={p} z={44} /><span className={k("g")}><b className={k("b")}>{p.nome}</b><HqL p={p} x={except && (p.h || 0) < 4 ? except : p.h ? "" : roleName(person) || undefined} /></span><Ic n="eye" s={20} c="mute" /></div>; })}
    {state.more && <p className={k("mute sm")}>E mais pessoas da equipe.</p>}</div>;
}
const FACTS = [
  ["lock", "Seu telefone só aparece se você autorizar", "Vale para cada pedido, separadamente."],
  ["bell", "Avisos discretos", "O título do pedido nunca aparece na tela bloqueada."],
  ["trash", "Você pode excluir quando quiser", "Pedidos concluídos somem sozinhos em 30 dias."],
] as const;
export default function WhoSees({ onClose }: { onClose: () => void }) {
  const state = useReaders("ORACAO", false), pastors = useReaders("ACONSELHAMENTO", true);
  // Quem não está na lista pastoral também não lê aconselhamento.
  const reads = new Set(pastors.list?.map((person) => person.id));
  const list = state.list && pastors.list ? state.list : null;
  return <Sheet t="Quem vê seus pedidos" onClose={onClose}>
    {list && list.length ? <div className={k("stack")}>{list.map((person) => { const p = reader(person); return <div key={person.id} className={k("row")}><Av p={p} z={44} /><span className={k("g")}><b className={k("b")}>{p.nome}</b><HqL p={p} x={reads.has(person.id) ? p.h ? "" : roleName(person) || undefined : "exceto aconselhamento"} /></span><Ic n="eye" s={20} c="mute" /></div>; })}{state.more && <p className={k("mute sm")}>E mais pessoas da equipe.</p>}</div>
      : <ReaderList state={state.failed || pastors.failed ? { list: null, more: false, failed: true } : { ...state, list }} />}
    <div className={k("list")} style={{ marginTop: 16 }}>{FACTS.map(([icon, title, text]) => <div key={title} className={k("item")}><Icn n={icon} /><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{text}</span></span></div>)}</div>
  </Sheet>;
}
