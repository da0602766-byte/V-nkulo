"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import type { VisitorListEntry } from "../../lib/visitor-list-directory";
import { k } from "../k";
import Sub from "./Sub";
import { sayError } from "../say";
import { Block, Btn, Empty, Head, Ic, Item, Note, Tag, Wait } from "../ui";
import { api } from "./data";
import { plain } from "./model";

/** De quem é a lista aberta, e as outras que a pessoa pode abrir. */
export default function Lists({ communityId, name, shared, personal, at, onBack, onShared, onPersonal }: { communityId: number; name: string; shared: boolean; personal: boolean; at: "shared" | "personal"; onBack: () => void; onShared: () => void; onPersonal: () => void }) {
  const [lists, setLists] = useState<VisitorListEntry[] | null>(null), [error, setError] = useState(""), [opening, setOpening] = useState(""), [term, setTerm] = useState("");
  const working = useRef(false), turn = useRef(0);
  const refresh = useCallback(async () => { const id = ++turn.current; try { const result = await api<{ lists: VisitorListEntry[] }>("/api/pilot/visitantes/listas"); if (id === turn.current) { setLists(result.lists); setError(""); } } catch (cause) { if (id === turn.current) { setLists([]); setError((cause as Error).message); } } }, []);
  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0), again = () => { if (document.visibilityState === "visible" && !working.current) void refresh(); }, timer = window.setInterval(again, 60000);
    window.addEventListener("focus", again);
    return () => { window.clearTimeout(first); window.clearInterval(timer); window.removeEventListener("focus", again); turn.current += 1; };
  }, [refresh]);
  async function open(entry: VisitorListEntry) {
    if (working.current) return;
    working.current = true; setOpening(entry.id);
    try {
      // O acesso pode ter acabado enquanto a tela estava aberta.
      const current = await api<{ lists: VisitorListEntry[] }>("/api/pilot/visitantes/listas"); setLists(current.lists);
      if (!current.lists.some((item) => item.id === entry.id)) throw new Error("Este acesso não está mais disponível. Fale com quem compartilhou.");
      if (entry.communityId === communityId) { onShared(); return; }
      await api("/api/pilot/comunidade-ativa", "POST", { comunidadeId: entry.communityId }); navigateDocument(entry.href);
    } catch (cause) { sayError(cause); } finally { working.current = false; setOpening(""); }
  }
  const received = (lists || []).filter((item) => !item.own), shown = received.filter((item) => plain([item.title, item.ownerName, item.sharedByName, item.communityName].join(" ")).includes(plain(term.trim())));
  const here = <Tag c="v">Aberta</Tag>;
  return <Sub title="Listas" back={onBack}><Head t="Listas de visitantes" s="Cada lista guarda os próprios cadastros." /><div className={k("narrow")}>
    <div className={k("list")}>{shared && <Item i="people" ic={at === "shared" ? "v" : ""} t={name} s="Lista da comunidade" end={at === "shared" ? here : undefined} onClick={onShared} />}{personal && <Item i="lock" ic={at === "personal" ? "v" : ""} t="Minha lista pessoal" s="Só você vê" end={at === "personal" ? here : undefined} onClick={onPersonal} />}</div>
    <Block t="Compartilhadas com você" link={<button type="button" className={k("link")} onClick={() => void refresh()}>Atualizar</button>}>
      {(received.length > 4 || term) && <label className={k("search")}><Ic n="search" /><input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Lista ou responsável" aria-label="Buscar lista" /></label>}
      {error ? <Empty i="alert" t="Não abriu agora" s={error}><Btn c="s sml" onClick={() => void refresh()}>Tentar de novo</Btn></Empty> : !lists ? <Wait label="Conferindo seus acessos" rows={2} />
        : shown.length ? <div className={k("list")}>{shown.map((item) => <Item key={item.id} i="share" t={item.title} s={[item.access === "EDIT" ? "Pode ver e editar" : "Só ver", item.sharedByName && item.sharedByName !== item.ownerName ? `compartilhada por ${item.sharedByName}` : ""].filter(Boolean).join(" · ")} end={opening === item.id ? <span className={k("mute sm")}>Abrindo…</span> : undefined} onClick={() => void open(item)} />)}</div>
          : <Note i="share">{term ? "Nenhuma lista com essa busca." : "Quando alguém compartilhar uma lista com você, ela aparece aqui."}</Note>}</Block>
  </div></Sub>;
}
