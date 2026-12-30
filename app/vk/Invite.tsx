"use client";
import { useCallback, useEffect, useState } from "react";
import { Qr, copyText } from "./central/Share";
import { k } from "./k";
import { say, sayError } from "./say";
import Sheet from "./Sheet";
import { Btn, Chips, Ic } from "./ui";

type Row = { id: number; email: string; status: string; papel: string; expira_em: string };
const ROLE: Record<string, string> = { MEMBRO: "Membro", LIDER: "Liderança", ADMIN_COMUNIDADE: "Administração" };
async function call<T>(method: string, body?: unknown) {
  const response = await fetch("/api/pilot/convites", { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir o convite.");
  return data;
}

/** Convite pessoal: o e-mail define quem entra, o QR Code é só o caminho. */
export default function InviteSheet({ canPromote, onClose }: { canPromote: boolean; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [papel, setPapel] = useState("MEMBRO");
  const [link, setLink] = useState("");
  const [created, setCreated] = useState(0);
  const [now, setNow] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const load = useCallback(() => call<{ invites?: Row[] }>("GET").then((data) => { setRows(data.invites || []); setNow(Date.now()); }).catch(() => undefined), []);
  useEffect(() => { void load(); }, [load]);
  const pending = rows.filter((row) => row.status === "PENDENTE" && Date.parse(row.expira_em) > now);
  const revoke = async (id: number) => {
    await call("PATCH", { id });
    setRows((current) => current.map((row) => row.id === id ? { ...row, status: "REVOGADO" } : row));
    say({ i: "lock", t: "Convite revogado", s: "O link não abre mais" });
  };
  if (link) return <Sheet t="Convidar pessoas" onClose={onClose} onBack={() => setLink("")} stepKey="link" foot={<>
    <Btn c="s fix" run={async () => { await revoke(created); return () => { setLink(""); }; }}>Revogar</Btn>
    <Btn i="share" onClick={() => void copyText(link, "Convite copiado", "Envie para a pessoa convidada")}>Copiar convite</Btn></>}>
    <div style={{ display: "grid", justifyItems: "center", gap: 16, textAlign: "center" }}><Qr value={link} label="QR Code do convite" />
      <p className={k("mute")} style={{ maxWidth: "32ch" }}>Aponte a câmera para entrar na comunidade. O convite vale por 7 dias, só para o e-mail informado, e pode ser revogado.</p></div>
  </Sheet>;
  return <Sheet t="Convidar pessoas" onClose={onClose} stepKey="novo" foot={<Btn i="plus" disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} run={async () => {
    const data = await call<{ id?: number; inviteUrl?: string }>("POST", { email: email.trim(), papel, horas: 168 });
    await load();
    if (!data.inviteUrl) throw new Error("O convite foi criado, mas o link não voltou. Revogue e crie outro.");
    return () => { setCreated(Number(data.id) || 0); setLink(data.inviteUrl!); setEmail(""); };
  }}>Criar convite</Btn>}>
    <div className={k("stack")}>
      <label className={k("field")}><span>E-mail de quem vai entrar</span><input type="email" inputMode="email" autoComplete="off" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nome@exemplo.com" /></label>
      {canPromote && <div><div className={k("lab")} style={{ marginBottom: 8 }}>Como a pessoa entra</div><Chips label="Como a pessoa entra" at={papel} go={setPapel} items={Object.entries(ROLE).map(([id, t]) => ({ id, t }))} /></div>}
    </div>
    {pending.length > 0 && <div style={{ marginTop: 22 }}><h3>Convites abertos</h3><div className={k("list")}>{pending.map((row) => <div key={row.id} className={k("item")}><span className={k("icn")}><Ic n="send" /></span><span className={k("g")}><b className={k("b cut")}>{row.email}</b><span className={k("mute sm")}>{ROLE[row.papel] || row.papel} · até {new Date(row.expira_em).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}</span></span>
      <Btn c="s sml" run={() => revoke(row.id).catch((error) => { sayError(error); return false as const; })}>Revogar</Btn></div>)}</div></div>}
  </Sheet>;
}
