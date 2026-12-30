"use client";
import { useEffect, useState } from "react";
import { k } from "../k";
import { say } from "../say";
import { clock } from "../time";
import { Block, Hold, Tag, Wait } from "../ui";
import { Maquette, type Look, type Stage } from "./Map";
import type { Reservation } from "./model";
import type { Plan } from "./plan";
import type { Booking } from "./store";

const HEAD: Record<string, [title: string, text: string, tag: string, colors: [string, string]]> = {
  PENDENTE: ["Quase lá", "A gestão está conferindo sua reserva.", "Aguardando aprovação", ["#3B2C0D", "#FFCF7A"]],
  CONFIRMADA: ["Vaga confirmada", "Mostre este código na entrada.", "Confirmada", ["#123D2A", "#7BE7B4"]],
  CHECKIN: ["Você já chegou", "Seu veículo está registrado na vaga.", "No local", ["#2E1A66", "#CDB8FF"]],
};

/** Bilhete da vaga: o que mostrar na portaria e por onde ir. */
export default function Ticket({ item, when, booking, plan, stage, look, setLook, onGone }: {
  item: Reservation; when: string; booking: Booking; plan: Plan; stage: Stage; look: Look; setLook: (change: Partial<Look>) => void; onGone: () => void;
}) {
  const [title, text, tag, [back, ink]] = HEAD[item.status] || HEAD.PENDENTE, code = item.codigo || "";
  async function copy() {
    try { await navigator.clipboard.writeText(code); say({ i: "check", t: "Código copiado" }); }
    catch { say({ i: "info", t: "Não deu para copiar", s: "Mostre o QR Code na entrada" }); }
  }
  async function cancel() {
    try { await booking.cancel(item.id); say({ i: "car", t: "Reserva cancelada", s: `A vaga ${item.vaga_codigo} foi liberada` }); onGone(); }
    catch (error) { say({ i: "alert", snd: "erro", t: (error as Error).message }); }
  }
  return <>
    <div className={k("pagehead")}><h1>{title}</h1><p>{text}</p></div>
    <div className={k("kt")}><div><div className={k("tick")}>
      <div className={k("a")}><div className={k("row between")}><Tag style={{ background: back, color: ink }}>{tag}</Tag><span className={k("plate")} style={{ borderColor: "#4A4459" }}>{item.placa_veiculo}</span></div>
        <div className={k("row between")} style={{ marginTop: 22, alignItems: "flex-end" }}><div><span className={k("sm")} style={{ color: "#B2ACC2" }}>Vaga</span><b className={k("d")} style={{ fontSize: item.vaga_codigo.length > 5 ? 34 : 54, display: "block", lineHeight: 1 }}>{item.vaga_codigo}</b></div>
          <div style={{ textAlign: "right" }}><b className={k("b")}>{when}</b><span style={{ display: "block", color: "#B2ACC2" }}>{item.evento_titulo}</span></div></div></div>
      <div className={k("bq")}>{item.status === "CONFIRMADA" && code ? <><Code value={code} /><button type="button" className={k("b codigo")} onClick={() => void copy()} aria-label="Copiar o código da reserva">{code.replace(/^VK-/, "").match(/.{1,4}/g)?.join(" ")}</button></>
        : item.status === "CHECKIN" ? <p>Entrada registrada às {clock(item.checkin_em)}. Na saída, avise a equipe.</p>
        : <><div className={k("track")} style={{ width: "100%", "--bg3": "#E7E5EC" } as React.CSSProperties}><i className={k("on")} /><i className={k("now")} /><i /></div><p>Costuma levar poucos minutos.</p></>}</div></div>
      {item.status !== "CHECKIN" && <div style={{ marginTop: 14 }}><Hold c="bad w" onDone={() => void cancel()}>Segure para cancelar a reserva</Hold></div>}</div>
      <div><Block t="Caminho até a vaga">{look.view === 0 && stage.engine !== null && plan.bays.some((bay) => bay.id === item.vaga_id)
        ? <Maquette mode={2} stage={stage} plan={plan} sectors={booking.sectors} look={look} setLook={setLook} sel={item.vaga_id} onPick={() => undefined} />
        : <p className={k("mute")}>Entre pela portaria e siga até {/^setor /i.test(item.setor_nome) ? `o ${item.setor_nome.toLocaleLowerCase("pt-BR").replace(/\S+$/, (word) => word.toLocaleUpperCase("pt-BR"))}` : item.setor_nome}, vaga {item.vaga_codigo}.</p>}</Block></div></div>
  </>;
}
/** O QR Code nasce no aparelho: o código da reserva não sai do Vínkulo. */
function Code({ value }: { value: string }) {
  const [source, setSource] = useState("");
  useEffect(() => {
    let live = true;
    void import("qrcode").then(({ default: QR }) => QR.toDataURL(`VINKULO:PARKING:${value}`, { errorCorrectionLevel: "M", margin: 1, width: 352, color: { dark: "#0E0B16ff", light: "#ffffffff" } })).then((image) => { if (live) setSource(image); }).catch(() => undefined);
    return () => { live = false; };
  }, [value]);
  // eslint-disable-next-line @next/next/no-img-element -- imagem gerada no aparelho, sem endereço para otimizar.
  return source ? <img src={source} alt="QR Code da reserva" width={176} height={176} /> : <div style={{ width: 176, height: 176 }}><Wait label="Gerando o QR Code" rows={2} /></div>;
}
