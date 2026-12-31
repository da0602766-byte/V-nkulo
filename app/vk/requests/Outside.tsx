"use client";
import { useEffect, useState } from "react";
import { ask } from "../api";
import ShareSheet, { copyText, Qr } from "../central/Share";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { Btn, Empty, Hold, Note, Tog, Wait } from "../ui";

type State = { link: { path: string; ativo: boolean; publica: boolean; recebidos: number } | null; canEdit: boolean };
const PATH = "/api/pilot/solicitacoes/link";

/** Link e QR Code para quem não é da comunidade pedir oração ou visita. */
export default function OutsideSheet({ communityName, onClose }: { communityName: string; onClose: () => void }) {
  const [state, setState] = useState<State | null>(null), [failure, setFailure] = useState(""), [view, setView] = useState<"" | "enviar" | "trocar">("");
  useEffect(() => { let live = true; ask<State>(PATH, { fallback: "Não foi possível abrir o link agora." }).then((next) => { if (live) setState(next); }).catch((error: Error) => { if (live) setFailure(error.message); }); return () => { live = false; }; }, []);
  const save = async (body: Record<string, boolean>) => { const next = await ask<State>(PATH, { body, fallback: "Não foi possível salvar." }); setState(next); return next; };
  const link = state?.link, url = link ? `${window.location.origin}${link.path}` : "";
  const print = async () => {
    const image = await (await import("qrcode")).toDataURL(url, { width: 1200, margin: 2, errorCorrectionLevel: "M" }), anchor = document.createElement("a");
    anchor.href = image; anchor.download = "qr-code-pedidos-de-oracao.png"; anchor.click();
    say({ i: "dl", t: "QR Code salvo", s: "Pronto para imprimir ou pôr no telão" });
  };
  if (view === "enviar" && link) return <ShareSheet t="Pedidos de oração e visita" url={url} message={`Precisa de oração ou de uma visita? A comunidade ${communityName} quer cuidar de você. Não precisa de cadastro.`} note="Qualquer pessoa com o link pode enviar um pedido. Só a equipe de cuidado lê." canChat onClose={() => setView("")} />;
  if (view === "trocar") return <Sheet t="Trocar o link?" stepKey="trocar" onBack={() => setView("")} onClose={onClose} foot={<><Btn c="s" onClick={() => setView("")}>Manter</Btn><Hold i="swap" onDone={() => { setView(""); void save({ novo: true }).then(() => say({ i: "check", t: "Link novo pronto", s: "O antigo parou de funcionar" })); }}>Segure para trocar</Hold></>}><p>O link e os QR Codes já impressos param de funcionar. Use quando estiverem chegando pedidos indevidos.</p></Sheet>;
  return <Sheet t="Pedidos de fora" stepKey="link" onClose={onClose} foot={link?.ativo ? <><Btn c="s" i="dl" run={print}>Salvar QR</Btn><Btn i="share" onClick={() => setView("enviar")}>Enviar link</Btn></>
    : state?.canEdit ? <Btn i="link" run={async () => { await save(link ? { ativo: true } : { novo: true }); say({ i: "check", t: "Link ligado", s: "Agora é só compartilhar" }); }}>{link ? "Ligar de novo" : "Criar link"}</Btn> : undefined}>
    {failure ? <Empty i="alert" t="Não deu para carregar" s={failure} /> : !state ? <Wait label="Abrindo o link" rows={2} /> : <>
      <p className={k("mute")}>Quem não participa da comunidade pede oração ou agenda uma visita, sem cadastro. O pedido chega nesta fila.</p>
      {link?.ativo ? <div style={{ display: "grid", justifyItems: "center", gap: 12, margin: "18px 0" }}><Qr value={url} label="QR Code para pedir oração ou visita" /><button type="button" className={k("link")} onClick={() => void copyText(url)}>Copiar link</button>{link.recebidos > 0 && <span className={k("mute sm")}>{link.recebidos === 1 ? "1 pedido recebido" : `${link.recebidos} pedidos recebidos`}</span>}</div>
        : <div style={{ margin: "16px 0" }}><Note i="link">{link ? "O link está desligado e não recebe pedidos." : state.canEdit ? "Crie o link para começar a receber." : "A gestão ainda não criou o link."}</Note></div>}
      {link?.ativo && state.canEdit && <><Tog t="Mostrar na página pública" s="Quem visita a página da comunidade vê o botão" on={link.publica} go={(publica) => { void save({ publica }); }} /><Tog t="Receber pedidos de fora" on={link.ativo} go={(ativo) => { void save({ ativo }); }} />
        <button type="button" className={k("link")} style={{ marginTop: 10 }} onClick={() => setView("trocar")}>Trocar o link</button></>}</>}
  </Sheet>;
}
