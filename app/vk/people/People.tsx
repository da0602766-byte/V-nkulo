"use client";
import { useCallback, useEffect, useRef, useState, type PointerEvent as Pointer } from "react";
import VerifiedOwnerName from "../../components/VerifiedOwnerName";
import { openArea } from "../../lib/open-area";
import { Av, HqG, HqL, LEVELS } from "../face";
import { accessFrom, HierarchySheet } from "../Hier";
import { openSection } from "../manage/sections";
import InviteSheet from "../Invite";
import { k } from "../k";
import { buzz, leave, useParam, visit } from "../nav";
import Page from "../page";
import { sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Chips, Empty, Head, Ic, Opt, Seg, Swipe, Wait } from "../ui";
import LevelSheet from "./Level";
import MyProfile from "./Me";
import { abilities, letterOf, levelOf, personFace, serviceLine, total, type Person } from "./model";
import RecordSheet from "./Record";
import RemoveSheet from "./Remove";
import { usePeople, type Among, type Filter, type PeopleStore } from "./store";

const AMONG: [Among, string][] = [["todos", "Todos"], ["membros", "Membros"], ["oficiais", "Com hierarquia"]];
const openChat = (userId: number) => window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId } }));

/** Pessoas da comunidade: achar rápido, falar, ver a ficha e cuidar dos acessos. */
export default function People({ permissions, access, canPlan, canCheck }: { permissions: string[]; access?: string[]; canPlan: boolean; canCheck: boolean }) {
  const store = usePeople();
  const { data, people, fresh, filter, setFilter, term, setTerm, one, reload } = store;
  const [open, setOpen] = useState(0);
  const [sheet, setSheet] = useState<"" | "filtro" | "legenda" | "convite">("");
  const [editing, setEditing] = useState<Person | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const [direct, setDirect] = useState<Person | null>(null);
  // A ficha aberta fica no endereço: voltar fecha, e a busca geral chega nela.
  const wanted = Number(useParam("pessoa")) || 0;
  const person = wanted ? data.people.find((item) => item.membership_id === wanted) || (direct?.membership_id === wanted ? direct : null) : null;
  const known = Boolean(person), ready = fresh || Boolean(store.error);
  const record = (id: number) => visit({ pessoa: id }, "none");
  const close = useCallback(() => leave({ pessoa: null }), []);
  // Quem sai da ficha para outra tela não pode "voltar" no meio do caminho.
  const drop = useCallback(() => visit({ pessoa: null }, "none", true), []);
  useEffect(() => {
    if (!wanted || known || !ready) return;
    let on = true;
    one(wanted).then((found) => { if (!on) return; if (found) setDirect(found); else { drop(); sayError(new Error("Esta pessoa não está mais na comunidade.")); } }).catch((error) => { if (on) { drop(); sayError(error); } });
    return () => { on = false; };
  }, [wanted, known, ready, one, drop]);

  if (fresh && !data.canViewPeople) return <Page title="Meu perfil"><Head t="Meu perfil" s="Mantenha seus contatos em dia e veja seus vínculos." /><div className={k("narrow")}>{data.me && <MyProfile me={data.me} keys={access || accessFrom(permissions)} onSaved={store.changeMe} />}</div></Page>;
  const counts = data.counts, everyone = counts ? counts.membros + counts.oficiais : null, filtered = filter !== "todos" || Boolean(term.trim());
  const invite = data.canInvite ? <Btn i="plus" onClick={() => setSheet("convite")}>Convidar</Btn> : null;
  const chips: { id: Filter; t: React.ReactNode; n?: number | null; h?: number }[] = [
    { id: "todos", t: "Todos", n: everyone },
    ...[5, 4, 3, 2, 1, 0].map((level) => ({ id: `h${level}` as Filter, t: <><HqG h={level} z={13} />{LEVELS[level]}</>, n: counts?.niveis?.[level] ?? null, h: level })),
    { id: "com-escala", t: "Com escala", n: counts?.comEscala ?? null }, { id: "sem-ministerio", t: "Sem ministério", n: counts?.semMinisterio ?? null },
  ];
  const after = async (id: number) => { const next = await one(id); if (next) setDirect((current) => (current?.membership_id === id ? next : current)); };
  return <Page title="Pessoas" action={invite}>
    <Head t="Pessoas" s={everyone === null ? "Quem faz parte da comunidade." : `${total(everyone, "pessoa", "pessoas")} na comunidade.`}><span className={k("row")} style={{ gap: 4 }}><button type="button" className={k("link")} aria-haspopup="dialog" onClick={() => setSheet("legenda")}>Hierarquia</button>{invite && <span className={k("deskact")}>{invite}</span>}</span></Head>
    <div className={k("narrow")}><label className={k("search")}><Ic n="search" /><input type="search" value={term} maxLength={80} onChange={(event) => setTerm(event.target.value)} placeholder="Nome, título ou ministério" aria-label="Buscar pessoa" autoComplete="off" /><button type="button" className={k("ib")} aria-label="Filtros" aria-haspopup="dialog" onClick={() => setSheet("filtro")}><Ic n="filter" /></button></label>
      <Chips c="hqch" label="Filtrar pessoas" items={chips} at={filter} go={(next) => { setOpen(0); setFilter(next); }} />
      <span className={k("vh")} role="status">{fresh ? `${total(people.length, "pessoa", "pessoas")}${store.hasMore ? ", e há mais" : ""}` : ""}</span>
      {store.error ? <Empty i="alert" t="Não deu para carregar" s={store.error}><Btn c="s" onClick={reload}>Tentar de novo</Btn></Empty>
        : !fresh ? <div style={{ marginTop: 14 }}><Wait label="Buscando pessoas" rows={7} /></div>
          : people.length ? <Rows store={store} open={open} setOpen={setOpen} me={data.me?.id || 0} onRecord={record} onLevel={setEditing} onRemove={setRemoving} />
            : <Empty i="search" t="Ninguém encontrado" s={filtered ? "Tente outro nome ou limpe os filtros." : "Quem entrar na comunidade aparece aqui."}>{filtered && <Btn c="s" onClick={() => { setTerm(""); setFilter("todos"); }}>Limpar filtros</Btn>}</Empty>}</div>
    {fresh && people.length > 12 && <Alphabet store={store} />}

    {person && !editing && !removing && <RecordSheet key={person.membership_id} person={person} levels={data.hierarchy || null} self={data.me?.id === person.usuario_id} canPlan={canPlan} canCheck={canCheck}
      onClose={close} onMessage={() => openChat(person.usuario_id)} onPlan={() => openArea("ministerios", "vinkulo:new-schedule")} onLevel={() => setEditing(person)} onRemove={() => setRemoving(person)} />}
    {editing && <LevelSheet key={editing.membership_id} person={editing} data={data} onSaved={() => after(editing.membership_id)} onClose={() => setEditing(null)} />}
    {removing && <RemoveSheet person={removing} canDeleteGlobal={Boolean(data.canDeleteGlobal)} onLater={() => { if (wanted) drop(); return store.removeLater(removing); }} onRemoved={() => { if (wanted) drop(); reload(); }} onClose={() => setRemoving(null)} />}
    {sheet === "convite" && <InviteSheet canPromote={Boolean(data.canDefineHierarchy)} onClose={() => setSheet("")} />}
    {sheet === "legenda" && <HierarchySheet onClose={() => setSheet("")} onAdjust={data.canDefineHierarchy ? () => { setSheet(""); openSection("hierarquia"); } : undefined} />}
    {sheet === "filtro" && <Sheet t="Filtrar pessoas" onClose={() => setSheet("")}><div className={k("stack")} role="radiogroup" aria-label="Quem mostrar">
      {([["todos", "Todos os vínculos"], ["membros", "Somente membros"], ["oficiais", "Somente quem tem hierarquia"], ["com-escala", "Com próximas escalas"], ["sem-ministerio", "Sem ministério ativo"], ...(counts?.oficiaisSemTitulo ? [["sem-titulo", `Título por definir (${counts.oficiaisSemTitulo})`]] : [])] as [Filter, string][]).map(([id, label]) => <Opt key={id} on={filter === id} go={() => { setFilter(id); setSheet(""); }}><b className={k("b g")}>{label}</b></Opt>)}
      {["com-escala", "sem-ministerio"].includes(filter) && <Seg label="Entre quem" items={AMONG.map((item) => item[1])} at={AMONG.findIndex((item) => item[0] === store.among)} go={(index) => store.setAmong(AMONG[index][0])} />}</div></Sheet>}
  </Page>;
}

