"use client";
import { useEffect, useState } from "react";
import AppIcon from "./AppIcon";
import HierarchyTag from "./HierarchyTag";
import SafeImage from "./SafeImage";
import Sheet from "./Sheet";
import type { RequestReader, RequestType } from "../lib/request-look";

export function RequestAvatar({ name, photo, size = 44 }: { name: string; photo?: string; size?: number }) {
  return <span className="rq-av" style={{ width: size, height: size }} aria-hidden="true">
    {photo ? <SafeImage loading="lazy" fallbackName={name} fallbackKind="avatar" src={photo} alt="" /> : name.trim().slice(0, 1).toUpperCase()}
  </span>;
}

// Sem título oficial, o servidor manda o papel; aqui ele vira palavra de gente.
const ROLE_TITLES: Record<string, string> = { ADMIN_COMUNIDADE: "Administração", SUPERADMIN: "Administração", LIDER: "Líder", MEMBRO: "" };

/** Lista real de quem lê, pedida ao servidor antes de enviar. */
export function useRequestReaders(type: RequestType, pastoral: boolean, active = true) {
  const key = `${type}:${pastoral ? 1 : 0}`;
  const [state, setState] = useState<{ key: string; readers: RequestReader[] | null; more: boolean; failed: boolean }>({ key: "", readers: null, more: false, failed: false });
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    fetch(`/api/pilot/solicitacoes?leitores=${type}${pastoral ? "&alcance=PASTORAL" : ""}`, { cache: "no-store", signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data: { leitores?: RequestReader[]; mais?: boolean }) => { if (!controller.signal.aborted) setState({ key, readers: data.leitores || [], more: Boolean(data.mais), failed: false }); })
      .catch(() => { if (!controller.signal.aborted) setState({ key, readers: null, more: false, failed: true }); });
    return () => controller.abort();
  }, [active, key, pastoral, type]);
  return state.key === key ? state : { readers: null, more: false, failed: false };
}

export function RequestReaderList({ readers, more, failed }: { readers: RequestReader[] | null; more: boolean; failed: boolean }) {
  if (failed) return <p className="v-note warn"><AppIcon name="info" size={20} /><span>Não deu para carregar os nomes agora. O pedido continua indo só para quem você escolheu.</span></p>;
  if (!readers) return <div className="rq-readers" aria-label="Carregando quem vai ler">{[0, 1, 2].map((item) => <span key={item} className="rq-ghost" />)}</div>;
  if (!readers.length) return <p className="v-note"><AppIcon name="info" size={20} /><span>Ainda não há outra pessoa nesta equipe. O pedido fica guardado e só você o vê até alguém entrar.</span></p>;
  return <ul className="rq-readers">
    {readers.map((person) => <li key={person.id}><RequestAvatar name={person.nome} photo={person.foto} size={42} />
      <span><b>{person.nome}</b><HierarchyTag title={ROLE_TITLES[person.titulo] ?? person.titulo} /></span><AppIcon name="eye" size={19} /></li>)}
    {more && <li className="rq-more">E mais pessoas da equipe</li>}
  </ul>;
}

const FACTS = [
  { icon: "lock", title: "Seu telefone só aparece se você autorizar", text: "Vale para cada pedido, separadamente." },
  { icon: "bell", title: "Avisos discretos", text: "O assunto do pedido nunca aparece na tela bloqueada." },
  { icon: "trash", title: "Você pode excluir quando quiser", text: "Pedidos concluídos saem sozinhos depois de 30 dias." },
] as const;

export default function WhoReadsRequests({ onClose }: { onClose: () => void }) {
  const state = useRequestReaders("ORACAO", false);
  return <Sheet title="Quem lê seus pedidos" onClose={onClose}>
    <div className="v-sheet-body rq-body">
      <p>Estas pessoas recebem pedidos de oração e visita. Aconselhamento vai só para os pastores, a menos que você escolha outra pessoa.</p>
      <RequestReaderList {...state} />
      <ul className="rq-facts">{FACTS.map((fact) => <li key={fact.title}><span className="rq-icon"><AppIcon name={fact.icon} size={21} /></span><span><b>{fact.title}</b><small>{fact.text}</small></span></li>)}</ul>
    </div>
  </Sheet>;
}
