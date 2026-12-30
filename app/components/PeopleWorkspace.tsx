"use client";
import InternalSkeleton from "./InternalSkeleton";

import TransientFeedback from "./TransientFeedback";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import AppIcon from "./AppIcon";
import VerifiedOwnerName from "./VerifiedOwnerName";
import PersonRecord from "./PersonRecord";
import PersonAvatar from "./PersonAvatar";
import PersonRemoval from "./PersonRemoval";
import PersonRoleForm from "./PersonRoleForm";
import HierarchyTag from "./HierarchyTag";
import PersonLevelEditor from "./PersonLevelEditor";
import Sheet from "./Sheet";
import { HIERARCHY_LEVELS } from "../lib/community-hierarchy.mjs";
import { indexLetter, roleLabel, roleNote, type Person } from "../lib/people-look";
import { firstName } from "../lib/request-look";
import "./request-care.css";
import "./people.css";

type Me = {
  id: number;
  nome: string;
  email: string;
  telefone?: string | null;
  foto_perfil?: string | null;
  data_nascimento?: string | null;
  endereco?: string | null;
  celula_vinculada?: string | null;
  ministerio?: string | null;
  papel: string;
  oficial: number;
  titulo_oficial: string;
  owner_verified?: number;
};

type PeopleCounts = {
  membros: number;
  oficiais: number;
  oficiaisSemTitulo: number;
  niveis?: number[];
};

type PeopleResponse = {
  me: Me | null;
  people: Person[];
  // Posição do último item do lote. Nulo quando não há mais ninguém depois.
  nextCursor?: string | null;
  // Totais da comunidade inteira, não do lote carregado.
  counts?: PeopleCounts;
  canViewPeople: boolean;
  canManage: boolean;
  canDeleteGlobal?: boolean;
  canRemoveCommunity?: boolean;
  canEditSelfHierarchy?: boolean;
  permissionCatalog?: string[];
  // Nível em que cada acesso começa. Nulo: a comunidade usa as regras antigas.
  hierarchy?: Record<string, number> | null;
  highestLevel?: number | null;
  canGrantExceptions?: boolean;
  canDefineHierarchy?: boolean;
  canInvite?: boolean;
  canAssignBishop?: boolean;
  error?: string;
};

