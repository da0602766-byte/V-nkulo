"use client";
import { useEffect, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import type { IntroductionState, PromotionNotice } from "../../lib/recepcao";
import { ask } from "../api";
import { first, HqM, METALS } from "../face";
import { ACCESS_ICON, accessLabel } from "../Hier";
import { k } from "../k";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Icn, Tag } from "../ui";
import { DriveChoice, readStorage, type StorageData } from "./Drive";

type Line = [AppIconName, string, string];
type Step = { id: string; kind?: "PLATAFORMA" | "COMUNIDADE"; t: string; s: string; lines: Line[] };
const LATER = "vk-arquivos-depois";
/** Abre de novo a apresentação, a pedido da pessoa. */
export const OPEN_INTRO = "vinkulo:open-introduction";

function steps(user: string, community: string, platform: boolean, place: boolean): Step[] {
  return [
    ...(platform ? [
      { id: "p1", kind: "PLATAFORMA", t: `Oi, ${first(user)}! Que bom ter você aqui`, s: "O Vínkulo reúne as rotinas da sua comunidade em um lugar só.", lines: [["home", "Uma casa por comunidade", "Cada uma tem seu espaço, com dados separados das outras."], ["lock", "Você vê o que é seu", "O que aparece depende do seu vínculo e das suas permissões."]] },
      { id: "p2", kind: "PLATAFORMA", t: "Tudo o que a comunidade faz, reunido", s: "São os espaços do seu dia a dia.", lines: [["mega", "Mural", "Avisos e novidades da liderança em ordem."], ["cal", "Calendário", "Eventos, escalas e confirmações de presença."], ["flag", "Ministérios", "Equipes que você pode conhecer e participar."], ["chat", "Mensagens", "Canal direto com a liderança e com a equipe."]] },
      { id: "p3", kind: "PLATAFORMA", t: "Seu perfil, do seu jeito", s: "Com ele completo, a liderança encontra e escala você com contexto.", lines: [["people", "Complete seu perfil", "Foto, telefone e disponibilidade ajudam na hora de montar escalas."], ["info", "Precisa de ajuda?", "Você pode rever esta apresentação em Meu perfil e conta."]] },
    ] as Step[] : []),
    ...(place ? [
      { id: "c1", kind: "COMUNIDADE", t: `Você faz parte de ${community}`, s: "Um resumo rápido de como as coisas funcionam por aqui.", lines: [["mega", "Mural da comunidade", "Avisos e novidades da liderança, em ordem cronológica."], ["cal", "Eventos e escalas", "Confirme presença e veja onde você está escalado."], ["hands", "Fale com a liderança", "Canal direto para dúvidas e pedidos de oração."]] },
      { id: "c2", kind: "COMUNIDADE", t: "Seu lugar aqui começa pelas pessoas", s: "Participar de um ministério é a forma mais rápida de se conectar.", lines: [["flag", "Peça para entrar em um ministério", "A liderança recebe seu pedido e responde por aqui mesmo."], ["check", "Confirme suas escalas", "Confirme ou avise que não pode, com um toque."], ["bell", "Fique por dentro", "Ative as notificações para não perder avisos importantes."], ["medalha", "Cresça junto", "Se você assumir uma liderança, avisamos por aqui com destaque."]] },
    ] as Step[] : []),
  ];
}

// Um aviso que não conseguiu ser marcado volta no próximo acesso.
// Preferimos isso a bloquear a entrada da pessoa na comunidade.
const mark = (body: Record<string, unknown>) => { void ask("/api/pilot/recepcao", { body }).catch(() => undefined); };