function Rows({ store, open, setOpen, me, onRecord, onLevel, onRemove }: { store: PeopleStore; open: number; setOpen: (id: number) => void; me: number; onRecord: (id: number) => void; onLevel: (person: Person) => void; onRemove: (person: Person) => void }) {
  const { people, hasMore, more, moreError } = store;
  const end = useRef<HTMLDivElement>(null);
  // O próximo lote chega antes do fim da lista; o botão fica para quando falhar.
  useEffect(() => {
    const node = end.current;
    if (!node || !hasMore || moreError) return;
    const watch = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) void more(); }, { rootMargin: "700px" });
    watch.observe(node);
    return () => watch.disconnect();
  }, [hasMore, more, moreError, people.length]);
  return <><div>{people.map((person, index) => {
    const id = person.membership_id, p = personFace(person), letter = letterOf(person.nome), head = !index || letterOf(people[index - 1].nome) !== letter, on = open === id, self = person.usuario_id === me, next = Number(person.proximas_escalas) || 0;
    const line = [levelOf(person) ? "" : "Membro", person.oficial && !person.titulo_oficial ? "Título por definir" : "", serviceLine(person), person.ministerios].filter(Boolean).join(" · ");
    const flip = () => setOpen(on ? 0 : id), write = () => openChat(person.usuario_id);
    return <div key={id}>{head && <div className={k("lt")} data-letter={letter}>{letter}</div>}
      <div style={{ borderBottom: "1px solid var(--line)" }}><Swipe r={self ? undefined : { t: "Mensagem", i: "chat", go: write }} l={{ t: "Opções", i: "more", go: flip }}>
        <div className={k("row")} style={{ gap: 4 }}><button type="button" className={k("item g")} aria-haspopup="dialog" onClick={() => onRecord(id)}><Av p={p} z={46} on /><span className={k("g")}><b className={k("b cut")}><VerifiedOwnerName name={person.nome} verified={Boolean(person.owner_verified)} /></b><HqL p={p} x={self ? ["Você", line].filter(Boolean).join(" · ") : line} /></span>
          {next > 0 && <span className={k("tag")}><Ic n="cal" s={14} />{next}<span className={k("vh")}> {next === 1 ? "próxima escala" : "próximas escalas"}</span></span>}</button>
          <button type="button" className={k("ib")} aria-expanded={on} aria-controls={`po-${id}`} aria-label={`Opções de ${person.nome}`} onClick={flip}><Ic n="more" /></button></div>
        <div className={k("more", on && "on")} id={`po-${id}`}><div><div className={k("in")}><Btn c="s sml" onClick={() => onRecord(id)}>Ver ficha</Btn>{!self && <Btn c="s sml" onClick={write}>Mensagem</Btn>}{person.canEditHierarchy && <Btn c="s sml" onClick={() => onLevel(person)}>Mudar hierarquia</Btn>}{person.canRemove && <Btn c="bad sml" onClick={() => onRemove(person)}>Remover</Btn>}</div></div></div>
      </Swipe></div></div>;
  })}</div>
    <div ref={end} />{hasMore && (moreError ? <div style={{ marginTop: 14 }}><Btn c="s w" run={async () => { await more(); }}>Carregar mais pessoas</Btn></div> : <Wait label="Carregando mais pessoas" rows={2} />)}</>;
}

