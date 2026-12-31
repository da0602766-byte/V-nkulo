"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import SafeImage from "../../components/SafeImage";
import { useWorkspaceDraft } from "../../components/WorkspaceDrafts";
import { ask, isAbort } from "../api";
import { Av, HqM, HqT, type Face } from "../face";
import { accessLabel, AccessSheet } from "../Hier";
import { k } from "../k";
import { usePhoto } from "../manage/Photo";
import { useParam, visit } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { moment } from "../time";
import { Block, Btn, Empty, Ic, Item, Note, Opt, Tag, Tog, Wait } from "../ui";
import { connectDrive, readStorage, saveStorage, type Provider, type StorageData } from "./Drive";
import FilesSheet, { useLocalFiles } from "./Files";
import { OPEN_INTRO } from "./Welcome";

type Extra = { id: string; label: string; type: "text" | "tel" | "number" | "date" | "textarea"; placeholder: string; required: boolean; value: string; private: boolean };
type Profile = { nome: string; email: string; telefone: string; dataNascimento: string; endereco: string; fotoPerfil: string; criadoEm: string; biografia: string };
type Form = { nome: string; nas: string; bio: string; fields: Record<string, string>; hidden: Record<string, boolean> };
type Loaded = { account: Profile; fields: Extra[] };
const formOf = ({ account, fields }: Loaded): Form => ({ nome: account.nome, nas: account.dataNascimento, bio: account.biografia, fields: Object.fromEntries(fields.map((field) => [field.id, field.value])), hidden: Object.fromEntries(fields.map((field) => [field.id, field.private])) });
const day = (value: string) => { const date = moment(value); return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }); };
const isCep = (id: string) => id.toLowerCase().includes("cep");
const MOVE: Record<string, string> = { COMPLETE: "Histórico já está no Drive", IN_PROGRESS: "Histórico sendo levado para o Drive", FAILED: "A cópia do histórico precisa de revisão" };