export default function PeopleWorkspace({
  communityName,
  mode = "manage",
  selfLinks = [],
}: {
  communityName: string;
  mode?: "self" | "manage";
  selfLinks?: Array<{ label: string; href: string }>;
}) {
  const [data, setData] = useState<PeopleResponse>({
    me: null,
    people: [],
    canViewPeople: false,
    canManage: false,
  });
  const [pending, setPending] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadFailure, setLoadFailure] = useState<{key: string; cursor: string | null; message: string} | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const loadedQueryRef = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const profileSavingRef = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState<"todos" | "membros" | "oficiais">("todos");
  const [record, setRecord] = useState<Person | null>(null);
  const [search, setSearch] = useState("");
  const [participation, setParticipation] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [level, setLevel] = useState(-1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [options, setOptions] = useState<Person | null>(null);
  const [editing, setEditing] = useState<Person | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const queryKey = JSON.stringify([tab, search.trim(), participation, level]);
  const currentFailure = loadFailure?.key === queryKey ? loadFailure : null;
  const loading = pending || (loadedKey !== queryKey && !currentFailure);
  const listError = currentFailure && !currentFailure.cursor ? currentFailure.message : "";

  // `cursor` vazio recomeça a lista (troca de aba, nova busca, recarga depois de
  // uma alteração); com cursor, o lote novo é anexado ao que já está na tela.
  const load = useCallback(
    async (options: { quiet?: boolean; cursor?: string | null } = {}) => {
      const { quiet = false, cursor = null } = options;
      if (cursor && (requestRef.current || loadedQueryRef.current !== queryKey)) return;
      requestRef.current?.abort();
      const controller = new AbortController();
      requestRef.current = controller;
      if (cursor) setLoadingMore(true);
      else if (!quiet) setPending(true);
      setLoadFailure(null);
      try {
        const address = new URL("/api/pilot/pessoas", window.location.origin);
        address.searchParams.set("aba", tab);
        if (participation) address.searchParams.set("vinculo", participation);
        if (level >= 0) address.searchParams.set("nivel", String(level));
        const term = search.trim();
        if (term) address.searchParams.set("busca", term);
        if (cursor) address.searchParams.set("cursor", cursor);
        const response = await fetch(address, { cache: "no-store", signal: controller.signal });
        const result = (await response.json()) as PeopleResponse;
        if (!response.ok) {
          throw new Error(result.error || "Não foi possível carregar as pessoas.");
        }
        if (controller.signal.aborted) return;
        if (!Array.isArray(result.people)) throw new Error("Não foi possível ler a lista de pessoas.");
        setData((current) =>
          cursor
            ? { ...result, people: [...new Map([...current.people, ...result.people].map(person => [person.membership_id, person])).values()] }
            : result,
        );
        setLoadedKey(queryKey);
        loadedQueryRef.current = queryKey;
      } catch (loadError) {
        if (!controller.signal.aborted) setLoadFailure({key: queryKey, cursor, message: (loadError as Error).message});
      } finally {
        if (requestRef.current === controller) {
          requestRef.current = null;
          setLoadingMore(false);
          setPending(false);
        }
      }
    },
    [search, tab, participation, level, queryKey],
  );

  // A busca agora roda no banco, então cada tecla viraria uma consulta; o
  // intervalo abaixo espera a digitação parar antes de recomeçar a lista.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), search ? 300 : 0);
    return () => { window.clearTimeout(timer); requestRef.current?.abort(); requestRef.current = null; };
  }, [load, search]);

  // A aba e a busca são resolvidas no servidor, então o que chega já é o
  // resultado filtrado: filtrar de novo aqui esconderia gente do lote seguinte.
  const filtered = loadedKey === queryKey && !listError ? data.people : [];
  const pagedPeople = filtered;

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileSavingRef.current) return;
    profileSavingRef.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/pilot/pessoas/perfil", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const result = (await response.json()) as { error?: string; profile?: Pick<Me, "id" | "telefone" | "data_nascimento" | "endereco" | "ministerio"> };
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível atualizar o perfil.");
      }
      setMessage("Seu perfil foi atualizado.");
      if (result.profile) {
        const profile = result.profile;
        requestRef.current?.abort();
        requestRef.current = null;
        setPending(false);
        setLoadingMore(false);
        setData(current => ({ ...current,
          me: current.me?.id === profile.id ? { ...current.me, ...profile } : current.me,
          people: current.people.map(person => person.usuario_id === profile.id ? { ...person, telefone: profile.telefone } : person),
        }));
      } else await load({ quiet: true });
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      profileSavingRef.current = false;
      setSaving(false);
    }
  }

  function openChat(userId: number) {
    setRecord(null); setOptions(null);
    window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId } }));
  }
  const saved = async (text: string) => { setEditing(null); setRecord(null); setError(""); setMessage(text); await load({ quiet: true }); };
  function removed(person: Person, text: string) {
    setRemoving(null); setError(""); setMessage(text);
    setData((current) => ({ ...current, people: current.people.filter((item) => item.membership_id !== person.membership_id) }));
    void load({ quiet: true });
  }
  const startEdit = (person: Person) => { setOptions(null); setRecord(null); setEditing(person); };
  const startRemoval = (person: Person) => { setOptions(null); setRecord(null); setRemoving(person); };
  const clearFilters = () => { setSearch(""); setTab("todos"); setParticipation(""); setLevel(-1); };

  if (loading && mode === "self" && !data.me) {
    return (
      <section className="people-workspace">
        <InternalSkeleton label="Carregando seu perfil…" variant="list"/>
      </section>
    );
  }

  if (mode === "self") {
    if (listError && !data.me) return <section className="directory-load-error"><p role="alert">{listError}</p><button type="button" onClick={() => void load()}>Tentar novamente</button></section>;
    return (
      <SelfProfile
        me={data.me}
        saving={saving}
        error={error}
        message={message}
        onSubmit={saveProfile}
        refreshError={listError}
        onRetry={() => void load({ quiet: true })}
        refreshing={pending}
        links={selfLinks}
      />
    );
  }

  // Os totais são da comunidade inteira; `data.people` só tem o lote carregado.
  const totals = data.counts || { membros: 0, oficiais: 0, oficiaisSemTitulo: 0 };
  const everyone = totals.membros + totals.oficiais;
  const levelCounts = totals.niveis || [];
  const sheetFilters = (tab !== "todos" ? 1 : 0) + (participation ? 1 : 0);
  const filtering = Boolean(search || participation || tab !== "todos" || level >= 0);
  const plain = !participation && tab === "todos" && level < 0;
  // Em lista curta, o índice por letra só gastaria tela.
  const indexed = filtered.length > 15;
  const editLabel = data.hierarchy ? "Mudar nível" : "Editar função";
  const people = `${filtered.length} ${filtered.length === 1 ? "pessoa" : "pessoas"}${data.nextCursor ? ", e há mais" : ""}`;
  return (
    <section className="people-directory rq pp">
      <header className="pp-head">
        <div><h1>Pessoas</h1><p>{data.counts ? `${everyone} ${everyone === 1 ? "pessoa" : "pessoas"} em ${communityName}` : communityName}</p></div>
        {data.canInvite && <a href="/painel?view=configuracoes&assunto=acessos"><AppIcon name="plus" size={18} />Convidar</a>}
      </header>

      {(message || error) && (
        <TransientFeedback className={`operations-feedback ${error ? "error" : ""}`} role="status">
          {error || message}
        </TransientFeedback>
      )}

      <div className="rq-tools">
        <label className="rq-search"><span className="rq-hidden">Buscar pessoa</span><AppIcon name="search" size={20} />
          <input type="search" value={search} maxLength={80} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, e-mail ou telefone" /></label>
        <button type="button" className="rq-filter" aria-label={sheetFilters ? `Filtros, ${sheetFilters} em uso` : "Filtros"} onClick={() => setFiltersOpen(true)}><AppIcon name="filter" size={21} />{sheetFilters > 0 && <i>{sheetFilters}</i>}</button>
      </div>
      <div className="rq-chips pp-levels" role="group" aria-label="Filtrar por nível">
        <button type="button" aria-pressed={plain} onClick={() => { setTab("todos"); setParticipation(""); setLevel(-1); }}>Todas {data.counts && <span>{everyone}</span>}</button>
        {[5, 4, 3, 2, 1, 0].filter((item) => levelCounts[item] || level === item).map((item) => <button key={item} type="button" data-h={item || undefined} aria-pressed={level === item} onClick={() => setLevel(level === item ? -1 : item)}>{HIERARCHY_LEVELS[item].label} <span>{levelCounts[item] || 0}</span></button>)}
        <button type="button" aria-pressed={participation === "com-escala"} onClick={() => setParticipation(participation === "com-escala" ? "" : "com-escala")}>Com escala</button>
        <button type="button" aria-pressed={participation === "sem-ministerio"} onClick={() => setParticipation(participation === "sem-ministerio" ? "" : "sem-ministerio")}>Sem ministério</button>
      </div>

      <div className="pp-bar">
        <p className="rq-live" role="status">{!loading && !listError && <>{people}{search.trim() && ` na busca por “${search.trim()}”`}</>}</p>
        {filtering && <button type="button" onClick={clearFilters}>Limpar filtros</button>}
        <nav aria-label="Atalhos de pessoas">
          {data.canDefineHierarchy && <a href="/painel?view=configuracoes&assunto=hierarquia">{data.hierarchy ? "Hierarquia" : "Definir a hierarquia"}</a>}
          <a href="/painel?view=relatorios">Relatórios</a>
        </nav>
      </div>
      {loading && <InternalSkeleton label="Buscando pessoas…" variant="list"/>}
      {listError && <div className="v-note bad rq-fail" role="alert"><AppIcon name="alert" size={20} /><span>{listError}</span><button type="button" onClick={() => void load()}>Tentar novamente</button></div>}
      {!loading && !listError && <>
        <ul className="pp-list">
          {pagedPeople.map((person, index) => {
            const letter = indexLetter(person.nome);
            const note = roleNote(person);
            const self = data.me?.id === person.usuario_id;
            return <li key={person.membership_id} className="pp-row">
              {indexed && (!index || indexLetter(pagedPeople[index - 1].nome) !== letter) && <span className="pp-letter" aria-hidden="true">{letter}</span>}
              <button type="button" className="rq-line" onClick={() => setRecord(person)} aria-label={`Abrir ficha de ${person.nome}`} aria-describedby={`people-identity-${person.membership_id}`}>
                <PersonAvatar person={person} />
                <span className="pp-who">
                  <b><VerifiedOwnerName name={person.nome} verified={Boolean(person.owner_verified)} />{self && <em>Você</em>}</b>
                  <small id={`people-identity-${person.membership_id}`}>
                    {person.oficial ? person.titulo_oficial?.trim() ? <HierarchyTag title={person.titulo_oficial} /> : <span className="pp-warn">Sem título</span> : null}
                    {note && <span className="pp-role">{note}</span>}
                    <span>{person.ministerios || "Sem ministério"}</span>
                    {Number(person.proximas_escalas) > 0 && <span className="pp-next"><AppIcon name="cal" size={14} />{person.proximas_escalas}<span className="rq-hidden"> próximas escalas</span></span>}
                  </small>
                </span>
                <span className="pp-contact"><span>{person.email}</span><span>{person.telefone || "Sem telefone"}</span></span>
              </button>
              <button type="button" className="pp-options" aria-label={`Opções de ${person.nome}`} aria-haspopup="dialog" onClick={() => setOptions(person)}><AppIcon name="more" size={22} /></button>
            </li>;
          })}
        </ul>
        {!filtered.length && <div className="rq-empty"><AppIcon name="people" size={30} /><b>Nenhuma pessoa encontrada</b><p>{filtering ? "Ajuste a busca ou limpe os filtros." : "Quem entrar na comunidade aparece aqui."}</p></div>}
      </>}

      {!loading && !listError && data.nextCursor && (
        <nav className="pp-more" aria-label="Paginação de pessoas">
          {currentFailure?.cursor && <p role="alert">{currentFailure.message} As pessoas já carregadas continuam disponíveis.</p>}
          <button type="button" className="rq-more-btn" disabled={loadingMore} onClick={() => void load({ cursor: data.nextCursor, quiet: true })}>
            {loadingMore ? "Carregando…" : currentFailure?.cursor ? "Tentar carregar mais" : "Carregar mais"}
          </button>
        </nav>
      )}

      {filtersOpen && <Sheet title="Filtrar pessoas" onClose={() => setFiltersOpen(false)}>
        <div className="v-sheet-body rq-body">
          <div className="rq-options tight" role="group" aria-label="Quem mostrar">{([["todos", "Todas as pessoas", everyone], ["membros", "Somente membros", totals.membros], ["oficiais", "Somente oficiais", totals.oficiais]] as const).map(([value, label, count]) =>
            <button key={value} type="button" className="rq-option pp-choice" aria-pressed={tab === value} onClick={() => setTab(value)}><span><b>{label}</b></span><small>{count}</small><i className="rq-radio" /></button>)}</div>
          <h3>Acompanhamento</h3>
          <div className="rq-options tight" role="group" aria-label="Acompanhamento">{([["", "Todos os vínculos"], ["sem-ministerio", "Sem ministério ativo"], ["com-escala", "Com próximas escalas"], ["sem-titulo", `Oficiais sem título (${totals.oficiaisSemTitulo})`]] as const).map(([value, label]) =>
            <button key={value} type="button" className="rq-option pp-choice" aria-pressed={participation === value} onClick={() => setParticipation(value)}><span><b>{label}</b></span><i className="rq-radio" /></button>)}</div>
        </div>
        <footer className="v-sheet-foot"><button type="button" className="v-btn" onClick={clearFilters}>Limpar</button><button type="button" className="v-btn act" onClick={() => setFiltersOpen(false)}>Ver pessoas</button></footer>
      </Sheet>}

      {options && <Sheet title={options.nome} onClose={() => setOptions(null)}>
        <div className="v-sheet-body rq-body"><div className="rq-options tight">
          <button type="button" className="rq-option" onClick={() => { const person = options; setOptions(null); setRecord(person); }}><span className="rq-icon"><AppIcon name="note" size={21} /></span><span><b>Ver ficha</b></span><AppIcon name="next" size={18} /></button>
          {data.me?.id !== options.usuario_id && <button type="button" className="rq-option" onClick={() => openChat(options.usuario_id)}><span className="rq-icon"><AppIcon name="chat" size={21} /></span><span><b>Mensagem</b></span><AppIcon name="next" size={18} /></button>}
          {options.canEditHierarchy && <button type="button" className="rq-option" onClick={() => startEdit(options)}><span className="rq-icon v"><AppIcon name="star" size={21} /></span><span><b>{editLabel}</b></span><AppIcon name="next" size={18} /></button>}
          {options.canRemove && <button type="button" className="rq-option pp-danger" onClick={() => startRemoval(options)}><span className="rq-icon"><AppIcon name="trash" size={21} /></span><span><b>Remover pessoa</b></span></button>}
        </div></div>
      </Sheet>}

      {record && <PersonRecord key={record.membership_id} person={record} levels={data.hierarchy || null} self={data.me?.id === record.usuario_id} editLabel={editLabel}
        onClose={() => setRecord(null)} onMessage={() => openChat(record.usuario_id)} onEdit={() => startEdit(record)} onRemove={() => startRemoval(record)} />}
      {editing && (data.hierarchy
        ? <Sheet title={`Nível de ${firstName(editing.nome)}`} onClose={() => setEditing(null)}>
          <PersonLevelEditor person={editing} levels={data.hierarchy} highest={data.highestLevel ?? 0} canGrantExceptions={Boolean(data.canGrantExceptions)} onCancel={() => setEditing(null)} onSaved={saved} />
        </Sheet>
        : <PersonRoleForm person={editing} catalog={data.permissionCatalog || []} canAssignBishop={Boolean(data.canAssignBishop)} onSaved={saved} onClose={() => setEditing(null)} />)}
      {removing && <PersonRemoval person={removing} canDeleteGlobal={Boolean(data.canDeleteGlobal)} onRemoved={(text) => removed(removing, text)} onClose={() => setRemoving(null)} />}
    </section>
  );
}

