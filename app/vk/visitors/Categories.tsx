"use client";
import { useState } from "react";
import { k } from "../k";
import Sub from "./Sub";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Empty, Head, Hold, Item, Tog } from "../ui";
import { api, type Categoria } from "./data";
import { people, type Store } from "./model";

const ruleOf = (item: Categoria) => item.raw.migracao_automatica ? `${item.idadeMin ?? 0} a ${item.idadeMax ?? 130} anos, automática` : "";
/** Categorias da lista: quem cuida de cada grupo e a entrada automática pela idade. */
export default function Categories({ store, onBack, onPick }: { store: Store; onBack: () => void; onPick: (name: string) => void }) {
  const [editing, setEditing] = useState<Categoria | "nova" | null>(null), { can, categories } = store;
  const count = (name?: string) => store.people.filter((person) => !person.arquivado && person.categoria === name).length;
  const add = can.categories ? <Btn i="plus" onClick={() => setEditing("nova")}>Nova categoria</Btn> : null;
  return <Sub title="Categorias" back={onBack} action={add}><Head t="Categorias" s="Grupos da lista, com quem cuida de cada um.">{add && <span className={k("deskact")}>{add}</span>}</Head><div className={k("narrow")}>
    {categories.length ? <div className={k("list")}>{categories.map((item) => <div key={item.id} className={k("row")} style={{ gap: 4 }}><div className={k("g")}><Item i="flag" ic="v" t={item.nome} s={[people(count(item.nome)), item.responsavel || "sem responsável", item.ministerio, ruleOf(item)].filter(Boolean).join(" · ")} onClick={() => onPick(item.nome)} end={can.categories ? null : undefined} /></div>{can.categories && <button type="button" className={k("btn s sml")} onClick={() => setEditing(item)} aria-label={`Editar ${item.nome}`}><span className={k("lbl")}>Editar</span></button>}</div>)}
      <Item i="more" t="Sem categoria" s={people(count(undefined))} onClick={() => onPick("__sem")} /></div>
      : <Empty i="flag" t="Nenhuma categoria" s={can.categories ? "Separe crianças, jovens ou casais e diga quem cuida de cada grupo." : "Quem administra a lista pode criar grupos aqui."} />}</div>
    {editing && <Editor key={editing === "nova" ? "nova" : editing.id} store={store} item={editing === "nova" ? null : editing} onClose={() => setEditing(null)} />}
  </Sub>;
}

function Editor({ store, item, onClose }: { store: Store; item: Categoria | null; onClose: () => void }) {
  const [name, setName] = useState(item?.nome || ""), [about, setAbout] = useState(item?.descricao || ""), [who, setWho] = useState(String(item?.raw.responsavel_usuario_id || "")), [ministry, setMinistry] = useState(String(item?.raw.ministerio_id || ""));
  const [auto, setAuto] = useState(Boolean(item?.raw.migracao_automatica)), [from, setFrom] = useState(item?.idadeMin === undefined ? "" : String(item.idadeMin)), [to, setTo] = useState(item?.idadeMax === undefined ? "" : String(item.idadeMax)), [shown, setShown] = useState(item?.indicadores ?? true), [deleting, setDeleting] = useState(false);
  const save = async () => {
    if (!name.trim()) { say({ snd: "erro", i: "flag", t: "Dê um nome à categoria" }); return false; }
    if (auto && from && to && Number(from) > Number(to)) { say({ snd: "erro", i: "alert", t: "A idade inicial passa da final" }); return false; }
    await api(`/api/pilot/visitante-categorias${item ? `/${item.id}` : ""}`, item ? "PATCH" : "POST", { nome: name.trim(), descricao: about.trim(), responsavelUsuarioId: who, ministerioId: ministry, icone: item?.raw.icone || "◎", cor: item?.raw.cor || "#4f46e5", ordem: item?.raw.ordem, migracaoAutomatica: auto, idadeMinima: from, idadeMaxima: to, exibirDashboard: shown });
    await store.reload();
    return () => { onClose(); say({ i: "check", t: item ? "Categoria atualizada" : "Categoria criada", s: name.trim() }); };
  };
  const remove = async () => { try { await api(`/api/pilot/visitante-categorias/${item!.id}`, "DELETE"); onClose(); say({ i: "trash", t: "Categoria excluída", s: item!.nome }); await store.reload(); } catch (error) { sayError(error); } };
  if (deleting && item) return <Sheet pop t={`Excluir ${item.nome}?`} onClose={() => setDeleting(false)} foot={<><Btn c="s" onClick={() => setDeleting(false)}>Voltar</Btn><Hold i="trash" onDone={() => void remove()}>Segure para excluir</Hold></>}><p className={k("mute")}>As pessoas continuam na lista, só ficam sem esta categoria. A entrada automática pela idade também acaba.</p></Sheet>;
  const pick = (label: string, value: string, go: (value: string) => void, none: string, list: { id: number; nome: string }[]) => <label className={k("field")}><span>{label}</span><select value={value} onChange={(event) => go(event.target.value)}><option value="">{none}</option>{list.map((entry) => <option key={entry.id} value={entry.id}>{entry.nome}</option>)}</select></label>;
  return <Sheet t={item ? "Editar categoria" : "Nova categoria"} onClose={onClose} foot={<Btn i="check" run={save}>Salvar</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>Nome</span><input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Jovens" /></label>
    <label className={k("field")}><span>Descrição <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 76 }} maxLength={240} value={about} onChange={(event) => setAbout(event.target.value)} /></label>
    {pick("Quem cuida", who, setWho, "Ninguém definido", store.responsibles)}{pick("Ministério ligado", ministry, setMinistry, "Nenhum", store.ministries)}
    <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Colocar pela idade" s="Quem estiver na faixa entra sozinho" on={auto} go={setAuto} /><Tog t="Mostrar nos indicadores" s="Aparece nos números da liderança" on={shown} go={setShown} /></div>
    {auto && <div className={k("duo rise")}><label className={k("field")}><span>De (anos)</span><input type="number" inputMode="numeric" min={0} max={130} value={from} onChange={(event) => setFrom(event.target.value)} /></label><label className={k("field")}><span>Até (anos)</span><input type="number" inputMode="numeric" min={0} max={130} value={to} onChange={(event) => setTo(event.target.value)} /></label></div>}
    {item && <button type="button" className={k("link")} style={{ color: "var(--bad)" }} onClick={() => setDeleting(true)}>Excluir categoria</button>}
  </div></Sheet>;
}
