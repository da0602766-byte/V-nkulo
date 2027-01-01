"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { navigateDocument } from "../../lib/document-navigation";
import type { Repertoire } from "../../lib/schedule-reading";
import { ask } from "../api";
import { Av, first } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say } from "../say";
import Sheet from "../Sheet";
import { SignupFrame } from "../signup/parts";
import { snd } from "../sound";
import { Btn, Ic, Icn, Note, Opt, Seg, Tag, Wait } from "../ui";
import { Dial, useArrival, useServerNow } from "./Count";
import { Hall, Times, type House } from "./hall";
import Songs, { hasSongs } from "./Songs";

export type AccessStatus = "PENDENTE" | "AGUARDANDO_HORARIO" | "ATIVO" | "EXPIRADO" | "CANCELADO" | "NEGADO";
type Candidate = { voluntarioId: number; usuarioId: number; nome: string; funcao: string; fotoPerfil: string | null };
export type Snapshot = {
  status: AccessStatus; serverNow: number; authenticated: boolean; userMatches: boolean; communityMatches: boolean; beneficiaryName: string; assignmentStatus: string; replacementCandidates: Candidate[];
  iniciaEm: string; terminaEm: string;
  /** Só chega para a própria pessoa, enquanto ela continua na escala. */
  ensaio: { ministerio: string; funcao: string; local: string; foto: string; repertorio: Repertoire } | null;
};
type Reply = "CONFIRMADA" | "INDISPONIVEL" | "SUBSTITUICAO_SOLICITADA";
const HELP: [AppIconName, string, string][] = [["lock", "Quem pode usar este link?", "Só a pessoa indicada, com a própria conta. Encaminhar o link não abre nada para os outros."], ["clock", "Preciso ficar com a tela aberta?", "Não. Volte pelo mesmo link quando quiser. Se ficar aqui, a tela muda sozinha na hora certa."], ["music", "Quando vejo o repertório?", "Assim que você entra com a sua conta, mesmo antes de o acesso abrir."]];
const ENDED: Partial<Record<AccessStatus, [string, string]>> = {
  EXPIRADO: ["O horário terminou", "Se ainda precisar consultar a escala, peça um novo link à liderança."],
  CANCELADO: ["Este acesso foi cancelado", "A liderança encerrou o link ou você não está mais nesta escala."],
  NEGADO: ["Este acesso não foi liberado", "Fale com a liderança do ministério se achar que é um engano."],
};

