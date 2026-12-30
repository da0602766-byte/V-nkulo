"use client";
import { useState } from "react";
import { CHAT_EMOJIS } from "../../lib/chat-emojis";
import { k } from "../k";
import Sheet from "../Sheet";
import { Chips, Empty, Ic } from "../ui";
import { plain } from "./model";

const GROUPS = ["Expressões", "Gestos", "Afeto", "Vida"] as const;
type Group = (typeof GROUPS)[number];
/** Todos os emojis, por assunto ou pelo nome. O toque escreve no campo. */
export default function EmojiSheet({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const [group, setGroup] = useState<Group>("Expressões"), [q, setQ] = useState("");
  const term = plain(q.trim()), items = CHAT_EMOJIS.filter((item) => term ? plain(item.label).includes(term) : item.category === group);
  return <Sheet t="Emojis" onClose={onClose}>
    <label className={k("search")} style={{ marginBottom: 12 }}><Ic n="search" /><input type="search" placeholder="Buscar emoji" aria-label="Buscar emoji" value={q} onChange={(event) => setQ(event.target.value)} /></label>
    {!term && <Chips items={GROUPS.map((id) => ({ id, t: id }))} at={group} go={setGroup} label="Assunto" />}
    {items.length ? <div className={k("emos")}>{items.map((item) => <button key={item.id} type="button" title={item.label} aria-label={item.label} onClick={() => onPick(item.emoji)}>{item.emoji}</button>)}</div> : <Empty i="search" t="Nenhum emoji" s="Tente outra palavra." />}
  </Sheet>;
}
