"use client";

import { type FormEvent, useRef, useState } from "react";
import AppIcon from "./AppIcon";
import Sheet from "./Sheet";
import type { Person } from "../lib/people-look";

type RemovalBlocker = { label: string; detail: string; href: string };
const ACTIONS = [
  ["REMOVE_COMMUNITY", "Remover desta comunidade", "Sai das equipes e das escalas. A conta continua existindo."],
  ["DEACTIVATE_ACCOUNT", "Desativar a conta inteira", "A pessoa deixa de entrar no Vínkulo."],
  ["DELETE_ACCOUNT", "Excluir conta e vínculos", "Definitivo. Não dá para desfazer."],
] as const;

/** Remover pede a palavra escrita e o servidor confere de novo quem pode. */
export default function PersonRemoval({ person, canDeleteGlobal, onRemoved, onClose }: {
  person: Person; canDeleteGlobal: boolean; onRemoved: (message: string) => void; onClose: () => void;
}) {
  const [action, setAction] = useState<string>("REMOVE_COMMUNITY");
  const [removeConfirmation, setRemoveConfirmation] = useState("");
  const [removalIssue, setRemovalIssue] = useState<{ message: string; blockers: RemovalBlocker[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const working = useRef(false);

  async function removePerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working.current || removeConfirmation !== "REMOVER") return;
    working.current = true; setSaving(true); setError(""); setRemovalIssue(null);
    try {
      const response = await fetch("/api/pilot/pessoas", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipId: person.membership_id, action }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; message?: string; blockers?: RemovalBlocker[] };
      if (!response.ok) {
        if (result.blockers?.length) { setRemovalIssue({ message: result.error || "A ação precisa de atenção.", blockers: result.blockers }); return; }
        throw new Error(result.error || "Não foi possível concluir.");
      }
      onRemoved(result.message || `${person.nome} saiu da comunidade. A ação ficou registrada.`);
    } catch (cause) { setError((cause as Error).message); }
    finally { working.current = false; setSaving(false); }
  }

  return (
    <Sheet title="Remover da comunidade" busy={saving} onClose={onClose}>
      <form onSubmit={removePerson}>
        <div className="v-sheet-body rq-body">
          <p><strong>{person.nome}</strong> perde o acesso. Históricos e registros protegidos continuam guardados.</p>
          {canDeleteGlobal && <div className="rq-options tight" role="group" aria-label="O que fazer">
            {ACTIONS.map(([value, label, detail]) => <button key={value} type="button" className="rq-option pp-choice" aria-pressed={action === value} disabled={saving} onClick={() => setAction(value)}>
              <span><b>{label}</b><small>{detail}</small></span><i className="rq-radio" /></button>)}
          </div>}
          {removalIssue && <div className="people-removal-guidance" role="alert">
            <strong>Não foi possível excluir definitivamente</strong>
            <p>{removalIssue.message}</p>
            <div>{removalIssue.blockers.map((blocker) => <a href={blocker.href} key={`${blocker.label}-${blocker.href}`}><span>{blocker.label}</span><small>{blocker.detail}</small><b>Ir para o local</b></a>)}</div>
          </div>}
          <label className="v-field">Digite REMOVER para confirmar
            <input name="confirmation" required pattern="REMOVER" title="Digite REMOVER para confirmar" autoComplete="off" autoCapitalize="characters"
              value={removeConfirmation} onChange={(event) => setRemoveConfirmation(event.target.value.toUpperCase())} />
          </label>
          {error && <p className="v-note bad" role="alert"><AppIcon name="alert" size={20} /><span>{error}</span></p>}
        </div>
        <footer className="v-sheet-foot">
          <button type="button" className="v-btn" disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="submit" className="v-btn rq-danger" disabled={saving || removeConfirmation !== "REMOVER"}>{saving ? "Processando…" : "Remover"}</button>
        </footer>
      </form>
    </Sheet>
  );
}
