"use client";
import { useState } from "react";
import { first } from "../face";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { Btn, Item, Note, Opt } from "../ui";
import type { Person } from "./model";

type Blocker = { label: string; detail: string; href: string };
const ACTIONS = [
  ["REMOVE_COMMUNITY", "Remover desta comunidade", "A conta continua existindo."],
  ["DEACTIVATE_ACCOUNT", "Desativar a conta inteira", "A pessoa deixa de entrar no Vínkulo."],
  ["DELETE_ACCOUNT", "Excluir conta e vínculos", "Definitivo. Não dá para desfazer."],
] as const;

/** Remover pede a palavra escrita e o servidor confere de novo quem pode. */
export default function RemoveSheet({ person, canDeleteGlobal, onLater, onRemoved, onClose }: { person: Person; canDeleteGlobal: boolean; onLater: () => () => void; onRemoved: () => void; onClose: () => void }) {
  const [action, setAction] = useState<string>("REMOVE_COMMUNITY");
  const [word, setWord] = useState("");
  const [issue, setIssue] = useState<{ text: string; blockers: Blocker[] } | null>(null);
  const name = first(person.nome);
  async function remove() {
    if (action === "REMOVE_COMMUNITY") {
      const undo = onLater();
      return () => { onClose(); say({ i: "trash", t: `${person.nome} saiu da comunidade`, s: "A ação fica registrada", l: "Desfazer", f: undo, d: 5000 }); };
    }
    setIssue(null);
    const response = await fetch("/api/pilot/pessoas", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ membershipId: person.membership_id, action }) });
    const result = await response.json().catch(() => ({})) as { error?: string; message?: string; blockers?: Blocker[] };
    if (!response.ok) {
      if (result.blockers?.length) setIssue({ text: result.error || "A ação precisa de atenção.", blockers: result.blockers });
      throw new Error(result.error || "Não foi possível concluir.");
    }
    return () => { onRemoved(); onClose(); say({ i: "trash", t: action === "DELETE_ACCOUNT" ? "Conta excluída" : "Conta desativada", s: person.nome }); };
  }
  return <Sheet t={`Remover ${name}?`} onClose={onClose} foot={<><Btn c="s" onClick={onClose}>Cancelar</Btn><Btn c="bad" disabled={word.trim().toUpperCase() !== "REMOVER"} run={remove}>Remover</Btn></>}>
    <div className={k("stack")}><p className={k("mute")}>{name} sai desta comunidade, das equipes e das escalas. Históricos protegidos continuam preservados.</p>
      {canDeleteGlobal && <div className={k("stack")} role="radiogroup" aria-label="O que fazer">{ACTIONS.map(([id, label, detail]) => <Opt key={id} on={action === id} go={() => setAction(id)}><span className={k("g")}><b className={k("b")}>{label}</b><span className={k("mute sm")} style={{ display: "block" }}>{detail}</span></span></Opt>)}</div>}
      {issue && <><Note i="alert" c="bad">{issue.text}</Note><div className={k("list")}>{issue.blockers.map((item) => <Item key={`${item.label}-${item.href}`} i="next" t={item.label} s={item.detail} href={item.href} />)}</div></>}
      <label className={k("field")}><span>Digite REMOVER para confirmar</span><input value={word} autoComplete="off" autoCapitalize="characters" onChange={(event) => setWord(event.target.value)} /></label></div>
  </Sheet>;
}
