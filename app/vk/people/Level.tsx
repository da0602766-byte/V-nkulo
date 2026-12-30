"use client";
import { useState } from "react";
import { GOVERNED_PERMISSIONS, HIERARCHY_KEYS, HIERARCHY_LEVELS, parseAccessExceptions } from "../../lib/community-hierarchy.mjs";
import { formatOfficialTitle } from "../../lib/official-badge";
import { PERMISSION_LABELS } from "../../lib/people-look";
import { ask } from "../api";
import { Av, first, HqPk, LEVELS } from "../face";
import { ACCESS_ICON, accessLabel, countAccess, fromLevel, isPrivate } from "../Hier";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Note, Tog } from "../ui";
import { abilities, isAdmin, leads as isLeader, levelOf, personFace, SERVICES, serviceTitle, titleFor, total, type People, type Person } from "./model";
import { GROUPS, PRESETS } from "./presets";

type Draft = { level: number; title: string; side: number; service: string; leads: boolean; admin: boolean; extra: string[] };
const same = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
const FEMALE = ["DIACONISA", "PRESBÍTERA", "PASTORA", "BISPA", "SECRETÁRIA", "COORDENADORA DE MINISTÉRIO", "SUPERVISORA DE CÉLULAS", "MISSIONÁRIA", "GESTORA DE CUIDADO"];

/** O que o servidor entende, nos dois formatos: com e sem a hierarquia salva. */
function payload(person: Person, draft: Draft, ladder: boolean, owner: boolean) {
  const { level, title, service, leads, admin, extra } = draft;
  if (ladder) return { membershipId: person.membership_id, nivel: level, titulo: level ? title : service || (leads ? "LÍDER" : ""), lidera: leads, ...(level ? { funcao: service } : {}),
    ...(owner && !person.communityOwner ? { acessos: extra } : {}), ...(owner && !person.communityOwner && person.papel !== "SUPERADMIN" && admin !== isAdmin(person.papel) ? { administra: admin } : {}) };
  const titulo = level ? title : service || (leads || admin ? "LÍDER" : ""), oficial = Boolean(titulo);
  return { membershipId: person.membership_id, oficial, titulo, funcao: level ? service : "", permissions: oficial ? extra : [],
    papel: person.papel === "SUPERADMIN" ? person.papel : admin ? "ADMIN_COMUNIDADE" : level > 3 ? "PASTOR" : leads ? "LIDER" : "MEMBRO" };
}

