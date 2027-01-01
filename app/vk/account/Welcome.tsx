"use client";
import { useEffect, useState } from "react";
import type { IntroductionState, PromotionNotice } from "../../lib/recepcao";
import { ask, isAbort } from "../api";
import { first, HqM, METALS } from "../face";
import { ACCESS_ICON, accessLabel } from "../Hier";
import { k } from "../k";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Icn, Tag } from "../ui";
import type { TourData } from "../../lib/welcome-tour";
import { sayError } from "../say";
import { DriveChoice, readStorage, type StorageData } from "./Drive";
import Tour from "./Tour";

const LATER = "vk-arquivos-depois";
/** Abre de novo a apresentação, a pedido da pessoa. */
export const OPEN_INTRO = "vinkulo:open-introduction";

// Um aviso que não conseguiu ser marcado volta no próximo acesso.
// Preferimos isso a bloquear a entrada da pessoa na comunidade.
const mark = (body: Record<string, unknown>) => { void ask("/api/pilot/recepcao", { body }).catch(() => undefined); };

/** Boas-vindas em uma folha só: promoção, apresentação e onde guardar arquivos. */
export default function Welcome({ promocao, introducao, communityName, userName, level }: { promocao: PromotionNotice | null; introducao: IntroductionState; communityName: string; userName: string; level: number }) {
  const [notice, setNotice] = useState(promocao), [intro, setIntro] = useState(introducao);
  const [storage, setStorage] = useState<StorageData | null>(null), [ready, setReady] = useState(false), [tour, setTour] = useState<TourData | null>(null), [asked, setAsked] = useState(false);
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
    const reopen = () => { void ask<TourData>("/api/pilot/recepcao?passeio=rever", { signal: controller.signal, fallback: "A apresentação não abriu agora." }).then((data) => { setAsked(true); setTour(data); }).catch((cause) => { if (!isAbort(cause)) sayError(cause); }); };
    window.addEventListener(OPEN_INTRO, reopen);
    return () => { controller.abort(); window.removeEventListener(OPEN_INTRO, reopen); };
  }, []);
  // Quem acabou de entrar conhece a comunidade. Se ela ainda está sendo montada, a apresentação fica para depois.
  const fresh = ready && !notice && (!intro.plataforma || !intro.comunidade);
  useEffect(() => {
    if (!fresh) return;
    const controller = new AbortController();
    ask<TourData & { pronto?: false }>("/api/pilot/recepcao?passeio=1", { signal: controller.signal }).then((data) => { if (data.pronto === false) setIntro({ plataforma: true, comunidade: true }); else setTour(data); }).catch((cause) => { if (!isAbort(cause)) setIntro({ plataforma: true, comunidade: true }); });
    return () => controller.abort();
  }, [fresh]);
  const party = ready && notice ? notice.id : 0;
  useEffect(() => { if (party) snd("entrar"); }, [party]);
  if (tour) return <Tour data={tour} name={userName} onClose={({ pulada, etapa }) => {
    if (!asked) for (const tipo of ["PLATAFORMA", "COMUNIDADE"] as const) if (!intro[tipo === "PLATAFORMA" ? "plataforma" : "comunidade"]) mark({ acao: "MARCAR_INTRODUCAO", tipo, pulada, etapa });
    setIntro({ plataforma: true, comunidade: true }); setAsked(false); setTour(null);
  }} />;
  if (!ready) return null;

  if (notice) {
    const h = notice.nivel ?? level, close = () => { mark({ acao: "MARCAR_PROMOCAO_VISTA", id: notice.id }); setNotice(null); };
    const from = notice.promovidoPorNome ? `${first(notice.promovidoPorNome)} confirmou sua nova função` : "A liderança confirmou sua nova função";
    return <Sheet full t="" label={`Você agora é ${notice.titulo}`} onClose={close} foot={<Btn i="check" onClick={close}>Começar</Btn>}>
      <div className={k("hqfs")} data-h={h}><div className={k("hqfm")}><i /><HqM h={h} z={132} c="br" /></div><h1>Você agora é {notice.titulo.replace(` · ${communityName}`, "")}</h1>
        <p className={k("mute")} style={{ marginTop: 8 }}>{notice.nivel && METALS[h] ? `Seu nome aparece com o ${METALS[h]!.toLowerCase()} em toda a comunidade.` : `${from}${notice.escopo === "MINISTERIO" && notice.contexto ? ` no ministério ${notice.contexto}` : ""}.`}</p>
        {notice.destaques.length > 0 && <div className={k("list")} style={{ textAlign: "left", marginTop: 16 }}>{notice.destaques.map((item) => <div key={item} className={k("item ln2")}><Icn n={notice.nivel === null ? "check" : ACCESS_ICON[item] || "check"} s={19} c="v" /><b className={k("b g")}>{notice.nivel === null ? item : accessLabel(item)}</b><Tag c="ok">Novo</Tag></div>)}</div>}</div></Sheet>;
  }

  // A apresentação vem antes da pergunta sobre arquivos.
  if (fresh || !storage) return null;
  const later = () => { try { sessionStorage.setItem(LATER, "1"); } catch { /* pergunta no próximo acesso */ } setStorage(null); };
  return <Sheet t="Onde guardar suas fotos e arquivos?" onClose={later} foot={<Btn c="s" onClick={later}>Decidir depois</Btn>}>
    <div className={k("stack")} style={{ gap: 12 }}><p style={{ color: "var(--ink2)" }}>No Google Drive, eles acompanham você em outros aparelhos. Aqui, ficam só neste celular. Dá para mudar em Meu perfil e conta.</p>
      <DriveChoice available={storage.googleAvailable} connected={Boolean(storage.google?.connected)} onDone={() => setStorage(null)} />
      <p className={k("mute sm")}>Arquivos guardados só no aparelho podem ser perdidos ao limpar os dados do aplicativo ou trocar de celular.</p></div></Sheet>;
}
