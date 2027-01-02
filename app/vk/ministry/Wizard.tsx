"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { compareLoad, weeklyDates } from "../../lib/ministry-recurrence";
import { mergeScheduleResourceLinks } from "../../lib/schedule-resources";
import { ask } from "../api";
import { ministryLook } from "../central/art";
import { Av, face, first } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say, type Say } from "../say";
import PlaceField from "../Place";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { hour } from "../Trip";
import { cap, moment } from "../time";
import { Btn, Chips, Count, Empty, Ic, Icn, Note, Opt, Seg, Tag, Tog, Wait } from "../ui";
import { DAYS, hourText, localInput, month, plural, suggestedSteps, type Link, type Ministry, type Schedule, type Volunteer } from "./model";
import { TeamDuties, type Duty } from "./Schedule";
import CheckSongs from "./CheckSongs";
import SongFinder from "./SongFinder";
import SongLine, { SongPick } from "./SongLine";
import { MAX_LINKS } from "./songs";
import type { Store } from "./store";

export type Start = { ministry?: number; from?: Schedule };
type Meeting = { id: number; titulo: string; inicia_em: string; termina_em: string; local: string; status?: string };
type Task = { id: string; tarefa: string; person: number };
type Model = { id: number; nome: string; itens: { tarefa: string; voluntarioId: string }[]; versao: number };
type Draft = {
  ministry: number; event: number; title: string; date: string; from: string; to: string; arrive: string; place: string; repeat: number; times: number;
  people: Record<number, string>; teams: Duty[]; lead: number; tasks: Task[]; songs: string[]; /** Links das músicas achadas pela busca. */ found: Link[]; notes: string;
  use: { chk: boolean; rep: boolean; fio: boolean; lem: boolean }; later: number; publishAt: string;
};
const two = (value: number) => String(value).padStart(2, "0");
const dayKey = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const clockOf = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;
const shift = (time: string, hours: number) => { const [hourValue, minutes] = time.split(":").map(Number); return `${two(Math.max(0, Math.min(23, hourValue + hours)))}:${two(minutes || 0)}`; };
const longDate = (date: string) => { const value = new Date(`${date}T12:00:00`); return Number.isNaN(value.getTime()) ? "" : cap(value.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace("-feira", "")); };
const TITLES = ["Para qual ministério?", "Encontro", "Equipe", "Preparação", "Revisar"], REPEAT = ["Não", "Toda semana", "15 em 15 dias"];