/** Perfil e conta: foto, dados, privacidade e onde ficam os arquivos da pessoa. */
export default function Account({ person, keys, onSaved }: { person?: Face; keys?: string[]; onSaved?: (change: { nome: string; foto: string }) => void }) {
  const [data, setData] = useState<Loaded | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [form, setForm] = useState<Form | null>(null);
  const [storage, setStorage] = useState<StorageData | null>(null), [storageError, setStorageError] = useState(""), [open, setOpen] = useState<"" | "dados" | "acessos" | "arquivos" | "destino" | "drive" | "comunidade" | "foto">("");
  const local = useLocalFiles(storage?.userId || 0, storage?.profilePhoto || ""), greeted = useRef(false);
  const dirty = Boolean(data && form && JSON.stringify(form) !== JSON.stringify(formOf(data)));
  useWorkspaceDraft(dirty, "Perfil e conta");
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    ask<Loaded>("/api/conta/perfil", { signal, fallback: "Não foi possível carregar sua conta." }).then((result) => { const loaded = { account: result.account, fields: result.fields || [] }; setData(loaded); setForm((current) => current || formOf(loaded)); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    readStorage(signal).then((result) => { setStorage(result); setStorageError(""); }).catch((cause) => { if (!isAbort(cause)) setStorageError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  // O Google devolve o resultado no endereço. Mostra uma vez e limpa.
  useEffect(() => {
    const params = new URL(window.location.href).searchParams, failure = params.get("googleErro"), connected = params.get("google") === "connected";
    if (greeted.current || (!failure && !connected)) return;
    greeted.current = true;
    if (failure) sayError(failure); else say({ i: "check", snd: "ok", t: "Google Drive conectado", s: "O que o Vínkulo criar fica na sua Conta Google" });
    visit({ google: null, googleErro: null }, "none", true);
  }, []);
  const again = useCallback(async () => setStorage(await readStorage()), []);
  // O aviso de Drive cheio abre direto a limpeza.
  const [cleaning, setCleaning] = useState(false), called = useParam("espaco") === "1";
  useEffect(() => {
    if (!called || !storage) return;
    const timer = window.setTimeout(() => { setCleaning(true); setOpen("arquivos"); visit({ espaco: null }, "none", true); }, 0);
    return () => window.clearTimeout(timer);
  }, [called, storage]);

  const store = async (next: Form, photo: string) => {
    const { account } = data!;
    // Telefone e endereço vão juntos para que um campo desligado não apague o que já existe.
    await ask("/api/conta/perfil", { method: "PATCH", body: { nome: next.nome.trim(), dataNascimento: next.nas, biografia: next.bio, telefone: account.telefone, endereco: account.endereco, fotoPerfil: photo, fields: next.fields, privacy: next.hidden }, fallback: "Não foi possível salvar sua conta." });
    const saved = { account: { ...account, nome: next.nome.trim(), dataNascimento: next.nas, biografia: next.bio, fotoPerfil: photo }, fields: data!.fields.map((field) => ({ ...field, value: next.fields[field.id] || "", private: Boolean(next.hidden[field.id]) })) };
    setData(saved);
    onSaved?.({ nome: saved.account.nome, foto: photo });
    return saved;
  };
  // A foto grava na hora, sem levar junto o que ainda está sendo digitado.
  const savePhoto = async (photo: string) => { await store(formOf(data!), photo); say({ i: "check", snd: "ok", t: photo ? "Foto atualizada" : "Foto removida" }); void again().catch(() => undefined); };
  const photo = usePhoto("profile-photo", savePhoto);

  if (error && !data) return <Empty i="alert" t="Sua conta não abriu" s={error}><Btn c="s" onClick={() => setTurn(turn + 1)}>Tentar de novo</Btn></Empty>;
  if (!data || !form) return <Wait label="Carregando sua conta" rows={6} />;
  const { account, fields } = data, me: Face = { ...(person || { id: 0 }), nome: account.nome, foto: account.fotoPerfil } as Face, connected = Boolean(storage?.google?.connected);
  const rows: [string, string, boolean?][] = [["Nascimento", day(account.dataNascimento)], ...fields.map((field): [string, string, boolean] => [field.label, field.type === "date" ? day(field.value) : field.value, field.private])];
  const choose = (change: Partial<{ provider: Provider; recent: boolean }>) => saveStorage({ provider: change.provider || storage!.preference.provider, autoLoadRecent: change.recent ?? Boolean(storage!.preference.auto_load_recent), autoDownloadFiles: Boolean(storage!.preference.auto_download_files) }).then(again);
  return <div className={k("narrow")}>{photo.slot}
    <div className={k("hero-p")}><button type="button" className={k("av-ed")} disabled={photo.busy} aria-label={account.fotoPerfil ? "Sua foto: trocar ou remover" : "Colocar uma foto"} aria-busy={photo.busy || undefined} onClick={() => account.fotoPerfil ? setOpen("foto") : photo.pick()}><Av p={me} z={92} /><span><Ic n="cam" s={17} /></span></button><h2>{account.nome}</h2>{person && <HqT p={me} />}<p className={k("mute")} style={{ marginTop: 6 }}>{photo.busy ? "Enviando a foto" : account.email}</p></div>
    {person && keys && <button type="button" className={k("hqhe")} aria-haspopup="dialog" onClick={() => setOpen("acessos")}><span className={k("hqst")}><HqM h={person.h || 0} z={30} /></span><span className={k("g")}><b className={k("b")}>Seus acessos</b><span className={k("mute sm")} style={{ display: "block" }}>{keys.slice(0, 2).map(accessLabel).join(", ") || "O essencial da comunidade"}</span></span><Ic n="next" s={17} c="mute" /></button>}
    <Block t="Seus dados" link={<button type="button" className={k("link")} aria-haspopup="dialog" onClick={() => setOpen("dados")}>{dirty ? "Continuar" : "Editar"}</button>}>
      {dirty && <div style={{ marginBottom: 10 }}><Note c="warn" i="edit">Há alterações que você ainda não salvou.</Note></div>}
      {account.biografia && <p style={{ color: "var(--ink2)", marginBottom: 6, whiteSpace: "pre-line" }}>{account.biografia}</p>}
      <dl className={k("kv")}>{rows.map(([label, value, hidden]) => <div key={label}><dt>{hidden && <><Ic n="lock" s={14} /><span className={k("vh")}>Privado: </span> </>}{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl>
    </Block>
    <Block t="Fotos e arquivos" id="storage-privacy-title">{storageError && !storage ? <Empty i="alert" t="Seus arquivos não abriram" s={storageError}><Btn c="s" onClick={() => setTurn(turn + 1)}>Tentar de novo</Btn></Empty> : !storage ? <Wait label="Carregando arquivos" rows={3} /> : <>
      <div className={k("list")}><Item i="note" t="Meus arquivos" s={local === null ? "Procurando neste aparelho" : local.length ? `${local.length} ${local.length === 1 ? "guardado" : "guardados"} neste aparelho` : "Nenhum guardado neste aparelho"} onClick={() => setOpen("arquivos")} />
        <Item i="link" ic={connected ? "ok" : ""} t="Google Drive" s={connected ? storage.google!.email : storage.googleAvailable ? "Leve seus arquivos para outros aparelhos" : "Ainda não ativado nesta plataforma"} end={connected ? <Tag c="ok">Conectado</Tag> : undefined} onClick={() => setOpen("drive")} />
        <Item i="in" t="Guardar arquivos novos em" s={storage.preference.provider === "GOOGLE_DRIVE" ? "Google Drive" : "Neste aparelho"} onClick={() => setOpen("destino")} />
        {storage.canConfigureCommunity && <Item i="sala" t="Drive da comunidade" s={storage.communityStorage ? MOVE[storage.communityStorage.status_migracao] || "Pasta pronta" : "Publicações e capas precisam desta pasta"} end={storage.communityStorage ? undefined : <Tag c="warn">Criar</Tag>} onClick={() => setOpen("comunidade")} />}</div>
      <div className={k("card")} style={{ padding: "4px 16px", marginTop: 10 }}><Tog t="Carregar os recentes sozinho" s="Mostra mensagens recentes e prévias leves ao abrir cada área" on={Boolean(storage.preference.auto_load_recent)} go={(recent) => { setStorage({ ...storage, preference: { ...storage.preference, auto_load_recent: recent ? 1 : 0 } }); choose({ recent }).catch((cause) => { setStorage(storage); sayError(cause); }); }} /></div></>}
    </Block>
    <Block t="Mais"><div className={k("list")}>{person && <><Item i="som" t="Sons e avisos" s="O que toca neste aparelho" onClick={() => window.dispatchEvent(new CustomEvent("vinkulo:open-sounds"))} /><Item i="play" t="Rever a apresentação" s="Um passeio rápido pelo Vínkulo" onClick={() => window.dispatchEvent(new Event(OPEN_INTRO))} /></>}
      <Item i="info" t="Ajuda e sugestões" s="Fale com a equipe do Vínkulo" onClick={() => window.dispatchEvent(new CustomEvent("vinkulo:open-help"))} /><Item i="lock" t="Privacidade" s="Como seus dados são tratados" href="/privacidade" /></div></Block>

    {open === "foto" && <Sheet t="Sua foto" onClose={() => setOpen("")}><div style={{ display: "grid", placeItems: "center", marginBottom: 16 }}>{account.fotoPerfil && <SafeImage src={account.fotoPerfil} alt="Sua foto de perfil" style={{ width: 200, height: 200, borderRadius: 40, objectFit: "cover" }} />}</div>
      <div className={k("stack")} style={{ gap: 10 }}><Btn c="w" i="cam" onClick={() => { setOpen(""); photo.pick(); }}>Trocar foto</Btn><Btn c="bad w" i="trash" run={async () => { await savePhoto(""); return () => setOpen(""); }}>Remover</Btn></div></Sheet>}
    {open === "acessos" && person && <AccessSheet mine p={me} keys={keys || []} onClose={() => setOpen("")} />}
    {open === "dados" && <DataSheet data={data} form={form} setForm={setForm} dirty={dirty} onSave={async () => { const saved = await store(form, account.fotoPerfil); return () => { setForm(formOf(saved)); setOpen(""); say({ i: "check", t: "Seus dados foram salvos" }); }; }} onDrop={() => { setForm(formOf(data)); setOpen(""); }} onClose={() => setOpen("")} />}
    {storage && open === "arquivos" && <FilesSheet data={storage} local={local} cleaning={cleaning} onClose={() => { setOpen(""); setCleaning(false); }} />}
    {storage && open === "destino" && <Sheet t="Guardar arquivos novos em" onClose={() => setOpen("")}><div className={k("stack")} role="radiogroup" aria-label="Destino dos arquivos novos">
      {([["GOOGLE_DRIVE", "Google Drive", connected ? "Abre em qualquer aparelho seu." : "Conecte sua Conta Google primeiro."], ["LOCAL", "Neste aparelho", "Pode ser perdido ao limpar o navegador ou trocar de celular."]] as [Provider, string, string][]).map(([id, name, note]) => <Opt key={id} label={name} disabled={id === "GOOGLE_DRIVE" && !connected} on={storage.preference.provider === id} go={() => { void choose({ provider: id }).then(() => { setOpen(""); say({ i: "check", t: "Destino atualizado", s: name }); }).catch(sayError); }}><span className={k("g")}><b className={k("b")}>{name}</b><span className={k("mute sm")} style={{ display: "block" }}>{note}</span></span></Opt>)}</div>
      <p className={k("mute sm")} style={{ marginTop: 12 }}>Vale para o que você guardar daqui em diante. Para levar os anteriores, abra Meus arquivos.</p></Sheet>}
    {storage && open === "drive" && <DriveSheet data={storage} onChange={again} onClose={() => setOpen("")} />}
    {storage && open === "comunidade" && <CommunityDrive data={storage} onChange={again} onDrive={() => setOpen("drive")} onClose={() => setOpen("")} />}
  </div>;
}

function DataSheet({ data, form, setForm, dirty, onSave, onDrop, onClose }: { data: Loaded; form: Form; setForm: (form: Form) => void; dirty: boolean; onSave: () => Promise<() => void>; onDrop: () => void; onClose: () => void }) {
  const [today] = useState(() => new Date().toLocaleDateString("en-CA")), [errors, setErrors] = useState<Record<string, string>>({});
  const set = (id: string, value: string) => { setForm({ ...form, fields: { ...form.fields, [id]: value } }); setErrors({ ...errors, [id]: "" }); };
  const check = () => {
    const found: Record<string, string> = {}, name = form.nome.trim();
    if (name.length < 3 || !/^[A-Za-zÀ-ÿ' -]+$/.test(name)) found.nome = "Use ao menos 3 letras, só com letras, espaços, apóstrofo ou hífen.";
    data.fields.forEach((field) => {
      const value = (form.fields[field.id] || "").trim();
      if (field.required && !value) found[field.id] = "Preencha este campo.";
      else if (value && field.type === "tel" && !/^[0-9()+ .-]{10,20}$/.test(value)) found[field.id] = "Digite o telefone com DDD.";
      else if (value && isCep(field.id) && !/^[0-9. -]{8,10}$/.test(value)) found[field.id] = "Informe os 8 números do CEP.";
    });
    setErrors(found);
    const wrong = Object.keys(found)[0];
    if (wrong) document.getElementById(`eu-${wrong}`)?.focus();
    return !wrong;
  };
  const about = (id: string) => ({ id: `eu-${id}`, "aria-invalid": Boolean(errors[id]) || undefined, "aria-describedby": errors[id] ? `er-${id}` : undefined }), fault = (id: string) => errors[id] ? <span className={k("er")} id={`er-${id}`} role="alert">{errors[id]}</span> : null;
  return <Sheet t="Seus dados" onClose={onClose} foot={<>{dirty && <Btn c="s" onClick={onDrop}>Descartar</Btn>}<Btn disabled={!dirty} run={async () => check() ? onSave() : false}>Salvar</Btn></>}><div className={k("stack")} style={{ gap: 14 }}>
    <label className={k("field")}><span>Nome completo</span><input {...about("nome")} autoComplete="name" maxLength={120} value={form.nome} onChange={(event) => { setForm({ ...form, nome: event.target.value }); setErrors({ ...errors, nome: "" }); }} />{fault("nome")}</label>
    <label className={k("field")}><span>E-mail</span><input type="email" value={data.account.email} readOnly /><span className={k("mute sm")} style={{ marginTop: 6 }}>O e-mail da conta não muda por aqui.</span></label>
    <label className={k("field")}><span>Data de nascimento</span><input type="date" autoComplete="bday" max={today} value={form.nas} onChange={(event) => setForm({ ...form, nas: event.target.value })} /></label>
    <label className={k("field")}><span>Sobre você</span><textarea rows={4} maxLength={500} value={form.bio} placeholder="Sua participação e o que você gosta de fazer" onChange={(event) => setForm({ ...form, bio: event.target.value })} /><span className={k("mute sm")} style={{ marginTop: 6 }}>Quem é da mesma comunidade pode ler. {form.bio.length} de 500.</span></label>
    {data.fields.map((field) => { const value = form.fields[field.id] || "", kind = field.type === "tel" ? { inputMode: "tel" as const, autoComplete: "tel", maxLength: 20 } : isCep(field.id) ? { inputMode: "numeric" as const, autoComplete: "postal-code", maxLength: 10 } : { maxLength: field.type === "textarea" ? 800 : 250 };
      return <div key={field.id}><label className={k("field")}><span>{field.required ? field.label : `${field.label} (opcional)`}</span>{field.type === "textarea" ? <textarea {...about(field.id)} rows={3} {...kind} placeholder={field.placeholder} value={value} onChange={(event) => set(field.id, event.target.value)} /> : <input {...about(field.id)} type={field.type} {...kind} placeholder={field.placeholder} value={value} onChange={(event) => set(field.id, event.target.value)} />}{fault(field.id)}</label>
        <Tog t={<span className={k("sm")}>Manter privado<span className={k("vh")}>: {field.label}</span></span>} on={Boolean(form.hidden[field.id])} go={(on) => setForm({ ...form, hidden: { ...form.hidden, [field.id]: on } })} /></div>; })}
  </div></Sheet>;
}

const SCOPES: Record<string, string> = { openid: "Identificação da conta", email: "Endereço de e-mail", profile: "Nome e foto do perfil", "https://www.googleapis.com/auth/drive.file": "Arquivos que o Vínkulo cria no seu Drive" };
function DriveSheet({ data, onChange, onClose }: { data: StorageData; onChange: () => Promise<void>; onClose: () => void }) {
  const [sure, setSure] = useState(false), google = data.google, since = google?.connectedAt ? moment(google.connectedAt) : null;
  if (!google?.connected) return <Sheet t="Google Drive" onClose={onClose} foot={<Btn i="link" disabled={!data.googleAvailable} run={async () => { await connectDrive(); return false; }}>{google?.linked ? "Reconectar" : "Conectar"}</Btn>}>
    <p style={{ color: "var(--ink2)" }}>{data.googleAvailable ? "Suas fotos e arquivos passam a abrir em qualquer aparelho seu. O Vínkulo só enxerga o que ele mesmo criar no seu Drive." : "A equipe do Vínkulo ainda precisa ativar a conexão com o Google. Enquanto isso, você pode baixar os arquivos no aparelho."}</p>{google?.linked && <p className={k("mute sm")} style={{ marginTop: 10 }}>Conta vinculada: {google.email}</p>}</Sheet>;
  return <Sheet t="Google Drive" onClose={onClose} foot={sure ? <><Btn c="s" onClick={() => setSure(false)}>Manter</Btn><Btn c="bad" run={async () => { const result = await ask<{ remoteRevoked?: boolean }>("/api/storage/preferences", { method: "DELETE", fallback: "Não foi possível desconectar." }); await onChange(); return () => { onClose(); say({ i: "link", t: "Google Drive desconectado", s: result.remoteRevoked === false ? "O Google não confirmou. Confira as conexões na sua Conta Google" : "Seus arquivos novos voltam a ficar neste aparelho", d: 5200 }); }; }}>Desconectar</Btn></> : <Btn c="s" onClick={() => setSure(true)}>Desconectar</Btn>}>
    {sure ? <Note c="warn" i="alert">O que já está no seu Drive continua lá, mas o Vínkulo deixa de acessar. Imagens suas podem parar de abrir para a comunidade.</Note>
      : <dl className={k("kv")}><div><dt>Conta</dt><dd>{google.email}</dd></div><div><dt>Conectado em</dt><dd>{since && !Number.isNaN(since.getTime()) ? since.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Não informado"}</dd></div><div><dt>O que o Vínkulo acessa</dt><dd>{google.scopes.split(/\s+/).filter(Boolean).map((item) => SCOPES[item] || item).join(", ") || "Não informado"}</dd></div></dl>}</Sheet>;
}

function CommunityDrive({ data, onChange, onDrive, onClose }: { data: StorageData; onChange: () => Promise<void>; onDrive: () => void; onClose: () => void }) {
  const connected = Boolean(data.google?.connected), folder = data.communityStorage;
  const create = async () => { await ask("/api/storage/community", { method: "POST", fallback: "Não foi possível criar a pasta da comunidade." }); await onChange(); return () => say({ i: "check", t: "Pasta da comunidade criada", s: "Publicações e capas passam a usar esta pasta" }); };
  const migrate = async () => {
    let complete = false, moved = 0;
    try {
      for (let turn = 0; turn < 10 && !complete; turn += 1) {
        const result = await ask<{ migratedChats?: number; migratedMedia?: number; complete?: boolean }>("/api/storage/migrate", { method: "POST", fallback: "Não foi possível levar o histórico." }), now = Number(result.migratedChats || 0) + Number(result.migratedMedia || 0);
        moved += now; complete = result.complete === true;
        if (!complete && !now) break;
      }
    } finally { await onChange().catch(() => undefined); } // se o acesso caiu no caminho, a tela já mostra Reconectar
    return () => say({ i: "check", t: complete ? "Histórico completo no Drive" : "Parte do histórico foi levada", s: `${moved} ${moved === 1 ? "item conferido" : "itens conferidos"}${complete ? "" : ". Toque de novo para continuar"}`, d: 5200 });
  };
  const action = !connected ? <Btn i="link" onClick={onDrive}>Conectar meu Drive</Btn> : !folder ? <Btn i="plus" run={create}>Criar pasta</Btn> : folder.status_migracao !== "COMPLETE" ? <Btn i="share" run={migrate}>Levar o histórico agora</Btn> : undefined;
  return <Sheet t="Drive da comunidade" onClose={onClose} foot={action}><div className={k("stack")} style={{ gap: 12 }}>
    <p style={{ color: "var(--ink2)" }}>{folder ? `Pasta criada por ${folder.proprietario_nome}. ${MOVE[folder.status_migracao] || "O histórico ainda não foi levado"}.` : "As fotos das publicações e as capas da comunidade ficam em uma pasta no Drive de quem a cria."}</p>
    <Note i="lock">Cada item é conferido no Drive antes de sair da plataforma. Mensagens privadas não entram: elas são apagadas toda semana.</Note></div></Sheet>;
}