/** Índice de letras na borda direita: arrastar o polegar leva até a letra. */
function Alphabet({ store }: { store: PeopleStore }) {
  const { people, hasMore, more } = store;
  const [at, setAt] = useState<{ letter: string; top: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const loaded = [...new Set(people.map((person) => letterOf(person.nome)))], last = loaded[loaded.length - 1] || "";
  const letters = hasMore ? [...loaded, ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter((letter) => last === "#" || letter > last)] : loaded;
  const jump = (letter: string) => { const node = document.querySelector<HTMLElement>(`[data-letter="${letter}"]`); if (node) window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY - 56 }); return Boolean(node); };
  const move = (event: Pointer<HTMLDivElement>) => {
    const spot = [...(root.current?.querySelectorAll<HTMLElement>("span") || [])].find((node) => { const box = node.getBoundingClientRect(); return event.clientY >= box.top && event.clientY <= box.bottom; }), letter = spot?.textContent || "";
    if (!spot || letter === at?.letter) return;
    buzz(4); setAt({ letter, top: spot.offsetTop - 20 }); jump(letter);
  };
  // A letra que ainda não chegou é buscada ao soltar, lote a lote.
  const drop = async () => {
    const letter = at?.letter; setAt(null);
    if (!letter || loaded.includes(letter)) return;
    for (let turn = 0; turn < 60; turn += 1) {
      const next = await more();
      if (!next) return;
      const found = next.people.map((person) => letterOf(person.nome)).find((item) => item !== "#" && item >= letter);
      if (found) { window.setTimeout(() => jump(found), 60); return; }
    }
  };
  return <div ref={root} className={k("alpha", at && "on")} aria-hidden="true" onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); move(event); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event); }} onPointerUp={() => void drop()} onPointerCancel={() => setAt(null)}>
    <div className={k("bub")} style={{ top: at?.top }}>{at?.letter}</div>{letters.map((letter) => <span key={letter}>{letter}</span>)}</div>;
}

/** Só o meu perfil, para a área "Minha participação". */
export function MyArea({ permissions, access }: { permissions: string[]; access?: string[] }) {
  const store = usePeople(), { data, fresh, error, reload } = store;
  if (error) return <Empty i="alert" t="Seus dados não abriram" s={error}><Btn c="s" onClick={reload}>Tentar de novo</Btn></Empty>;
  if (!fresh) return <Wait label="Carregando seu perfil" />;
  if (!data.me) return <Empty i="people" t="Perfil indisponível" />;
  const own = data.people.find((person) => person.usuario_id === data.me!.id);
  return <div className={k("narrow")}><MyProfile me={data.me} keys={own ? abilities(own, data.hierarchy || null) : access || accessFrom(permissions)} onSaved={store.changeMe} /></div>;
}
