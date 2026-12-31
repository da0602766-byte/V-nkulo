"use client";
import { useEffect, useState } from "react";
import { DURATIONS, isChannelLink, parseService, WEEK, whenLabel, youtubeLink, type LiveConfig, type LiveService } from "../../lib/live-services";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Chips, Empty, Hold, Ic, Icn, Note, Seg, Tag, Tog } from "../ui";
import { Failed, Loading, Section } from "./parts";

const PATH = "/api/pilot/ao-vivo";
const NEW: LiveService = { id: "", titulo: "Culto de domingo", repete: true, dia: 0, data: "", hora: "19:00", duracao: 120, link: "", ativo: true, avisar: true };
const long = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 || ""}`;

/** Horários em que a comunidade transmite, com o link do YouTube e o aviso na hora. */
export default function LiveServices() {
  const [data, setData] = useState<LiveConfig | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [edit, setEdit] = useState<LiveService | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    ask<LiveConfig>(`${PATH}?gestao=1`, { signal: controller.signal, fallback: "Os horários não abriram agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const title = { t: "Cultos ao vivo", s: "A comunidade recebe um aviso quando a transmissão começa." };
  if (!data) return <Section {...title}>{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Carregando os horários" />}</Section>;
  const save = async (body: Record<string, unknown>) => { const next = await ask<LiveConfig>(PATH, { method: "PATCH", body, fallback: "Não foi possível salvar." }); setData(next); return next; };
  const add = () => setEdit({ ...NEW, link: data.itens.find((item) => isChannelLink(item.link))?.link || "", ...(data.itens.length ? { titulo: "" } : {}) });
  return <Section {...title} actions={{ main: <Btn i="plus" onClick={add}>Novo horário</Btn> }}>
    {data.itens.length ? <div className={k("list")}>{[...data.itens].sort((a, b) => Number(a.repete ? 0 : 1) - Number(b.repete ? 0 : 1) || a.dia - b.dia || a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora)).map((item) => <button key={item.id} type="button" className={k("item")} aria-haspopup="dialog" onClick={() => setEdit(item)}><Icn n="play" c={item.ativo ? "v" : ""} /><span className={k("g")}><b className={k("b cut")}>{item.titulo}</b><span className={k("mute sm")}>{whenLabel(item)} · {long(item.duracao)}</span></span>{!item.ativo && <Tag>Desligado</Tag>}<Ic n="next" s={16} c="mute" /></button>)}</div>
      : <Empty i="play" t="Nenhum culto programado" s="Cadastre o dia, o horário e o link do YouTube." />}
    {data.itens.length > 0 && <div className={k("card")} style={{ padding: "4px 16px", marginTop: 16 }}><Tog t="Mostrar na página pública" s="Quem não participa também pode assistir" on={data.publica} go={(publica) => { setData({ ...data, publica }); void save({ publica }).catch((cause) => { setData({ ...data }); sayError(cause); }); }} /></div>}
    <div style={{ marginTop: 14 }}><Note i="bell">O aviso chega no celular de quem ligou as notificações, e o convite para assistir fica no alto da Central.</Note></div>
    {edit && <ServiceSheet start={edit} save={save} onClose={() => setEdit(null)} />}
  </Section>;
}

function ServiceSheet({ start, save, onClose }: { start: LiveService; save: (body: Record<string, unknown>) => Promise<unknown>; onClose: () => void }) {
  const [item, setItem] = useState(start), [tried, setTried] = useState(false), set = (next: Partial<LiveService>) => setItem((current) => ({ ...current, ...next }));
  const checked = parseService(item), problem = "error" in checked ? checked.error : "", link = youtubeLink(item.link);
  return <Sheet full t={start.id ? "Editar horário" : "Novo horário"} onClose={onClose} foot={<Btn i="check" run={async () => {
    if (problem) { setTried(true); return false; }
    await save({ item });
    return () => { onClose(); say({ i: "play", t: start.id ? "Horário atualizado" : "Culto programado", s: "error" in checked ? "" : whenLabel(checked) }); };
  }}>{start.id ? "Salvar" : "Programar culto"}</Btn>}>
    <div className={k("stack")} style={{ gap: 14 }}>
      <label className={k("field")}><span>Nome do culto</span><input maxLength={80} placeholder="Culto da família" value={item.titulo} onChange={(event) => set({ titulo: event.target.value })} /></label>
      <Seg label="Quando acontece" items={["Toda semana", "Uma vez só"]} at={item.repete ? 0 : 1} go={(at) => set({ repete: at === 0 })} />
      {item.repete ? <Chips c="wrapc" label="Dia da semana" at={String(item.dia)} go={(dia) => set({ dia: Number(dia) })} items={WEEK.map((t, id) => ({ id: String(id), t }))} />
        : <label className={k("field")}><span>Data</span><input type="date" value={item.data} onChange={(event) => set({ data: event.target.value })} /></label>}
      <label className={k("field")} style={{ maxWidth: 220 }}><span>Começa às</span><input type="time" value={item.hora} onChange={(event) => set({ hora: event.target.value })} /></label>
      <div><div className={k("lab")} style={{ marginBottom: 8 }}>Duração</div><Chips c="wrapc" label="Duração" at={String(item.duracao)} go={(duracao) => set({ duracao: Number(duracao) })} items={DURATIONS.map((minutes) => ({ id: String(minutes), t: long(minutes) }))} /></div>
      <div><label className={k("field")}><span>Link do YouTube</span><input type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={300} placeholder="youtube.com/@suaigreja" value={item.link} onChange={(event) => set({ link: event.target.value })} /></label>
        <p className={k("mute sm")} style={{ marginTop: 6 }}>{link ? isChannelLink(link) ? "Link do canal: abre sempre a transmissão do momento, sem precisar trocar." : item.repete ? "Este link é de um vídeo só. Para não trocar toda semana, use o endereço do canal." : "Link do vídeo conferido." : "Cole o endereço do canal ou o do vídeo."}</p>
        {link && <a className={k("link")} href={link} target="_blank" rel="noopener noreferrer">Testar o link</a>}</div>
      <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Avisar a comunidade na hora" on={item.avisar} go={(avisar) => set({ avisar })} />{start.id && <Tog t="Horário ligado" s="Desligue nas semanas sem transmissão" on={item.ativo} go={(ativo) => set({ ativo })} />}</div>
      {tried && problem && <p role="alert" className={k("mute sm")} style={{ color: "var(--bad)" }}>{problem}</p>}
      {start.id && <Hold i="trash" onDone={() => { void save({ remover: start.id }).then(() => { onClose(); say({ i: "trash", t: "Horário removido" }); }).catch(sayError); }}>Segure para remover</Hold>}
    </div></Sheet>;
}