/** Mudar o nível, a função e o que só esta pessoa pode fazer. */
export default function LevelSheet({ person, data, onSaved, onClose }: { person: Person; data: People; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const levels = data.hierarchy || null, ladder = Boolean(levels), owner = Boolean(data.canGrantExceptions), roles = data.assignableRoles || [];
  const own = Boolean(person.communityOwner), before = levelOf(person), mine = data.me?.id === person.usuario_id;
  const start = (): Draft => { const current = String(person.titulo_oficial || "").trim().toUpperCase(), service = serviceTitle(person), side = +(FEMALE.includes(current) || FEMALE.includes(service));
    return { level: before, title: before ? titleFor(before, current) : "", side, service, leads: isLeader(person), admin: isAdmin(person.papel),
      extra: ladder ? parseAccessExceptions(person.permissoes) : person.permissoes.split(",").map((item) => item.trim()).filter((item) => PERMISSION_LABELS[item]) }; };
  const [origin] = useState(start);
  const [draft, setDraft] = useState(start);
  const [more, setMore] = useState(false);
  const put = (change: Partial<Draft>) => { snd("toque"); setDraft((current) => ({ ...current, ...change })); };
  const { level, title, side, service, leads, admin, extra } = draft;
  const top = ladder ? data.highestLevel ?? 0 : !roles.includes("PASTOR") ? 3 : data.canAssignBishop ? 5 : 4;
  const titles: readonly string[] = HIERARCHY_LEVELS[level].titles, kind = SERVICES.find((item) => item.titles.includes(service)), named = level > 0 || Boolean(service) || leads;
  const state = (value: Draft, name: string, permissions: string[]) => ({ titulo_oficial: value.level ? name : value.service || (value.leads ? "LÍDER" : ""), papel: own || person.papel === "SUPERADMIN" ? person.papel : value.admin ? "ADMIN_COMUNIDADE" : value.level > 3 ? "PASTOR" : value.leads ? "LIDER" : "MEMBRO", permissoes: permissions.join(","), communityOwner: own });
  // No nível, uma liberação individual só pesa quando ele ainda não dá o acesso.
  const grantable = (key: string, at = level) => ladder && !own && (admin ? key === "pas" : levels![key] > at);
  const active = ladder ? (named ? extra.filter((key) => grantable(key)) : []) : named || admin ? extra : [];
  const encode = (list: string[]) => ladder ? list.map((key) => `hq:${key}`) : list;
  const was = abilities({ ...person }, levels), now = abilities(state(draft, title, encode(active)), levels);
  const label = (key: string) => PERMISSION_LABELS[key] || accessLabel(key);
  const plus = [...now.filter((key) => !was.includes(key)), ...(ladder ? [] : active.filter((key) => !origin.extra.includes(key)))];
  const less = [...was.filter((key) => !now.includes(key)), ...(ladder ? [] : origin.extra.filter((key) => !active.includes(key)))];
  const changed = level !== origin.level || (level > 0 && title !== origin.title) || service !== origin.service || leads !== origin.leads || admin !== origin.admin || !same(active, origin.extra.filter((key) => !ladder || (!own && (isAdmin(person.papel) ? key === "pas" : levels![key] > before))));
  const shown = level ? formatOfficialTitle(title) || LEVELS[level] : service ? formatOfficialTitle(service) : "Membro";
  const free = ladder && owner ? HIERARCHY_KEYS.filter((key) => grantable(key)) : [];
  const preset = ladder ? null : PRESETS[level ? title : service || (leads ? "LÍDER" : "")]?.filter((item) => (data.permissionCatalog || []).includes(item));
  const groups = ladder ? [] : GROUPS.map((group) => ({ ...group, permissions: group.permissions.filter((item) => (data.permissionCatalog || []).includes(item)) })).filter((group) => group.permissions.length);
  const flip = (key: string) => { buzz(6); put({ extra: extra.includes(key) ? extra.filter((item) => item !== key) : [...extra, key] }); };
  const lock = !named && !admin;

  async function save() {
    const up = level > before, given = plus.length;
    await ask("/api/pilot/pessoas", { method: "PATCH", body: payload(person, { ...draft, extra: active }, ladder, owner), fallback: "Não foi possível salvar." });
    await onSaved().catch(() => undefined);
    // Voltar atrás só quando dá para devolver tudo exatamente como estava.
    const stored = person.permissoes.split(",").map((item) => item.trim()).filter(Boolean);
    const whole = ladder ? (owner || !origin.extra.length) && !stored.some((item) => (GOVERNED_PERMISSIONS as readonly string[]).includes(item)) : Boolean(person.titulo_oficial) || !person.oficial;
    const undo = () => { ask("/api/pilot/pessoas", { method: "PATCH", body: { ...payload({ ...person, papel: ladder ? (admin ? "ADMIN_COMUNIDADE" : isAdmin(person.papel) ? "MEMBRO" : person.papel) : person.papel }, origin, ladder, owner) }, fallback: "Não foi possível desfazer." }).then(onSaved).catch(sayError); };
    return () => { onClose(); say({ snd: up ? "entrar" : "ok", p: { ...personFace(person), h: level, titulo: level ? title : service }, t: level !== before ? `${first(person.nome)} agora é ${shown}` : `Acessos de ${first(person.nome)} atualizados`, s: mine ? "Seu destaque já mudou" : given ? `Recebeu ${given > 1 ? `${given} novos acessos` : "um novo acesso"}` : "A pessoa recebeu um aviso", ...(whole ? { l: "Desfazer", f: undo } : {}), d: 6000 }); };
  }
  return <Sheet full t={`Hierarquia de ${first(person.nome)}`} onClose={onClose} foot={<Btn i="check" disabled={!changed} run={save}>Salvar</Btn>}>
    <div className={k("hqtp")} data-h={level}><Av p={{ ...personFace(person), h: level }} z={58} /><span className={k("g")}><b className={k("d")}>{shown}</b><span className={k("sm")}>{person.nome}</span></span></div>
    <div style={{ marginTop: 14 }}><HqPk value={level} to={Math.max(top, before)} onPick={(next) => { if (next > top && next !== before) return; buzz(10); put({ level: next, title: next ? titleFor(next, "", side) : "", ...(next > 3 ? { leads: false } : {}) }); }} /></div>
    {titles.length > 1 && <div className={k("chips")} style={{ marginTop: 10 }} role="group" aria-label="Como chamar">{titles.map((item, index) => <button key={item} type="button" className={k("chip", title === item && "on")} aria-pressed={title === item} onClick={() => put({ title: item, side: index, ...(kind && kind.titles.length > 1 ? { service: kind.titles[index] } : {}) })}>{formatOfficialTitle(item)}</button>)}</div>}
    <div className={k("hqdf")} aria-live="polite">{plus.map((key) => <span key={key} className={k("mais2")}><Ic n="plus" s={14} />{label(key)}</span>)}{less.map((key) => <span key={key} className={k("men2")}><Ic n="minus" s={14} />{label(key)}</span>)}
      {!plus.length && !less.length && <span><Ic n="check" s={14} />{level === before ? "Acessos de hoje" : "Mesmos acessos de hoje"}: {countAccess(now.length)}</span>}</div>
    {preset && !same(preset, extra) && <button type="button" className={k("hqhe")} style={{ marginTop: 14 }} onClick={() => { buzz(8); put({ extra: preset }); }}><span className={k("icn")}><Ic n="medalha" s={20} /></span><span className={k("g")}><b className={k("b")}>Usar os acessos de {shown}</b><span className={k("mute sm")} style={{ display: "block" }}>{preset.length ? `${total(preset.length, "acesso", "acessos")}. Você confere antes de salvar.` : "Deixa sem acesso extra."}</span></span><Ic n="next" s={17} c="mute" /></button>}
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Função de serviço</div>
    <div className={k("chips")} style={{ marginTop: 0 }} role="group" aria-label="Função de serviço"><button type="button" className={k("chip", !service && !leads && "on")} aria-pressed={!service && !leads} onClick={() => put({ service: "", leads: false })}>Nenhuma</button>
      {level < 4 && <button type="button" className={k("chip", leads && "on")} aria-pressed={leads} onClick={() => put({ leads: !leads })}>Líder</button>}
      {SERVICES.map((item) => <button key={item.id} type="button" className={k("chip", kind === item && "on")} aria-pressed={kind === item} onClick={() => put({ service: kind === item ? "" : item.titles[Math.min(side, item.titles.length - 1)] })}>{item.t}</button>)}</div>
    {!level && kind && kind.titles.length > 1 && <div className={k("chips")} style={{ marginTop: 8 }} role="group" aria-label="Como chamar a função">{kind.titles.map((item, index) => <button key={item} type="button" className={k("chip", service === item && "on")} aria-pressed={service === item} onClick={() => put({ service: item, side: index })}>{formatOfficialTitle(item)}</button>)}</div>}
    {(free.length > 0 || groups.length > 0) && <><button type="button" className={k("hqhe")} style={{ marginTop: 14 }} aria-expanded={more} onClick={() => setMore(!more)}><span className={k("icn")}><Ic n="chave" s={20} /></span><span className={k("g")}><b className={k("b")}>Liberar algo só para {first(person.nome)}</b><span className={k("mute sm")} style={{ display: "block" }}>{active.length ? `${countAccess(active.length)} além ${ladder ? "do nível" : "da função"}` : "Sem mudar o nível"}</span></span><Ic n={more ? "down" : "next"} s={17} c="mute" /></button>
      {more && <div className={k("rise")}>{lock && <div style={{ marginTop: 10 }}><Note>Escolha um nível ou uma função antes de liberar um acesso.</Note></div>}
        {free.map((key) => <button key={key} type="button" className={k("hqr")} role="switch" aria-checked={active.includes(key)} disabled={lock} onClick={() => flip(key)}><span className={k("icn")}><Ic n={ACCESS_ICON[key]} s={19} /></span><span className={k("g")}><b className={k("b")}>{accessLabel(key)}</b><span className={k("mute sm")}>{isPrivate(key) ? "Assunto reservado" : fromLevel(levels![key])}</span></span><i className={k("hqw")} /></button>)}
        {groups.map((group) => <div key={group.title}><div className={k("lab")} style={{ margin: "16px 0 2px" }}>{group.title}</div>{group.permissions.map((key) => <button key={key} type="button" className={k("hqr")} role="switch" aria-checked={active.includes(key)} disabled={lock} onClick={() => flip(key)}><span className={k("icn")}><Ic n={group.icon} s={19} /></span><span className={k("g")}><b className={k("b")}>{PERMISSION_LABELS[key]}</b></span><i className={k("hqw")} /></button>)}</div>)}</div>}</>}
    {!own && person.papel !== "SUPERADMIN" && (ladder ? owner : roles.includes("ADMIN_COMUNIDADE")) && <div className={k("card")} style={{ padding: "4px 16px", marginTop: 12 }}><Tog t="Administra a comunidade" s={ladder ? "Abre a Gestão. Não inclui plano, permissões nem assuntos pastorais." : "Abre a Gestão e as configurações da comunidade."} on={admin} go={(next) => put({ admin: next })} /></div>}
    <div style={{ marginTop: 12 }}><Note i="shield">{own ? "Quem assina o projeto sempre mantém todos os acessos." : "Ninguém libera mais do que tem. Cada mudança fica no histórico."}</Note></div>
  </Sheet>;
}
