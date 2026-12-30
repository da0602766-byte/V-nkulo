"use client";
import { useState } from "react";
import { ask } from "../api";
import { Av, face, HqM, HqT, type Face } from "../face";
import { accessLabel, AccessSheet } from "../Hier";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { moment } from "../time";
import { Btn, Ic } from "../ui";
import type { Me } from "./model";

/** Mostra só o começo e o fim do telefone: a tela pode estar à vista de outros. */
export const hidePhone = (value?: string | null) => { const digits = String(value || "").replace(/\D/g, ""); return digits.length < 8 ? value || "" : `(${digits.slice(-11, -9) || digits.slice(0, 2)}) ${digits.length > 10 ? "9" : ""}••••-${digits.slice(-4)}`; };
export const meFace = (me: Me): Face => face({ nome: me.nome, foto_perfil: me.foto_perfil, titulo_oficial: me.titulo_oficial, papel: me.papel, usuario_id: me.id });

/** Quem sou nesta comunidade: título, acessos, contatos e vínculos. */
export function MeCard({ me, keys, onAccess, onEdit }: { me: Me; keys: string[]; onAccess: () => void; onEdit: () => void }) {
  const person = meFace(me), since = moment(me.na_comunidade_desde), birth = moment(me.data_nascimento), known = (date: Date) => !Number.isNaN(date.getTime());
  const rows: [string, string][] = [["Telefone", hidePhone(me.telefone) || "Não informado"], ["Nascimento", known(birth) ? birth.toLocaleDateString("pt-BR", { day: "numeric", month: "long" }) : "Não informado"], ...(me.endereco ? [["Endereço", me.endereco] as [string, string]] : []), ["Célula", me.celula_vinculada || "Nenhuma"], ["Ministérios", me.ministerio || "Nenhum"]];
  return <><div className={k("hero-p")}><Av p={person} z={84} /><h2>{person.nome}</h2><HqT p={person} />{known(since) && <p className={k("mute")} style={{ marginTop: 6 }}>{person.h ? "Na comunidade" : "Membro"} desde {since.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</p>}</div>
    <button type="button" className={k("hqhe")} aria-haspopup="dialog" onClick={onAccess}><span className={k("hqst")}><HqM h={person.h || 0} z={30} /></span><span className={k("g")}><b className={k("b")}>Seus acessos</b><span className={k("mute sm")} style={{ display: "block" }}>{keys.slice(0, 2).map(accessLabel).join(", ") || "O essencial da comunidade"}</span></span><Ic n="next" s={17} c="mute" /></button>
    <dl className={k("kv")}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div style={{ marginTop: 18 }}><Btn c="s w" i="edit" onClick={onEdit}>Editar meus contatos</Btn></div>
    <p className={k("mute sm")} style={{ marginTop: 12 }}>Célula e ministérios são atualizados pelos responsáveis de cada área.</p></>;
}

/** Telefone, nascimento e endereço: o que a própria pessoa mantém em dia. */
export function ContactSheet({ me, onSaved, onClose, onBack }: { me: Me; onSaved: (change: Partial<Me>) => void; onClose: () => void; onBack?: () => void }) {
  const [phone, setPhone] = useState(me.telefone || ""), [birth, setBirth] = useState(me.data_nascimento || ""), [home, setHome] = useState(me.endereco || "");
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const changed = phone !== (me.telefone || "") || birth !== (me.data_nascimento || "") || home !== (me.endereco || "");
  return <Sheet t="Meus contatos" onClose={onClose} onBack={onBack} foot={<Btn disabled={!changed} run={async () => {
    const result = await ask<{ profile?: Partial<Me> }>("/api/pilot/pessoas/perfil", { method: "PATCH", body: { telefone: phone, dataNascimento: birth, endereco: home, ministerio: me.ministerio || "" }, fallback: "Não foi possível atualizar o perfil." });
    return () => { onSaved(result.profile || { telefone: phone, data_nascimento: birth, endereco: home }); (onBack || onClose)(); say({ i: "check", t: "Contatos atualizados" }); };
  }}>Salvar</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>Telefone</span><input type="tel" autoComplete="tel" maxLength={30} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="(19) 90000-0000" /></label>
    <label className={k("field")}><span>Data de nascimento</span><input type="date" autoComplete="bday" max={today} value={birth} onChange={(event) => setBirth(event.target.value)} /></label>
    <label className={k("field")}><span>Endereço</span><input autoComplete="street-address" maxLength={180} value={home} onChange={(event) => setHome(event.target.value)} /></label>
  </div></Sheet>;
}

/** Perfil próprio completo, com as folhas de acessos e de contatos. */
export default function MyProfile({ me, keys, onSaved }: { me: Me; keys: string[]; onSaved: (change: Partial<Me>) => void }) {
  const [open, setOpen] = useState<"" | "access" | "edit">("");
  return <><MeCard me={me} keys={keys} onAccess={() => setOpen("access")} onEdit={() => setOpen("edit")} />
    {open === "access" && <AccessSheet mine p={meFace(me)} keys={keys} onClose={() => setOpen("")} />}
    {open === "edit" && <ContactSheet me={me} onSaved={onSaved} onClose={() => setOpen("")} />}</>;
}