function SelfProfile({
  me,
  saving,
  error,
  message,
  onSubmit,
  refreshError,
  onRetry,
  refreshing,
  links,
}: {
  me: Me | null;
  saving: boolean;
  error: string;
  message: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  refreshError: string;
  onRetry: () => void;
  refreshing: boolean;
  links: Array<{ label: string; href: string }>;
}) {
  if (!me) {
    return <div className="pilot-empty-state">Perfil indisponível.</div>;
  }
  return (
    <section className="self-profile-workspace rq pp">
      <header className="pp-me">
        <PersonAvatar person={me} size={76} />
        <div><h1><VerifiedOwnerName name={me.nome} verified={Boolean(me.owner_verified)} /></h1>
          <p>{me.oficial && me.titulo_oficial ? <HierarchyTag title={me.titulo_oficial} /> : <span>{roleLabel(me.papel)}</span>}<span>{me.email}</span></p></div>
      </header>
      {links.length > 0 && <nav className="pp-links" aria-label="Minha participação">{links.map(link => <a key={link.href} href={link.href}>{link.label}<AppIcon name="next" size={17} /></a>)}</nav>}
      {refreshError && <div className="v-note bad rq-fail" role="alert"><AppIcon name="alert" size={20} /><span>Não foi possível atualizar a consulta do perfil. Seu preenchimento continua abaixo. {refreshError}</span><button type="button" disabled={refreshing} onClick={onRetry}>Tentar novamente</button></div>}
      <div className="pp-mine">
        <form className="pp-form" onSubmit={onSubmit}>
          <h2>Meus dados de contato</h2>
          <label className="v-field">Telefone
            <input name="telefone" type="tel" autoComplete="tel" maxLength={30} defaultValue={me.telefone || ""} />
          </label>
          <label className="v-field">Data de nascimento
            <input name="dataNascimento" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} defaultValue={me.data_nascimento || ""} />
          </label>
          <label className="v-field">Endereço
            <input name="endereco" autoComplete="street-address" maxLength={180} defaultValue={me.endereco || ""} />
          </label>
          <input type="hidden" name="ministerio" value={me.ministerio || ""} />
          <button className="v-btn act" disabled={saving}>{saving ? "Salvando…" : "Salvar meus dados"}</button>
          {error && <p className="v-note bad" role="alert"><AppIcon name="alert" size={20} /><span>{error} Seus dados preenchidos foram mantidos para tentar novamente.</span></p>}
          {message && <p className="v-note" role="status"><AppIcon name="check" size={20} /><span>{message}</span></p>}
        </form>
        <section aria-labelledby="self-memberships-title">
          <h2 id="self-memberships-title">Meus vínculos na comunidade</h2>
          <dl className="pp-facts"><div><dt>Célula</dt><dd>{me.celula_vinculada || "Você ainda não está em uma célula."}</dd></div><div><dt>Ministérios</dt><dd>{me.ministerio || "Você ainda não está em um ministério."}</dd></div></dl>
          <p className="pp-mute">Quem cuida de cada área atualiza estas informações.</p>
        </section>
      </div>
    </section>
  );
}