/** Acesso temporário de uma pessoa: contagem, resposta da escala e repertório para ensaiar antes. */
export default function Personal({ token, house, scheduleTitle, resourceLabel, createdAt, initial, parking }: { token: string; house: House; scheduleTitle: string; resourceLabel: string; createdAt: string; initial: Snapshot; parking: boolean }) {
  const [snapshot, setSnapshot] = useState(initial), [verificationState, setVerificationState] = useState<"checking" | "verified" | "failed">("checking"), [refusing, setRefusing] = useState(false), [opened, setOpened] = useState(false);
  const now = useServerNow(snapshot.serverNow), from = Date.parse(snapshot.iniciaEm), to = Date.parse(snapshot.terminaEm), address = `/api/acesso-temporario/${token}`, alive = useRef(true), last = useRef(initial.status);
  const refresh = useCallback(async () => {
    try {
      const result = await ask<Snapshot>(address, { fallback: "Falha ao validar o acesso." });
      if (!alive.current) return;
      if (last.current === "AGUARDANDO_HORARIO" && result.status === "ATIVO") { setOpened(true); snd("entrar"); buzz([10, 50, 18]); }
      last.current = result.status;
      setSnapshot(result); setVerificationState("verified");
    } catch { if (alive.current) setVerificationState("failed"); }
  }, [address]);
  // Perto da hora confere a cada 5 segundos; longe dela, mais devagar.
  const near = snapshot.status === "ATIVO" || from - now < 120_000;
  useEffect(() => {
    alive.current = true;
    const look = () => { if (document.visibilityState === "visible") void refresh(); };
    look();
    const timer = window.setInterval(look, near ? 5_000 : 20_000);
    document.addEventListener("visibilitychange", look);
    return () => { alive.current = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [refresh, near]);
  useArrival(now, snapshot.status === "ATIVO" ? to : from, () => void refresh());

  const respond = async (status: Reply, substitutoVoluntarioId?: number) => {
    const result = await ask<{ assignmentStatus: string; mayEnter: boolean }>(address, { body: { action: "RESPONDER_ESCALA", status, substitutoVoluntarioId }, fallback: "Não foi possível registrar sua resposta." });
    return () => {
      setSnapshot((current) => ({ ...current, assignmentStatus: result.assignmentStatus, ...(result.mayEnter ? {} : { status: "CANCELADO" as const, ensaio: null }) })); setRefusing(false); snd("ok");
      say(result.mayEnter ? { i: "check", t: "Presença confirmada", s: "A liderança já recebeu o aviso" } : { i: "swap", t: "Substituição enviada", s: "A outra pessoa vai confirmar" });
    };
  };
  const activate = async () => { const result = await ask<{ destination: string }>(address, { method: "POST", fallback: "Não foi possível abrir o acesso." }); return () => navigateDocument(result.destination); };

  const verified = verificationState === "verified", waiting = snapshot.status === "AGUARDANDO_HORARIO", live = snapshot.status === "ATIVO", usable = waiting || live, ended = ENDED[snapshot.status];
  const mine = snapshot.authenticated && snapshot.userMatches && snapshot.communityMatches, person = snapshot.beneficiaryName, study = snapshot.ensaio;
  const needsReply = verified && usable && mine && snapshot.assignmentStatus === "PENDENTE", confirmed = snapshot.assignmentStatus === "CONFIRMADA";
  const canActivate = verificationState === "verified" && snapshot.status === "ATIVO" && mine && confirmed;
  const replied = snapshot.assignmentStatus === "INDISPONIVEL" || snapshot.assignmentStatus === "SUBSTITUICAO_SOLICITADA";
  const title = replied && verified ? "Sua resposta foi enviada" : ended ? ended[0] : scheduleTitle;
  const detail = replied && verified ? "A liderança recebeu o aviso. Este link não abre mais a escala." : ended ? ended[1] : snapshot.status === "PENDENTE" ? "A liderança ainda precisa liberar este acesso." : study ? [study.ministerio, study.funcao && `sua função: ${study.funcao}`].filter(Boolean).join(" · ") : resourceLabel;

  const dial = <Dial now={now} from={live ? from : Date.parse(createdAt)} to={live ? to : from} tone={live ? "on" : usable ? "" : "off"} label={live ? "Aberto por mais" : waiting ? from > now ? "Abre em" : "Abrindo" : { PENDENTE: "Aguardando", CANCELADO: "Cancelado", NEGADO: "Não liberado", EXPIRADO: "Encerrado" }[snapshot.status as "PENDENTE"]} />;
  const foot = !verified ? <Btn disabled>{verificationState === "failed" ? "Sem conexão" : "Conferindo"}</Btn>
    : !usable ? <Btn c="s" i="home" onClick={() => navigateDocument("/")}>Ir para tela inicial</Btn>
      : !snapshot.authenticated ? <Btn i="in" onClick={() => navigateDocument(`/login?returnTo=${encodeURIComponent(`/acesso/${token}`)}`)}>Entrar como {first(person)}</Btn>
        : !mine ? <Btn c="s" i="home" onClick={() => navigateDocument("/")}>Ir para tela inicial</Btn>
          : needsReply ? <><Btn c="s" onClick={() => setRefusing(true)}>Não posso</Btn><Btn i="check" aria-label="Confirmar presença" run={() => respond("CONFIRMADA")}>Confirmar</Btn></>
            : canActivate ? <Btn i={parking ? "car" : "right"} run={activate}>{parking ? "Abrir o estacionamento" : "Abrir a escala"}</Btn>
              : <Btn c="s" i="home" onClick={() => navigateDocument("/")}>Ir para tela inicial</Btn>;

  return <SignupFrame stage="acesso" left={<Hall house={house}>{dial}</Hall>} caption={live ? "Acesso aberto" : waiting ? "A tela se abre sozinha na hora certa" : ""} about="Sobre este acesso" items={HELP} home="/" live={opened ? "abriu" : ""} foot={foot}>
    <h1 tabIndex={-1} style={{ overflowWrap: "anywhere" }}>{title}</h1><p className={k("mute")} style={{ margin: "6px 0 16px" }}>{detail}</p>
    {usable && <Times a="Abre" b="Fecha" from={snapshot.iniciaEm} to={snapshot.terminaEm} />}
    <div className={k("acp")}><Av p={{ id: 0, nome: person, foto: study?.foto || "" }} z={44} /><span className={k("g")}><small>Acesso pessoal para</small><b>{person}</b></span>
      {verified && usable && (mine ? confirmed ? <Tag c="ok">Confirmado</Tag> : <Tag c="warn">Falta confirmar</Tag> : null)}</div>
    {verificationState === "failed" && <Note i="alert" c="bad">Não conseguimos confirmar sua autorização. Nada foi liberado. Confira a conexão, a tela tenta de novo sozinha.</Note>}
    {verified && usable && snapshot.authenticated && !snapshot.userMatches && <Note i="alert" c="bad">Você entrou com outra conta. Este link só abre com a conta de {first(person)}.</Note>}
    {verified && usable && snapshot.userMatches && !snapshot.communityMatches && <Note i="alert" c="bad">Sua conta não faz mais parte desta comunidade.</Note>}
    {needsReply && <Note i="flag">Você poderá participar? Sua resposta vai direto para a liderança do ministério.</Note>}
    {study?.local && usable && <p className={k("acl")}><Ic n="pin" s={18} />{study.local}</p>}
    {usable && (!parking || hasSongs(study?.repertorio)) && <section className={k("acr")} aria-label="Repertório"><header><h2>Repertório</h2>{study && study.repertorio.musicas.length > 0 && <span className={k("mute sm")}>{study.repertorio.musicas.length} {study.repertorio.musicas.length === 1 ? "música" : "músicas"}</span>}</header>
      {verificationState === "checking" ? <><Wait label="O acesso só será liberado após a confirmação do servidor" rows={2} /></>
        : study ? hasSongs(study.repertorio) ? <Songs data={study.repertorio} /> : <p className={k("mute")}>A equipe ainda não publicou as músicas. Elas aparecem aqui.</p>
          : <div className={k("acx")}><Icn n="lock" s={20} /><span>{snapshot.authenticated ? "Só a pessoa indicada vê as músicas." : "Entre com a sua conta para ver as músicas e ensaiar antes."}</span></div>}</section>}
    <p className={k("mute xs")} style={{ margin: "18px 0 6px" }}>Este acesso não muda a sua função nem abre outras áreas.</p>
    {refusing && <Refuse list={snapshot.replacementCandidates} send={respond} onClose={() => setRefusing(false)} />}
  </SignupFrame>;
}

/** Não poder servir pede alguém no lugar: a equipe nunca fica com a vaga vazia sem saber. */
function Refuse({ list, send, onClose }: { list: Candidate[]; send: (status: Reply, id?: number) => Promise<() => void>; onClose: () => void }) {
  const [kind, setKind] = useState(0), [chosen, setChosen] = useState(0);
  return <Sheet t="Quem pode ficar no seu lugar?" onClose={onClose} foot={list.length ? <Btn i="swap" disabled={!chosen} run={() => send(kind ? "SUBSTITUICAO_SOLICITADA" : "INDISPONIVEL", chosen)}>Enviar para essa pessoa</Btn> : <Btn c="s" onClick={onClose}>Entendi</Btn>}>
    {list.length ? <><Seg label="Motivo" items={["Não posso ir", "Quero trocar"]} at={kind} go={setKind} /><p className={k("mute")} style={{ margin: "12px 0" }}>A pessoa recebe a escala e confirma. A liderança é avisada.</p>
      <div className={k("stack")} role="radiogroup" aria-label="Quem vai no seu lugar">{list.map((item) => <Opt key={item.voluntarioId} on={chosen === item.voluntarioId} go={() => setChosen(item.voluntarioId)}><Av p={{ id: item.usuarioId, nome: item.nome, foto: item.fotoPerfil || "" }} z={40} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{item.nome}</b><span className={k("mute sm")}>{item.funcao}</span></span></Opt>)}</div></>
      : <Note i="info">Não há outra pessoa livre neste ministério agora. Fale com a liderança para combinar.</Note>}</Sheet>;
}