/** Nova escala em cinco passos, com o que a equipe já usou na última. */
export default function Wizard({ store, plans, start, now, everyMinistry, onClose, onDone }: {
  store: Store; plans: Ministry[]; start: Start; now: number; everyMinistry: boolean; onClose: () => void; onDone: (created: { id: number; ministry: number; say: Say } | null) => void;
}) {
  const last = (id: number, fits: (item: Schedule) => boolean = (item) => item.designacoes.length > 0) => store.schedules.filter((item) => item.ministerio_id === id && item.status !== "CANCELADA" && fits(item)).sort((left, right) => moment(right.inicia_em).getTime() - moment(left.inicia_em).getTime())[0];
  const blank = (id: number): Omit<Draft, "event" | "title" | "date" | "from" | "to" | "arrive" | "place" | "repeat" | "times" | "later" | "publishAt"> => {
    const ministry = plans.find((item) => item.id === id), copied = start.from?.ministerio_id === id ? start.from : undefined, previous = copied || last(id, (item) => (store.checks || []).some((check) => check.escala_id === item.id)), tasks = (store.checks || []).filter((item) => item.escala_id === previous?.id);
    const songs = (copied || last(id, (item) => item.repertorio.length > 0))?.repertorio || [];
    const lead = ministry?.voluntarios.find((item) => item.usuario_id === ministry.responsavel_usuario_id) || ministry?.voluntarios.find((item) => item.papel === "LIDER");
    return { ministry: id, people: {}, teams: [], lead: lead?.usuario_id || 0, notes: start.from?.observacoes || "", songs, found: [],
      tasks: tasks.map((item) => ({ id: crypto.randomUUID(), tarefa: item.tarefa, person: previous?.designacoes.find((person) => person.id === item.designacao_id)?.voluntario_id || 0 })),
      use: { chk: tasks.length > 0, rep: songs.length > 0, fio: !ministry || Boolean(ministry.fio_habilitado) || !ministry.fio_etapas.length || Boolean(copied?.fio_etapas.length), lem: true } };
  };
  const [draft, setDraft] = useState<Draft>(() => {
    const id = plans.find((item) => item.id === start.ministry)?.id || (plans.length === 1 ? plans[0].id : 0), from = start.from;
    const base: Draft = { ...blank(id), event: 0, title: "", date: dayKey(new Date(now || Date.now())), from: "18:00", to: "20:00", arrive: "17:00", place: "", repeat: 0, times: 4, later: 0, publishAt: `${dayKey(new Date((now || Date.now()) + 86400000))}T09:00` };
    if (!from) return base;
    const begin = moment(from.inicia_em), end = moment(from.termina_em), ministry = plans.find((item) => item.id === id);
    do { begin.setDate(begin.getDate() + 7); } while (begin.getTime() < (now || Date.now()));
    const members = new Set(ministry?.voluntarios.map((item) => item.id));
    return { ...base, event: -1, title: from.titulo, date: dayKey(begin), from: clockOf(begin), to: clockOf(end), arrive: from.modelo_snapshot?.chegada || shift(clockOf(begin), -1), place: from.local,
      people: Object.fromEntries(from.designacoes.filter((item) => members.has(item.voluntario_id)).map((item) => [item.voluntario_id, item.funcao])), lead: from.responsavel_usuario_id || base.lead,
      teams: from.equipes.map((item) => ({ equipeId: item.equipe_id, funcao: item.funcao, pontoEncontro: item.ponto_encontro, horarioEncontro: item.horario_encontro })) };
  });
  const [step, setStep] = useState(draft.ministry ? 2 : 1), [detail, setDetail] = useState(""), [events, setEvents] = useState<Meeting[] | null>(null), [query, setQuery] = useState(""), [filled, setFilled] = useState(!start.from), [skipped, setSkipped] = useState(0), [okSongs, setOkSongs] = useState<string[]>([]);
  const set = (value: Partial<Draft> | ((current: Draft) => Partial<Draft>)) => setDraft((current) => ({ ...current, ...(typeof value === "function" ? value(current) : value) }));
  const ministry = plans.find((item) => item.id === draft.ministry), look = ministryLook(ministry?.categoria), worship = ministry?.categoria === "LOUVOR";
  const ready = store.checks !== null;
  const { load, loadTeams } = store;
  const [teams, setTeams] = useState<Store["teams"]>([]);

  useEffect(() => { if (ready) return; const timer = window.setTimeout(() => void load(["resources"]), 0); return () => window.clearTimeout(timer); }, [load, ready]);
  // O checklist da última escala chega depois quando ninguém abriu o ministério antes.
  if (ready && !filled) { setFilled(true); const base = blank(draft.ministry); set({ tasks: base.tasks, use: { ...draft.use, chk: base.use.chk } }); }
  useEffect(() => {
    if (!draft.ministry) return;
    let active = true;
    const timer = window.setTimeout(() => void loadTeams(draft.ministry).then((list) => { if (active) setTeams(list); }).catch(() => { if (active) setTeams([]); }), 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [draft.ministry, loadTeams]);
  useEffect(() => {
    const controller = new AbortController(), timer = window.setTimeout(() => {
      void ask<{ eventos?: Meeting[] }>("/api/pilot/eventos", { signal: controller.signal, fallback: "" }).then((data) => (data.eventos || []).filter((item) => moment(item.inicia_em).getTime() > Date.now() && item.status !== "CANCELADO")
        .sort((left, right) => moment(left.inicia_em).getTime() - moment(right.inicia_em).getTime()).slice(0, 3)).catch(() => [] as Meeting[]).then((list) => {
        if (controller.signal.aborted) return;
        setEvents(list);
        setDraft((current) => current.event !== 0 ? current : list.length ? { ...current, ...fromEvent(list[0]) } : { ...current, event: -1 });
      });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, []);

  const every = draft.repeat === 2 ? 2 : 1, count = draft.repeat ? draft.times : 1;
  const windows = useMemo(() => {
    const begin = `${draft.date}T${draft.from}`, finish = new Date(`${draft.date}T${draft.to}`);
    if (Number.isNaN(finish.getTime()) || !draft.from || !draft.to) return [];
    if (finish.getTime() <= new Date(begin).getTime()) finish.setDate(finish.getDate() + 1);
    return weeklyDates(begin, localInput(finish), count, every).slice(skipped);
  }, [count, draft.date, draft.from, draft.to, every, skipped]);
  const people = useMemo(() => (ministry?.voluntarios || []).map((person) => {
    let clash = "";
    for (const item of store.schedules) {
      if (["CANCELADA", "ENCERRADA", "RASCUNHO"].includes(item.status) || !item.designacoes.some((other) => other.usuario_id === person.usuario_id && ["PENDENTE", "CONFIRMADA"].includes(other.status))) continue;
      const from = moment(item.inicia_em).getTime(), to = moment(item.termina_em).getTime();
      if (windows.some((period) => Date.parse(period.iniciaEm) < to && Date.parse(period.terminaEm) > from)) { clash = `Já está em ${item.ministerio_nome} às ${hour(moment(item.inicia_em))}`; break; }
    }
    const full = person.escalas_ativas + Math.max(1, windows.length) > person.limite_escalas, day = windows[0] ? DAYS[new Date(windows[0].iniciaEm).getDay()][0] : "";
    const usual = !person.dias_disponiveis.length || person.dias_disponiveis.includes(day);
    return { person, block: clash || (full ? "Chegou ao limite de escalas" : ""), usual };
  }).sort((left, right) => Number(right.person.papel === "LIDER") - Number(left.person.papel === "LIDER") || left.person.nome.localeCompare(right.person.nome, "pt-BR")), [ministry, store.schedules, windows]);
  const roles = useMemo(() => [...new Set([...(ministry?.voluntarios || []).map((item) => item.funcao), ...store.schedules.filter((item) => item.ministerio_id === draft.ministry).flatMap((item) => item.designacoes.map((person) => person.funcao))].map((name) => name?.trim()).filter(Boolean))], [draft.ministry, ministry, store.schedules]);
  const picked = people.filter(({ person }) => person.id in draft.people), blocked = picked.filter((item) => item.block);
  const songs = store.library.filter((item) => item.ministerio_id === draft.ministry), steps = start.from?.fio_etapas.length ? start.from.fio_etapas.map((item) => item.titulo) : ministry?.fio_etapas.length ? ministry.fio_etapas : suggestedSteps(ministry?.categoria || "");
  const tasks = draft.tasks.filter((item) => item.tarefa.trim());
  const places = useMemo(() => store.schedules.map((item) => item.local), [store.schedules]);
  const dropSong = (name: string) => set((current) => { const list = current.songs.filter((item) => item !== name); return { songs: list, found: current.found.filter((link) => link.titulo !== name), use: { ...current.use, rep: list.length > 0 } }; });

  const toggleSong = (name: string) => { buzz(8); set((current) => { const list = current.songs.includes(name) ? current.songs.filter((item) => item !== name) : [...current.songs, name]; return { songs: list, use: { ...current.use, rep: list.length > 0 } }; }); };
  // Link que já estava na biblioteca ou na escala copiada foi conferido antes. Os que a busca trouxe agora pedem um olhar.
  const known = (name: string) => songs.some((song) => song.titulo === name && song.links.length > 0) || (start.from?.links_recursos || []).some((link) => link.titulo === name);
  const toCheck = worship && draft.use.rep ? draft.songs.filter((name) => !known(name)).map((title) => ({ title, links: draft.found.filter((link) => link.titulo === title) })) : [];
  const missing = toCheck.filter((item) => !okSongs.includes(item.title)).length;

  const roleFor = (person: Volunteer, current: Record<number, string>) => person.funcao || roles.find((name) => !Object.values(current).includes(name)) || roles[0] || "Equipe";
  const put = (list: Volunteer[]) => set((current) => { const next = { ...current.people }; for (const person of list) next[person.id] ??= roleFor(person, next); return { people: next }; });
  const toggle = (item: (typeof people)[number]) => {
    const id = item.person.id;
    if (id in draft.people) { set((current) => { const next = { ...current.people }; delete next[id]; return { people: next }; }); buzz(6); return; }
    if (item.block) { say({ i: "alert", snd: "cuidado", t: `${first(item.person.nome)} não pode agora`, s: item.block }); return; }
    buzz(6); put([item.person]);
  };
  const pickTeam = (id: number) => {
    const team = teams.find((item) => item.id === id), members = new Set(team?.membros.map((item) => item.voluntario_id)), on = draft.teams.some((item) => item.equipeId === id);
    buzz(8);
    if (on) { set((current) => ({ teams: current.teams.filter((item) => item.equipeId !== id), people: Object.fromEntries(Object.entries(current.people).filter(([person]) => !members.has(Number(person)))) })); return; }
    if (!team?.membros.length) { say({ i: "people", t: "Equipe sem integrantes", s: "Adicione pessoas na aba Equipes" }); return; }
    const free = people.filter((item) => members.has(item.person.id) && !item.block).map((item) => item.person);
    set((current) => { const next: Record<number, string> = current.teams.length ? { ...current.people } : {}; for (const person of free) next[person.id] ??= roleFor(person, next); return { teams: [...current.teams, { equipeId: id, funcao: "", pontoEncontro: "", horarioEncontro: "" }], people: next }; });
    if (free.length < members.size) say({ i: "info", t: `${plural(members.size - free.length, "pessoa ficou", "pessoas ficaram")} de fora`, s: "Já têm compromisso neste horário" });
  };
  const autofill = () => {
    const goal = Math.max(last(draft.ministry)?.designacoes.length || 0, Math.min(roles.length, 6), 1);
    const free = people.filter((item) => !item.block && !(item.person.id in draft.people)).sort((left, right) => Number(right.usual) - Number(left.usual) || compareLoad(left.person, right.person)).slice(0, Math.max(0, goal - picked.length)).map((item) => item.person);
    if (!free.length) { say({ i: "people", t: picked.length >= goal ? "A equipe já está completa" : "Ninguém livre neste horário" }); return; }
    set({ teams: [] }); put(free); say({ i: "star", t: "Equipe completa", s: "Só com pessoas livres neste horário" });
  };

  async function save(kind: "RASCUNHO" | "PUBLICADA" | "AGENDADA") {
    if (!ministry) return false as const;
    if (!windows.length) throw new Error("Confira a data e os horários do encontro.");
    if (Date.parse(windows[0].iniciaEm) < Date.now() && kind !== "RASCUNHO") throw new Error("O encontro precisa ser no futuro.");
    if (blocked.length) throw new Error(`${first(blocked[0].person.nome)}: ${blocked[0].block.toLowerCase()}. Tire da equipe ou mude o horário.`);
    if (kind !== "RASCUNHO" && missing) { setDetail("conferir"); throw new Error("Confira os links das músicas antes de finalizar."); }
    const lead = draft.lead || picked.find(({ person }) => person.papel === "LIDER")?.person.usuario_id || 0, publishAt = draft.publishAt ? Date.parse(draft.publishAt) : 0;
    if (kind !== "RASCUNHO" && !lead) { setDetail("detalhes"); setStep(4); throw new Error("Escolha quem responde por esta escala."); }
    if (kind === "AGENDADA" && !(publishAt > Date.now())) throw new Error("Escolha um horário futuro para publicar.");
    if (kind === "AGENDADA" && publishAt >= Date.parse(windows[0].iniciaEm)) throw new Error("A publicação precisa sair antes do encontro.");
    const teamOf = (id: number) => draft.teams.find((item) => teams.find((team) => team.id === item.equipeId)?.membros.some((member) => member.voluntario_id === id))?.equipeId || null;
    // Com equipe escolhida, cada pessoa precisa ser dela; quem entrou por fora desfaz o vínculo com a equipe.
    const bound = draft.teams.length > 0 && picked.every(({ person }) => teamOf(person.id));
    if (draft.teams.length && !bound && draft.teams.some((item) => item.funcao || item.pontoEncontro || item.horarioEncontro)) throw new Error("Há alguém fora das equipes escolhidas. Tire essa pessoa ou desmarque a equipe.");
    const chosen = draft.use.rep ? draft.songs : [], links = mergeScheduleResourceLinks(...[start.from?.links_recursos || [], draft.found.filter((link) => chosen.includes(link.titulo)), ...songs.filter((item) => chosen.includes(item.titulo)).map((item) => item.links.map((link) => ({ id: String(link.id), tipo: link.tipo, titulo: item.titulo, url: link.url })))].map((list) => draft.use.rep ? list : [])).slice(0, MAX_LINKS) as Link[];
    const body = {
      modo: "RAPIDA", ministerioId: ministry.id, titulo: draft.title.trim() || "Encontro", local: draft.place.trim(), chegada: draft.arrive, lembrar: draft.use.lem, status: kind, publicarEm: kind === "AGENDADA" ? new Date(publishAt).toISOString() : null,
      observacoes: draft.notes.trim(), responsavelUsuarioId: lead || null, equipes: bound ? draft.teams : [], designacoes: picked.map(({ person }) => ({ voluntarioId: person.id, funcao: draft.people[person.id].trim() || "Equipe", equipeId: bound ? teamOf(person.id) : null })),
      repertorio: chosen, links, checklist: draft.use.chk ? tasks.map((item) => ({ tarefa: item.tarefa.trim(), voluntarioId: item.person in draft.people ? item.person : null })) : [], ...(draft.use.fio ? { fioEtapas: steps.map((titulo) => ({ titulo })) } : { semFio: true, fioEtapas: [] }),
    };
    let first_ = 0, done = 0, pending = false;
    try {
      for (const period of windows) {
        const result = await ask<{ id?: number; avisoPendente?: boolean }>("/api/pilot/escalas", { method: "POST", body: { ...body, ...period }, fallback: "Não foi possível salvar a escala." });
        first_ ||= Number(result.id) || 0; done += 1; pending ||= Boolean(result.avisoPendente);
      }
    } catch (error) {
      if (done) { setSkipped((value) => value + done); await store.load(); throw new Error(`${done} de ${windows.length} datas salvas. ${(error as Error).message} Tentar de novo salva só as que faltam.`); }
      throw error;
    }
    // O que foi conferido aqui já fica pronto na biblioteca para a próxima escala.
    for (const item of toCheck) if (item.links.length && okSongs.includes(item.title) && songs.some((song) => song.titulo === item.title)) await ask("/api/pilot/ministerios/recursos", { method: "POST", body: { acao: "SALVAR_LINKS_REUTILIZAVEIS", ministerioId: ministry.id, item: item.title, links: item.links } }).catch(() => undefined);
    await store.load();
    const total = picked.length, detailText = kind === "RASCUNHO" ? "continue quando quiser" : kind === "AGENDADA" ? "o aviso sai na data marcada" : pending ? "alguns avisos ainda vão sair" : total === 1 ? "1 pessoa avisada" : `${total} pessoas avisadas`;
    return () => onDone({ id: first_, ministry: ministry.id, say: { snd: kind === "RASCUNHO" ? "ok" : "pub", i: look.i, t: kind === "RASCUNHO" ? "Rascunho salvo" : kind === "AGENDADA" ? "Escala agendada" : done > 1 ? `${done} escalas publicadas` : "Escala publicada", s: `${ministry.nome} · ${detailText}` } });
  }

  const next = () => {
    if (step === 2) {
      if (!draft.title.trim()) { say({ i: "edit", snd: "cuidado", t: "Dê um nome ao encontro" }); return; }
      if (!windows.length) { say({ i: "clock", snd: "cuidado", t: "Confira a data e os horários" }); return; }
      if (Date.parse(windows[0].iniciaEm) < Date.now()) { say({ i: "clock", snd: "cuidado", t: "Esse horário já passou", s: "Escolha uma data futura" }); return; }
    }
    if (step === 4 && missing) { setDetail("conferir"); return; }
    setStep(step + 1);
  };
  const back = detail ? () => setDetail("") : step > 1 ? () => setStep(step - 1) : undefined;
  const foot = detail === "conferir" ? <Btn disabled={missing > 0} onClick={() => { setDetail(""); setStep(5); }}>{missing ? `Falta conferir ${missing}` : "Continuar"}</Btn> : detail ? <Btn c="s" onClick={() => setDetail("")}>Pronto</Btn> : step < 5 ? <Btn disabled={step === 1 ? !ministry : step === 3 ? !picked.length : false} onClick={next}>Continuar</Btn>
    : <><Btn c="s fix" run={() => save("RASCUNHO")}>Rascunho</Btn><Btn i="send" run={() => save(draft.later ? "AGENDADA" : "PUBLICADA")}>{draft.later ? "Agendar escala" : "Publicar escala"}</Btn></>;

  return <Sheet full t={detail === "detalhes" ? "Detalhes da escala" : detail === "tarefas" ? "Checklist" : detail === "musicas" ? "Repertório" : detail === "conferir" ? "Confira as músicas" : TITLES[step - 1]} step={step} steps={5} stepKey={detail || step} onBack={back} onClose={onClose} foot={foot}>
    {detail === "detalhes" ? <div className={k("stack")}>
      <label className={k("field")}><span>Responsável pela escala</span><select value={draft.lead} onChange={(event) => set({ lead: Number(event.target.value) })}><option value={0}>Escolher pessoa</option>{(ministry?.voluntarios || []).map((person) => <option key={person.id} value={person.usuario_id}>{person.nome}</option>)}</select></label>
      {draft.teams.length > 0 && <TeamDuties teams={teams.filter((team) => draft.teams.some((item) => item.equipeId === team.id))} value={draft.teams} onChange={(value) => set({ teams: value })} />}
      <label className={k("field")}><span>Observações para a equipe</span><textarea rows={4} maxLength={1200} value={draft.notes} onChange={(event) => set({ notes: event.target.value })} placeholder="Opcional" /></label></div>
      : detail === "tarefas" ? <Tasks ministry={ministry} tasks={draft.tasks} people={picked.map((item) => item.person)} onChange={(list) => set({ tasks: list, use: { ...draft.use, chk: list.some((item) => item.tarefa.trim()) } })} />
        : detail === "conferir" ? <><p className={k("mute")} style={{ marginBottom: 12 }}>Já buscamos os links para você. Ouça e diga se é a versão certa antes de avisar a equipe. A lupa abre uma pesquisa pronta.</p>
          <CheckSongs ministryId={draft.ministry} items={toCheck} ok={okSongs} onLinks={(title, links) => set((current) => ({ found: [...current.found.filter((link) => link.titulo !== title), ...links.map((link) => ({ ...link, titulo: title }))] }))} onOk={(title, on) => setOkSongs((was) => on ? [...was.filter((name) => name !== title), title] : was.filter((name) => name !== title))} /></>
        : detail === "musicas" ? <div className={k("stack")}>{worship && <SongFinder ministryId={draft.ministry} library={songs} chosen={draft.songs} room={MAX_LINKS - draft.found.length} onDrop={dropSong}
          onPick={(name, links) => set((current) => current.songs.includes(name) ? {} : { songs: [...current.songs, name], found: songs.some((song) => song.titulo === name) ? current.found : [...current.found, ...links.map((link) => ({ ...link, titulo: name }))], use: { ...current.use, rep: true } })} />}
          {draft.songs.filter((name) => !songs.some((song) => song.titulo === name)).map((name) => worship ? <SongLine key={name} id={`escolhida:${name}`} ministryId={draft.ministry} title={name} sub="Escolhida agora" links={draft.found.filter((link) => link.titulo === name)} end={<SongPick name={name} on go={() => dropSong(name)} />} /> : <Opt key={name} on go={() => dropSong(name)}><Icn n="music" c="v" /><b className={k("b g")}>{name}</b></Opt>)}{worship && songs.length > 0 && <b className={k("b")}>Da biblioteca</b>}{songs.length ? <div>{songs.map((song) => { const on = draft.songs.includes(song.titulo), sub = song.links.length ? plural(song.links.length, "link", "links") : "Sem links"; return worship ? <SongLine key={song.id} id={`escolher:${song.id}`} ministryId={draft.ministry} title={song.titulo} sub={sub} links={song.links} end={<SongPick name={song.titulo} on={on} go={() => toggleSong(song.titulo)} />} />
            : <Opt key={song.id} on={on} go={() => toggleSong(song.titulo)}><Icn n="music" c="v" /><span className={k("g")}><b className={k("b")}>{song.titulo}</b><span className={k("mute sm")} style={{ display: "block" }}>{sub}</span></span></Opt>; })}</div>
          : !worship && <Empty i="book" t="Biblioteca vazia" s="Adicione materiais na aba do ministério." />}</div>
          : step === 1 ? <><div className={k("mpk", plans.length === 1 && "um")}>{plans.map((item) => { const tone = ministryLook(item.categoria), on = item.id === draft.ministry; return <button key={item.id} type="button" className={k(on && "on")} aria-pressed={on} style={{ "--mc": tone.c, "--mi": tone.k } as CSSProperties} onClick={() => { if (!on) { const base = blank(item.id); setTeams([]); set(base); } buzz(8); snd("toque"); }}>
            <Ic n={tone.i} s={84} c="bigi" /><span className={k("row between")}><Ic n={tone.i} s={25} /><i className={k("rk")}><Ic n="check" s={15} /></i></span><span><b>{item.nome}</b><small>{plural(item.total_integrantes, "pessoa", "pessoas")}{plans.length > 1 && item.responsavel_nome ? ` · ${first(item.responsavel_nome)}` : ""}</small></span></button>; })}</div>
            {!everyMinistry && <div style={{ marginTop: 14 }}><Note i="lock">Você vê só {plans.length > 1 ? "os ministérios que lidera" : "o ministério que lidera"}. As outras equipes aparecem para quem cuida delas.</Note></div>}</>
            : step === 2 ? <div className={k("stack")}>
              <div className={k("wm")} style={{ "--mc": look.c, "--mi": look.k } as CSSProperties}><Ic n={look.i} s={19} /><b>{ministry?.nome}</b>{plans.length > 1 && <button type="button" onClick={() => setStep(1)}>Trocar</button>}</div>
              {start.from && <Note i="swap">Cópia de “{start.from.titulo}”. Confira pessoas, tarefas e horários.</Note>}
              <div className={k("lab")}>Qual encontro?</div>
              {!events ? <Wait label="Buscando os próximos encontros" rows={2} /> : <div className={k("evp")} role="radiogroup" aria-label="Qual encontro">{events.map((item) => { const at = moment(item.inicia_em); return <Opt key={item.id} on={draft.event === item.id} go={() => set(fromEvent(item))}><span className={k("date")}><span>{month(at)}</span><b className={k("num")}>{two(at.getDate())}</b></span><span className={k("g")}><b className={k("b")}>{item.titulo}</b><span className={k("mute sm")} style={{ display: "block" }}>{cap(at.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, {hour(at)}</span></span></Opt>; })}
                <Opt on={draft.event === -1} go={() => set((current) => ({ event: -1, title: current.event === -1 ? current.title : "" }))}><Icn n="plus" s={20} /><b className={k("b g")}>Outro encontro</b></Opt></div>}
              {draft.event === -1 && <div className={k("stack rise")}><label className={k("field")}><span>Nome do encontro</span><input value={draft.title} maxLength={140} placeholder="Ex.: Ensaio geral" onChange={(event) => set({ title: event.target.value })} /></label>
                <label className={k("field")}><span>Data</span><input type="date" min={now ? dayKey(new Date(now)) : undefined} value={draft.date} onChange={(event) => set({ date: event.target.value })} /></label><PlaceField value={draft.place} max={120} recent={places} onChange={(place) => set({ place })} /></div>}
              <div className={k("tri3")}><label className={k("field")}><span>Equipe chega</span><input type="time" value={draft.arrive} onChange={(event) => set({ arrive: event.target.value })} /></label>
                <label className={k("field")}><span>Começa</span><input type="time" value={draft.from} onChange={(event) => { const value = event.target.value; set((current) => ({ from: value, to: value && current.to <= value ? shift(value, 2) : current.to })); }} /></label><label className={k("field")}><span>Termina</span><input type="time" value={draft.to} onChange={(event) => set({ to: event.target.value })} /></label></div>
              <div><div className={k("lab")} style={{ marginBottom: 8 }}>Repetir</div><Seg label="Repetir" items={REPEAT} at={draft.repeat} go={(value) => { setSkipped(0); set({ repeat: value }); }} /></div>
              {draft.repeat > 0 && <div className={k("rise")}><Count value={draft.times} set={(value) => set({ times: value })} min={2} max={8} label="vezes" unit="encontros" />{windows.length > 0 && <p className={k("mute sm")} style={{ textAlign: "center", marginTop: 8 }}>{windows.map((item) => new Date(item.iniciaEm).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")).join(", ")}</p>}</div>}</div>
              : step === 3 ? <>
                {teams.length > 0 ? <><div className={k("lab")}>Começar com uma equipe</div><div className={k("chips")} style={{ margin: "6px -20px 12px", padding: "2px 20px" }}>{teams.map((team) => { const on = draft.teams.some((item) => item.equipeId === team.id); return <button key={team.id} type="button" className={k("chip", on && "on")} aria-pressed={on} onClick={() => pickTeam(team.id)}><Ic n="people" s={17} />{team.nome}</button>; })}<button type="button" className={k("chip")} onClick={autofill}><Ic n="star" s={16} />Completar sozinho</button></div></>
                  : people.length > 1 && <div className={k("chips")} style={{ margin: "0 -20px 12px", padding: "2px 20px" }}><button type="button" className={k("chip")} onClick={autofill}><Ic n="star" s={16} />Completar sozinho</button></div>}
                <div className={k("row between")} style={{ marginBottom: 4 }}><b className={k("b")}>{ministry?.nome}</b><span className={k("mute sm num")}>{picked.length} de {people.length} escolhidos</span></div>
                {people.length > 12 && <label className={k("search")} style={{ margin: "8px 0" }}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome ou função" aria-label="Buscar pessoa" /></label>}
                {people.length ? <div className={k("list")}>{people.filter(({ person }) => `${person.nome} ${person.funcao}`.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"))).map((item) => { const { person, block, usual } = item, on = person.id in draft.people; return <div key={person.id} className={k("wp")}><button type="button" className={k("item")} aria-pressed={on} onClick={() => toggle(item)}><Av p={face({ nome: person.nome, foto: person.foto_perfil, id: person.usuario_id, titulo: person.titulo_oficial })} z={42} /><span className={k("g")}><b className={k("b cut")}>{person.nome}</b><span className={k("sm")} style={{ color: `var(${block ? "--warn" : "--mute"})` }}>{block || (usual ? "Livre neste horário" : "Costuma servir em outro dia")}</span></span>{!on && <span className={k("rk2")}><Ic n="plus" s={17} /></span>}</button>
                  {on && <><Role value={draft.people[person.id]} options={roles} name={person.nome} onChange={(value) => set((current) => ({ people: { ...current.people, [person.id]: value } }))} /><button type="button" className={k("ib")} aria-label={`Tirar ${person.nome}`} onClick={() => toggle(item)}><Ic n="x" s={17} /></button></>}</div>; })}</div>
                  : <Empty i="people" t="Ninguém na equipe ainda" s="Adicione integrantes na aba Integrantes do ministério." />}</>
                : step === 4 ? <>
                  <div className={k("list")}><Tog t={start.from ? "Checklist da escala copiada" : "Checklist da última escala"} s={tasks.length ? plural(tasks.length, "tarefa reaproveitada", "tarefas reaproveitadas") : "Nenhuma tarefa ainda"} on={draft.use.chk && tasks.length > 0} go={(value) => { if (value && !tasks.length) setDetail("tarefas"); else set({ use: { ...draft.use, chk: value } }); }} />
                    {(worship || songs.length > 0 || draft.songs.length > 0) && <Tog t={worship ? "Repertório" : "Materiais da biblioteca"} s={draft.songs.length ? worship ? `${plural(draft.songs.length, "música", "músicas")}${missing ? `, ${missing} para conferir` : ""}` : plural(draft.songs.length, "material", "materiais") : worship ? "Escolher as músicas" : "Escolher os materiais"} on={draft.use.rep && draft.songs.length > 0} go={(value) => { if (value && !draft.songs.length) setDetail("musicas"); else set({ use: { ...draft.use, rep: value } }); }} />}
                    <Tog t="Fio do Ministério" s={ministry?.fio_etapas.length || start.from?.fio_etapas.length ? "Etapas do modelo da equipe" : `${steps.length} etapas sugeridas`} on={draft.use.fio} go={(value) => set({ use: { ...draft.use, fio: value } })} /><Tog t="Lembrar quem não respondeu" s="Um dia antes" on={draft.use.lem} go={(value) => set({ use: { ...draft.use, lem: value } })} /></div>
                  <div className={k("row")} style={{ gap: "0 18px", marginTop: 6, flexWrap: "wrap" }}><button type="button" className={k("link")} onClick={() => setDetail("tarefas")}>Editar checklist</button>{(worship || songs.length > 0 || draft.songs.length > 0) && <button type="button" className={k("link")} onClick={() => setDetail("musicas")}>{worship ? "Escolher músicas" : "Escolher materiais"}</button>}<button type="button" className={k("link")} onClick={() => setDetail("detalhes")}>Responsável e observações</button></div>
                  <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Quando avisar a equipe</div><Seg label="Quando avisar a equipe" items={["Ao publicar", "Agendar"]} at={draft.later} go={(value) => set({ later: value })} />
                  {draft.later === 1 && <label className={k("field rise")} style={{ marginTop: 12 }}><span>Publicar em</span><input type="datetime-local" value={draft.publishAt} onChange={(event) => set({ publishAt: event.target.value })} /></label>}</>
                  : <>
                    <div className={k("wrv")} style={{ "--mc": look.c, "--mi": look.k } as CSSProperties}><Ic n={look.i} s={120} c="bigi" /><span className={k("row")} style={{ gap: 7 }}><Ic n={look.i} s={20} /><b className={k("b")}>{ministry?.nome}</b></span><h2>{draft.title.trim() || "Encontro"}</h2><p>{longDate(draft.date)}, {hourText(draft.from)} às {hourText(draft.to)}</p><p>{[draft.place, draft.arrive && `chegar às ${hourText(draft.arrive)}`].filter(Boolean).join(" · ")}</p>{windows.length > 1 && <p>Mais {plural(windows.length - 1, "data", "datas")}, até {new Date(windows[windows.length - 1].iniciaEm).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}</p>}</div>
                    <div className={k("list")} style={{ marginTop: 8 }}>{picked.map(({ person }) => <div key={person.id} className={k("item ln2")}><Av p={face({ nome: person.nome, foto: person.foto_perfil, id: person.usuario_id, titulo: person.titulo_oficial })} z={38} /><b className={k("b g")}>{person.nome}</b><Tag>{draft.people[person.id]}</Tag></div>)}</div>
                    {blocked.length > 0 && <div style={{ marginTop: 12 }}><Note i="alert" c="warn">{blocked.map(({ person }) => first(person.nome)).join(" e ")} {blocked.length > 1 ? "não estão livres" : "não está livre"} em todas as datas. Volte para Equipe e escolha outra pessoa.</Note></div>}
                    <div style={{ marginTop: 12 }}><Note i="bell">{draft.later ? "A equipe recebe o aviso na data agendada." : `${picked.length === 1 ? "A pessoa escolhida recebe" : `As ${picked.length} pessoas recebem`} um aviso para confirmar presença.`}</Note></div></>}
  </Sheet>;
}
function fromEvent(item: Meeting): Pick<Draft, "event" | "title" | "date" | "from" | "to" | "arrive" | "place"> {
  const start = moment(item.inicia_em), end = moment(item.termina_em), from = clockOf(start);
  return { event: item.id, title: item.titulo, date: dayKey(start), from, to: Number.isNaN(end.getTime()) || end <= start ? shift(from, 2) : clockOf(end), arrive: shift(from, -1), place: item.local || "" };
}
/** Função da pessoa: as que a equipe já usa, ou outra escrita na hora. */
function Role({ value, options, name, onChange }: { value: string; options: string[]; name: string; onChange: (value: string) => void }) {
  const [free, setFree] = useState(false), list = options.includes(value) || !value ? options : [value, ...options];
  return <label className={k("fnc")}><span className={k("sr")}>Função de {name}</span>{free ? <input autoFocus maxLength={100} value={value} onChange={(event) => onChange(event.target.value)} onBlur={() => { if (!value.trim()) onChange(options[0] || "Equipe"); setFree(false); }} />
    : <select value={value} onChange={(event) => { if (event.target.value === "\u0000") { onChange(""); setFree(true); } else onChange(event.target.value); }}>{list.map((option) => <option key={option}>{option}</option>)}<option value={"\u0000"}>Outra…</option></select>}</label>;
}

/** Tarefas da escala, com modelos guardados por ministério. */
function Tasks({ ministry, tasks, people, onChange }: { ministry?: Ministry; tasks: Task[]; people: Volunteer[]; onChange: (tasks: Task[]) => void }) {
  const [models, setModels] = useState<Model[]>([]), [model, setModel] = useState(""), [name, setName] = useState("");
  const id = ministry?.id || 0, filled = tasks.filter((item) => item.tarefa.trim()), current = models.find((item) => String(item.id) === model);
  const load = async () => { const data = await ask<{ modelos?: Model[] }>(`/api/pilot/ministerios/checklist-modelos?ministerioId=${id}`, { fallback: "Os modelos não abriram agora." }); setModels(data.modelos || []); };
  useEffect(() => { let active = true; const timer = window.setTimeout(() => { void ask<{ modelos?: Model[] }>(`/api/pilot/ministerios/checklist-modelos?ministerioId=${id}`).then((data) => { if (active) setModels(data.modelos || []); }).catch(() => undefined); }, 0); return () => { active = false; window.clearTimeout(timer); }; }, [id]);
  const change = (key: string, value: Partial<Task>) => onChange(tasks.map((item) => item.id === key ? { ...item, ...value } : item));
  const store = (update: boolean) => async () => {
    await ask("/api/pilot/ministerios/checklist-modelos", { method: "POST", body: { ministerioId: id, nome: update ? current?.nome : name.trim(), itens: filled.slice(0, 30).map((item) => ({ tarefa: item.tarefa.trim(), voluntarioId: item.person ? String(item.person) : "" })), ...(update ? { id: current?.id, versao: current?.versao } : {}) }, fallback: "Não foi possível guardar o modelo." });
    await load(); say({ i: "list", t: update ? "Modelo atualizado" : "Modelo guardado", s: update ? current?.nome : name.trim() }); setName("");
  };
  return <div className={k("stack")}>
    {models.length > 0 && <><div className={k("lab")}>Usar um modelo</div><Chips label="Modelos de checklist" at={model} go={(key) => { setModel(key); const found = models.find((item) => String(item.id) === key); if (found) onChange(found.itens.map((item) => ({ id: crypto.randomUUID(), tarefa: item.tarefa, person: Number(item.voluntarioId) || 0 }))); }} items={models.map((item) => ({ id: String(item.id), t: item.nome, n: item.itens.length }))} /></>}
    {tasks.map((item, index) => <div key={item.id} className={k("tarefa")}><div className={k("row")} style={{ gap: 4 }}><label className={k("field g")}><span className={k("sr")}>Tarefa {index + 1}</span><input value={item.tarefa} maxLength={180} autoFocus={!item.tarefa} placeholder="O que precisa ser feito" onChange={(event) => change(item.id, { tarefa: event.target.value })} /></label><button type="button" className={k("ib")} aria-label={`Tirar tarefa ${index + 1}`} onClick={() => onChange(tasks.filter((other) => other.id !== item.id))}><Ic n="x" s={18} /></button></div>
      {people.length > 0 && <label className={k("fnc")}><span className={k("sr")}>Quem faz a tarefa {index + 1}</span><select value={people.some((person) => person.id === item.person) ? item.person : 0} onChange={(event) => change(item.id, { person: Number(event.target.value) })}><option value={0}>Toda a equipe</option>{people.map((person) => <option key={person.id} value={person.id}>{person.nome}</option>)}</select></label>}</div>)}
    {tasks.length < 30 && <Btn c="s w" i="plus" onClick={() => onChange([...tasks, { id: crypto.randomUUID(), tarefa: "", person: 0 }])}>Tarefa</Btn>}
    {filled.length > 0 && <><div className={k("lab")} style={{ marginTop: 8 }}>Guardar como modelo</div><div className={k("row")} style={{ gap: 8 }}><label className={k("field g")}><span className={k("sr")}>Nome do modelo</span><input value={name} maxLength={100} placeholder="Ex.: Culto de domingo" onChange={(event) => setName(event.target.value)} /></label><Btn c="s" disabled={!name.trim()} run={store(false)}>Guardar</Btn></div>{current && <Btn c="s w" run={store(true)}>{`Atualizar “${current.nome}”`}</Btn>}</>}</div>;
}
