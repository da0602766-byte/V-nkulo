"use client";
import { useCallback, useState } from "react";
import { k } from "../k";
import { leave, useParam, visit } from "../nav";
import Page from "../page";
import { say } from "../say";
import Sheet from "../Sheet";
import { Btn, Seg, Wait } from "../ui";
import Book from "./Book";
import GateDesk, { type Area } from "./Gate";
import { LOOK, useStage, type Look } from "./Map";
import More, { AREA_TITLE, Report } from "./More";
import { useBooking, useGate, usePlan } from "./store";

const isArea = (value: string | null): value is Area => Boolean(value && value in AREA_TITLE);
const GONE = { aba: null, relatorio: null, loja: null };

/**
 * Estacionamento: reservar a própria vaga e, para quem trabalha na portaria,
 * operar entradas, saídas e reservas. O endereço diz qual tela está aberta.
 */
export default function Parking({ operates, reports }: { operates: boolean; reports: boolean }) {
  const tab = useParam("aba"), report = Number(useParam("relatorio")) || 0, shop = useParam("loja") === "retorno", wanted = Number(useParam("evento")) || 0;
  const area: Area | null = !operates ? null : shop ? "mapa" : isArea(tab) ? tab : null;
  // Quem está de plantão agora cai direto na operação; os outros, na reserva.
  const [duty, setDuty] = useState<boolean | null>(null), asking = operates && !tab && !area && !report && duty === null;
  const working = operates && !report && (tab === "operacao" || Boolean(area) || (!tab && duty === true));
  const gate = useGate(working || asking, reports);
  if (asking && (gate.lot || gate.error)) setDuty(Boolean(gate.lot?.operator.escala));
  const booking = useBooking(!working && !asking && !report, (item) => say({ snd: "vaga", i: "car", t: `Vaga ${item.vaga_codigo} confirmada`, s: "Seu código já está liberado", l: "Ver", f: () => visit({ ...GONE, view: "estacionamento", aba: "reservar" }, "fade") }), wanted);
  const [look, setView] = useState<Look>(LOOK);
  const setLook = useCallback((next: Partial<Look>) => setView((was) => ({ ...was, ...next })), []);
  const stage = useStage(), sectors = working ? gate.sectors : booking.sectors, { plan, reload } = usePlan(sectors, !report && !asking && (!area || area === "mapa"));
  const [dirty, setDirty] = useState(false), [asked, setAsked] = useState(false);

  if (report > 0 && reports) return <Page title="Relatório de plantão" back={() => leave({ relatorio: null, aba: "relatorios" })}><Report key={report} id={report} /></Page>;
  const back = () => { setDirty(false); setAsked(false); void reload(); leave({ ...GONE, aba: "operacao" }); };
  if (area) return <><More area={area} gate={gate} reports={reports} onLock={setDirty} onBack={() => dirty ? setAsked(true) : back()} />
    {asked && <Sheet pop t="Sair sem salvar?" onClose={() => setAsked(false)} foot={<><Btn c="s" onClick={() => setAsked(false)}>Continuar editando</Btn><Btn c="bad" onClick={back}>Descartar</Btn></>}><p className={k("mute")}>O rascunho do mapa ainda não foi salvo. O mapa publicado continua como está.</p></Sheet>}</>;
  return <Page title="Estacionamento">
    {operates && <div style={{ maxWidth: 420, margin: "8px 0 4px" }}><Seg label="Escolher visão" items={["Reservar", "Operação"]} at={working ? 1 : 0} go={(index) => { setLook({ full: false }); visit({ ...GONE, aba: index ? "operacao" : "reservar" }, "none", true); }} /></div>}
    {asking ? <Wait label="Carregando o estacionamento" /> : working ? <GateDesk gate={gate} plan={plan} stage={stage} look={look} setLook={setLook} reports={reports} /> : <Book booking={booking} plan={plan} stage={stage} look={look} setLook={setLook} />}
  </Page>;
}