/** Boas-vindas em uma folha só: promoção, apresentação e onde guardar arquivos. */
export default function Welcome({ promocao, introducao, communityName, userName, level }: { promocao: PromotionNotice | null; introducao: IntroductionState; communityName: string; userName: string; level: number }) {
  const [notice, setNotice] = useState(promocao), [intro, setIntro] = useState(introducao), [again, setAgain] = useState(false);
  const [storage, setStorage] = useState<StorageData | null>(null), [ready, setReady] = useState(false), [at, setAt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let later = false;
    try { later = sessionStorage.getItem(LATER) === "1"; } catch { /* sem armazenamento, pergunta de novo */ }
    const start = performance.now();
    // Uma tela de cada vez: se a recepção do dia está aberta, espera a pessoa sair dela.
    const show = () => { if (controller.signal.aborted) return; if (document.querySelector(".vk-ola")) window.setTimeout(show, 600); else setReady(true); };
    // Deixa a tela entrar antes de subir a folha por cima dela.
    void readStorage(controller.signal).then((data) => { if (!later && data.needsOnboarding) setStorage(data); }).catch(() => undefined)
      .finally(() => { if (!controller.signal.aborted) window.setTimeout(show, Math.max(0, 900 - (performance.now() - start))); });
    const reopen = () => { setAt(0); setAgain(true); };
    window.addEventListener(OPEN_INTRO, reopen);
    return () => { controller.abort(); window.removeEventListener(OPEN_INTRO, reopen); };
  }, []);
  const party = ready && notice ? notice.id : 0;
  useEffect(() => { if (party) snd("entrar"); }, [party]);
  if (!ready && !again) return null;

  if (notice && !again) {
    const h = notice.nivel ?? level, close = () => { mark({ acao: "MARCAR_PROMOCAO_VISTA", id: notice.id }); setNotice(null); };
    const from = notice.promovidoPorNome ? `${first(notice.promovidoPorNome)} confirmou sua nova função` : "A liderança confirmou sua nova função";
    return <Sheet full t="" label={`Você agora é ${notice.titulo}`} onClose={close} foot={<Btn i="check" onClick={close}>Começar</Btn>}>
      <div className={k("hqfs")} data-h={h}><div className={k("hqfm")}><i /><HqM h={h} z={132} c="br" /></div><h1>Você agora é {notice.titulo.replace(` · ${communityName}`, "")}</h1>
        <p className={k("mute")} style={{ marginTop: 8 }}>{notice.nivel && METALS[h] ? `Seu nome aparece com o ${METALS[h]!.toLowerCase()} em toda a comunidade.` : `${from}${notice.escopo === "MINISTERIO" && notice.contexto ? ` no ministério ${notice.contexto}` : ""}.`}</p>
        {notice.destaques.length > 0 && <div className={k("list")} style={{ textAlign: "left", marginTop: 16 }}>{notice.destaques.map((item) => <div key={item} className={k("item ln2")}><Icn n={notice.nivel === null ? "check" : ACCESS_ICON[item] || "check"} s={19} c="v" /><b className={k("b g")}>{notice.nivel === null ? item : accessLabel(item)}</b><Tag c="ok">Novo</Tag></div>)}</div>}</div></Sheet>;
  }

  const list = again ? steps(userName, communityName, true, true) : steps(userName, communityName, !intro.plataforma, !intro.comunidade), total = list.length + (!again && storage ? 1 : 0);
  if (!total) return null;
  const step = list[at], last = at >= total - 1;
  const finish = (skipped: boolean) => {
    if (again) { setAgain(false); setAt(0); return; }
    // Cada apresentação é marcada à parte: a da comunidade volta em outra igreja.
    for (const kind of ["PLATAFORMA", "COMUNIDADE"] as const) {
      const own = list.filter((item) => item.kind === kind);
      if (own.length) mark({ acao: "MARCAR_INTRODUCAO", tipo: kind, pulada: skipped, etapa: Math.max(1, own.filter((item) => list.indexOf(item) <= at).length) });
    }
    setIntro({ plataforma: true, comunidade: true }); setAt(0);
  };
  const later = () => { try { sessionStorage.setItem(LATER, "1"); } catch { /* pergunta no próximo acesso */ } setStorage(null); setAt(0); };
  if (!step && storage) return <Sheet t="Onde guardar suas fotos e arquivos?" onClose={later} step={at} steps={total > 1 ? total : undefined} stepKey="arquivos" foot={<Btn c="s" onClick={later}>Decidir depois</Btn>}>
    <div className={k("stack")} style={{ gap: 12 }}><p style={{ color: "var(--ink2)" }}>No Google Drive, eles acompanham você em outros aparelhos. Aqui, ficam só neste celular. Dá para mudar em Meu perfil e conta.</p>
      <DriveChoice available={storage.googleAvailable} connected={Boolean(storage.google?.connected)} onDone={() => { setStorage(null); setAt(0); }} />
      <p className={k("mute sm")}>Arquivos guardados só no aparelho podem ser perdidos ao limpar os dados do aplicativo ou trocar de celular.</p></div></Sheet>;
  if (!step) return null;
  const next = () => { snd("toque"); if (at < list.length - 1) setAt(at + 1); else finish(false); };
  return <Sheet t={step.t} onClose={() => finish(true)} onBack={at ? () => setAt(at - 1) : undefined} step={at} steps={total} stepKey={step.id}
    foot={<>{!last && <Btn c="s" onClick={() => finish(true)}>Pular</Btn>}<Btn i={last ? "check" : undefined} onClick={next}>{last ? again ? "Entendi" : "Começar a usar" : "Continuar"}</Btn></>}>
    <p style={{ color: "var(--ink2)", marginBottom: 10 }}>{step.s}</p>
    <div className={k("list rvl")}>{step.lines.map(([icon, title, text]) => <div key={title} className={k("item ln2")}><Icn n={icon} c="v" /><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{text}</span></span></div>)}</div></Sheet>;
}
