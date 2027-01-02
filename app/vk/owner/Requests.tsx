"use client";
import { useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import SafeImage from "../../components/SafeImage";
import { REQUEST_STATUS, formatPlanPrice, type CommercialPlan } from "../../lib/commerce-types";
import { COMMUNITY_MODULES, normalizeCommunityModules, toggleCommunityModule, type CommunityModuleKey } from "../../lib/community-modules";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { agoLong, moment } from "../time";
import { Btn, Chips, Empty, Head, Hold, Icn, Note, Opt, Seg, Tag, Wait } from "../ui";
import { change, openCommunity, readFeedback, readPlans, readRequests, useLoad } from "./data";
import { date, parsePlan, safeJson, text, type Go, type PlanChange, type PlanData, type Row, human } from "./model";
import PlanForm from "./PlanForm";
import { SubscriptionSheet } from "./Subscription";

type Kind = "comunidades" | "contratacoes" | "planos" | "denuncias" | "mensagens";
type Contract = { id: number; protocolo: string; nome: string; telefone: string; nascimento: string; cpf_finais: string; status: string; criado_em: string; email: string | null; comunidade_nome: string | null; plano: string | null; responsavel: string | null; contrato: string | null; observacao: string; link_expira_em: string | null };
type Entry = { key: string; kind: Kind; title: string; by: string; at: string; state: string; tone: string; open: boolean; /** O próximo passo é da igreja, não seu. */ theirs?: boolean; row: unknown };
const LOOK: Record<Kind, { t: string; one: string; i: AppIconName }> = {
  comunidades: { t: "Comunidades", one: "Comunidade nova", i: "people" }, contratacoes: { t: "Contratações", one: "Contratação", i: "note" }, planos: { t: "Planos", one: "Troca de plano", i: "swap" },
  denuncias: { t: "Denúncias", one: "Denúncia", i: "flag" }, mensagens: { t: "Mensagens", one: "Mensagem", i: "chat" },
};
const KINDS = Object.keys(LOOK) as Kind[], CONTRACTS = "/api/proprietario/solicitacoes";
const STATE: Record<string, [string, string]> = { PENDENTE: ["Novo", "v"], EM_ANALISE: ["Em análise", "warn"], APROVADA: ["Aprovada", "ok"], RECUSADA: ["Recusada", ""], RESPONDIDO: ["Respondida", "ok"], ARQUIVADO: ["Arquivada", ""] };
const TYPES: Record<string, string> = { PROBLEMA: "Problema", SUGESTAO: "Sugestão", MELHORIA: "Melhoria", DENUNCIA: "Denúncia", RESPOSTA: "Resposta a um recado" };
/** Junta tudo que espera resposta, com o mais antigo primeiro. */
function gather(requests: Row[], contracts: Contract[], changes: PlanChange[], feedback: Row[]): Entry[] {
  const list: Entry[] = [
    ...requests.map((row): Entry => ({ key: `c${row.id}`, kind: "comunidades", title: text(row.nome, "Sem nome"), by: [text(row.solicitante_nome), text(row.cidade)].filter(Boolean).join(" · "), at: text(row.criado_em), state: STATE[text(row.status)]?.[0] || text(row.status), tone: STATE[text(row.status)]?.[1] || "", open: ["PENDENTE", "EM_ANALISE"].includes(text(row.status)), row })),
    ...contracts.map((row): Entry => ({ key: `l${row.id}`, kind: "contratacoes", title: row.comunidade_nome || row.nome, by: [row.comunidade_nome && row.nome, row.plano].filter(Boolean).join(" · ") || "Plano a definir", at: row.criado_em, state: REQUEST_STATUS[row.status] || row.status, tone: row.status === "CONTRATADA" ? "bad" : row.status === "NOVA" ? "v" : row.status === "ATIVADA" ? "ok" : ["EM_ANALISE", "LINK_GERADO"].includes(row.status) ? "warn" : "", open: !["ATIVADA", "RECUSADA", "EXPIRADA"].includes(row.status), theirs: row.status === "LINK_GERADO", row })),
    ...changes.map((row): Entry => ({ key: `p${row.comunidade_id}`, kind: "planos", title: row.comunidade_nome, by: `Quer o plano ${row.plano_nome}`, at: row.em, state: "Novo", tone: "v", open: true, row })),
    ...feedback.map((row): Entry => ({ key: `f${row.id}`, kind: text(row.tipo) === "DENUNCIA" ? "denuncias" : "mensagens", title: text(row.mensagem, "Sem texto"), by: [TYPES[text(row.tipo)], text(row.usuario_nome), text(row.comunidade_nome)].filter(Boolean).join(" · "), at: text(row.criado_em), state: STATE[text(row.status)]?.[0] || "", tone: text(row.tipo) === "DENUNCIA" && text(row.status) === "PENDENTE" ? "bad" : STATE[text(row.status)]?.[1] || "", open: ["PENDENTE", "EM_ANALISE"].includes(text(row.status)), row })),
  ];
  return list.sort((left, right) => (moment(left.at).getTime() - moment(right.at).getTime()) * (left.open && right.open ? 1 : -1));
}

/** Uma fila só para tudo que depende do proprietário. */
export default function Requests({ sub, go, now, onChanged }: { sub: string; go: Go; now: number; onChanged: () => void }) {
  const at: Kind | "tudo" = KINDS.includes(sub as Kind) ? sub as Kind : "tudo", [closed, setClosed] = useState(0), [picked, setPicked] = useState<Entry | null>(null), [shown, setShown] = useState(30);
  const { data, error, load } = useLoad(async (signal) => {
    const [requests, contracts, plans, feedback] = await Promise.all([readRequests(signal), ask<{ requests: Contract[] }>(CONTRACTS, { signal }), readPlans(signal), readFeedback(signal)]);
    return { plans, list: gather(requests.requests, contracts.requests, plans.changes, feedback.feedback) };
  });
  const done = async (message: string, detail?: string) => { setPicked(null); say({ i: "check", t: message, s: detail }); onChanged(); await load(); };
  const open = data?.list.filter((item) => item.open && !item.theirs) || [], list = (closed === 2 ? data?.list.filter((item) => !item.open) || [] : closed ? data?.list.filter((item) => item.theirs) || [] : open).filter((item) => at === "tudo" || item.kind === at);
  return <><Head t="Pedidos" s="Tudo que espera a sua resposta, do mais antigo para o mais novo."><div className={k("osit")}><Seg label="Situação" at={closed} go={(index) => { setClosed(index); setShown(30); }} items={["Abertos", "Com a igreja", "Resolvidos"]} /></div></Head>
    <Chips label="Tipo de pedido" at={at} go={(id) => { go("pedidos", id === "tudo" ? "" : id); setShown(30); }} items={[{ id: "tudo" as const, t: "Tudo", n: closed ? null : open.length }, ...KINDS.map((id) => ({ id, t: LOOK[id].t, n: closed ? null : open.filter((item) => item.kind === id).length || null }))]} />
    {error && <div style={{ marginTop: 16 }}><Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={() => void load()}>Tentar de novo</button></Note></div>}
    {!data ? !error && <Wait label="Carregando pedidos" rows={6} /> : list.length ? <div className={k("list olist")}>{list.slice(0, shown).map((item) => <button key={item.key} type="button" className={k("item")} onClick={() => setPicked(item)}><Icn n={LOOK[item.kind].i} c={item.kind === "denuncias" && item.open ? "bad" : item.open ? "v" : ""} /><span className={k("g")}><b className={k("b cut")}>{item.title}</b><span className={k("mute sm cut")}>{item.by}</span></span><span className={k("oend")}><Tag c={item.tone}>{item.state}</Tag><small>{agoLong(item.at, now)}</small></span></button>)}</div>
      : <Empty i="check" t={closed === 2 ? "Nada resolvido ainda" : closed ? "Nada esperando a igreja" : "Nenhum pedido aberto"} s={closed === 2 ? "O que você responder fica guardado aqui." : closed ? "Contratações com link enviado ficam aqui até a pessoa escolher o plano." : "Quando alguém pedir uma comunidade, contratar ou escrever, aparece nesta fila."} />}
    {list.length > shown && <div style={{ marginTop: 14 }}><Btn c="s w" onClick={() => setShown(shown + 30)}>Mostrar mais</Btn></div>}
    {picked?.kind === "comunidades" && <CommunitySheet row={picked.row as Row} onClose={() => setPicked(null)} done={done} />}
    {picked?.kind === "contratacoes" && data && <ContractSheet row={picked.row as Contract} plans={data.plans.plans} onClose={() => setPicked(null)} done={done} refresh={async () => { onChanged(); await load(); }} />}
    {picked?.kind === "planos" && data && <ChangeSheet row={picked.row as PlanChange} data={data.plans} onClose={() => setPicked(null)} done={done} />}
    {(picked?.kind === "mensagens" || picked?.kind === "denuncias") && <MessageSheet row={picked.row as Row} now={now} onClose={() => setPicked(null)} done={done} />}
  </>;
}
type Done = (message: string, detail?: string) => Promise<void>;

/** Ficha da comunidade nova: conferir, escolher as áreas e criar. */
function CommunitySheet({ row, onClose, done }: { row: Row; onClose: () => void; done: Done }) {
  const sheet = safeJson(row.ficha_criacao), id = Number(row.id), open = ["PENDENTE", "EM_ANALISE"].includes(text(row.status));
  const answers = Object.values(safeJson(sheet.respostas)).map(safeJson).filter((item) => text(item.label) && text(item.value));
  const [form, setForm] = useState({ nome: text(row.nome), cidade: text(row.cidade), descricao: text(row.descricao), note: text(row.observacao_proprietario) }), [refusing, setRefusing] = useState(false);
  const [modules, setModules] = useState<CommunityModuleKey[]>(() => normalizeCommunityModules(sheet.modules, COMMUNITY_MODULES.map((item) => item.key)));
  const field = (key: keyof typeof form) => ({ value: form[key], disabled: !open, onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }) });
  const send = (action: string) => async () => { await change({ requestId: id, action, ...form, modules }); return () => void done(action === "APROVAR" ? "Comunidade criada" : action === "RECUSAR" ? "Pedido recusado" : "Marcado como em análise", action === "ANALISAR" ? form.nome : `Avisamos ${text(row.solicitante_nome)}`); };
  const ready = form.nome.trim().length > 2 && form.cidade.trim().length > 1 && form.descricao.trim().length > 19 && modules.length > 0;
  return <Sheet t={refusing ? "Recusar pedido" : open ? "Nova comunidade" : form.nome} onClose={onClose} onBack={refusing ? () => setRefusing(false) : undefined} stepKey={refusing ? "r" : "f"}
    foot={!open ? undefined : refusing ? <Btn c="bad" disabled={form.note.trim().length < 5} run={send("RECUSAR")}>Recusar e avisar</Btn> : <><Btn c="s fix" onClick={() => setRefusing(true)}>Recusar</Btn><Btn i="check" disabled={!ready} run={send("APROVAR")}>Criar comunidade</Btn></>}>
    {refusing ? <div className={k("stack")}><p className={k("mute")}>{text(row.solicitante_nome)} recebe esta mensagem no sino.</p><label className={k("field")}><span>Motivo</span><textarea rows={4} maxLength={800} autoFocus {...field("note")} /></label></div>
      : <div className={k("stack")}>
        <dl className={k("dados")} style={{ margin: 0 }}><div><dt>Quem pediu</dt><dd>{text(row.solicitante_nome)}</dd></div><div><dt>E-mail</dt><dd>{text(row.solicitante_email, "Não informado")}</dd></div>{text(row.email_institucional) && <div><dt>E-mail da igreja</dt><dd>{text(row.email_institucional)}</dd></div>}<div><dt>Enviado</dt><dd>{date(row.criado_em, true)}</dd></div></dl>
        {text(row.status) === "PENDENTE" && <Btn c="s w" i="eye" run={send("ANALISAR")}>Marcar como em análise</Btn>}
        <label className={k("field")}><span>Nome da comunidade</span><input maxLength={120} {...field("nome")} /></label><label className={k("field")}><span>Cidade e estado</span><input maxLength={120} {...field("cidade")} /></label>
        <label className={k("field")}><span>Descrição</span><textarea rows={4} maxLength={600} {...field("descricao")} /></label>
        {answers.length > 0 && <div><b className={k("b")}>Respostas da ficha</b><dl className={k("dados")} style={{ marginTop: 4 }}>{answers.map((item) => <div key={text(item.label)}><dt>{text(item.label)}</dt><dd>{text(item.value)}</dd></div>)}</dl></div>}
        <div><div className={k("row between")}><b className={k("b")}>Áreas liberadas</b><span className={k("mute sm num")}>{modules.length} de {COMMUNITY_MODULES.length}</span></div><div className={k("omods")} role="group" aria-label="Áreas liberadas">{COMMUNITY_MODULES.map((item) => <button key={item.key} type="button" className={k("chip", modules.includes(item.key) && "on")} aria-pressed={modules.includes(item.key)} title={item.description} disabled={!open} onClick={() => setModules(toggleCommunityModule(modules, item.key, !modules.includes(item.key)))}>{item.label}</button>)}</div></div>
        {(open || form.note) && <label className={k("field")}><span>{open ? "Recado para quem pediu (opcional)" : "Recado enviado"}</span><textarea rows={2} maxLength={800} {...field("note")} /></label>}
      </div>}</Sheet>;
}

const BASIS = [["GRATUITO", "Plano gratuito", "Sem cobrança"], ["CONFIRMACAO_EXTERNA", "Pagamento confirmado", "Você conferiu o pagamento fora do Vínkulo"], ["ISENCAO", "Isenção", "Você liberou sem cobrar"]] as const;
/** Contratação pelo formulário público: conferir, mandar o link dos planos e ativar. */
function ContractSheet({ row, plans, onClose, done, refresh }: { row: Contract; plans: CommercialPlan[]; onClose: () => void; done: Done; refresh: () => Promise<void> }) {
  const open = !["ATIVADA", "RECUSADA"].includes(row.status), accepted = row.status === "CONTRATADA", contract = row.contrato ? parsePlan(row.contrato) : null, offer = plans.filter((plan) => plan.ativo && plan.contratavel);
  const [note, setNote] = useState(row.observacao || ""), [picked, setPicked] = useState<string[]>([]), [proposal, setProposal] = useState<CommercialPlan | null>(null), [hours, setHours] = useState(48), [url, setUrl] = useState(""), [step, setStep] = useState<"" | "recusar" | "proposta">("");
  const [basis, setBasis] = useState<string>(contract?.valor_centavos ? "CONFIRMACAO_EXTERNA" : "GRATUITO"), [reference, setReference] = useState("");
  const send = (action: string, extra: Row = {}) => ask<{ url?: string }>(CONTRACTS, { method: "PATCH", body: { id: row.id, action, observacao: note, ...extra }, fallback: "Não foi possível concluir." });
  const copy = async () => { try { await navigator.clipboard.writeText(url); say({ i: "link", t: "Link copiado" }); } catch { say({ i: "link", t: "Selecione o link e copie" }); } };
  const foot = step === "proposta" ? <Btn onClick={() => setStep("")}>Pronto</Btn> : step === "recusar" ? <Btn c="bad" run={async () => { await send("RECUSAR"); return () => void done("Contratação recusada", row.nome); }}>Recusar contratação</Btn> : !open ? undefined
    : accepted ? <><Btn c="s fix" onClick={() => setStep("recusar")}>Recusar</Btn><Btn i="check" disabled={basis !== "GRATUITO" && reference.trim().length < 8} run={async () => { await send("ATIVAR", { fundamento: basis, referencia: reference }); return () => void done("Comunidade ativada", `${row.nome} já pode entrar`); }}>Ativar comunidade</Btn></>
      : <><Btn c="s fix" onClick={() => setStep("recusar")}>Recusar</Btn><Btn i="link" disabled={!picked.length} run={async () => { const result = await send("GERAR_LINK", { planos: picked, proposta: proposal, horas: hours }); setUrl(result.url || ""); await refresh(); }}>{row.link_expira_em ? "Gerar outro link" : "Gerar link"}</Btn></>;
  return <Sheet t={step === "recusar" ? "Recusar contratação" : step === "proposta" ? "Proposta para esta igreja" : row.comunidade_nome || row.nome} onClose={onClose} onBack={step ? () => setStep("") : undefined} stepKey={step || "f"} foot={foot}>
    {step === "recusar" ? <div className={k("stack")}><p className={k("mute")}>O pedido é encerrado e o link deixa de abrir.</p><label className={k("field")}><span>Observação para você (opcional)</span><textarea rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} /></label></div>
      : step === "proposta" && proposal ? <PlanForm plan={proposal} onChange={setProposal} proposal />
        : <div className={k("stack")}>
          <div className={k("row")} style={{ gap: 8 }}><Tag c={accepted ? "bad" : open ? "warn" : ""}>{REQUEST_STATUS[row.status]}</Tag><span className={k("mute sm")}>Protocolo {row.protocolo}</span></div>
          <dl className={k("dados")} style={{ margin: 0 }}>{([["Responsável", row.nome], ["Telefone", row.telefone], ["E-mail", row.email || "Ainda não informado"], ["CPF", `final ${row.cpf_finais}`], ["Nascimento", text(row.nascimento).split("-").reverse().join("/")], ["Plano", row.plano || "A escolher"], ["Recebido", date(row.criado_em, true)], ...(row.link_expira_em ? [["Link vale até", date(row.link_expira_em, true)]] : []), ...(row.responsavel ? [["Analisado por", row.responsavel]] : [])] as [string, string][]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {contract && <Note i="check" c="v">Aceitou o plano <b>{contract.nome}</b>, {formatPlanPrice(contract)}.{contract.condicoes ? ` ${contract.condicoes}` : ""}</Note>}
          {open && !accepted && <>{url && <div className={k("ourl")}><input readOnly value={url} aria-label="Link da contratação" onFocus={(event) => event.target.select()} /><Btn c="sml" onClick={() => void copy()}>Copiar</Btn></div>}{url && <p className={k("mute sm")}>Mande só para {row.nome}. O link aparece uma vez; se perder, gere outro.</p>}
            <b className={k("b")}>Planos que o link vai oferecer</b>{offer.length ? offer.map((plan) => { const on = picked.includes(plan.id); return <Opt key={plan.id} on={on} go={() => { setPicked(on ? picked.filter((id) => id !== plan.id) : [...picked, plan.id]); if (plan.personalizado) { setProposal(on ? null : plan); if (!on) setStep("proposta"); } }}><span className={k("g")}><b className={k("b")}>{plan.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{formatPlanPrice(plan.id === proposal?.id ? proposal : plan)}</span></span></Opt>; }) : <Note i="info">Nenhum plano está aberto para contratação. Ative um em Planos e receita.</Note>}
            {proposal && <button type="button" className={k("link")} onClick={() => setStep("proposta")}>Ajustar a proposta</button>}
            <label className={k("field")}><span>Validade do link</span><select value={hours} onChange={(event) => setHours(Number(event.target.value))}><option value={24}>1 dia</option><option value={48}>2 dias</option><option value={72}>3 dias</option><option value={168}>7 dias</option></select></label>
            <div className={k("duo")}>{row.status === "NOVA" && <Btn c="s" i="eye" run={async () => { await send("ANALISAR"); return () => void done("Marcado como em análise", row.nome); }}>Em análise</Btn>}{row.status === "LINK_GERADO" && <Btn c="s" i="x" run={async () => { await send("REVOGAR"); return () => void done("Link cancelado", row.nome); }}>Cancelar link</Btn>}</div></>}
          {accepted && <><b className={k("b")}>Como foi confirmado</b>{BASIS.map(([id, t, s]) => <Opt key={id} on={basis === id} go={() => setBasis(id)}><span className={k("g")}><b className={k("b")}>{t}</b><span className={k("mute sm")} style={{ display: "block" }}>{s}</span></span></Opt>)}{basis !== "GRATUITO" && <label className={k("field")}><span>{basis === "ISENCAO" ? "Motivo da isenção" : "Comprovante ou referência"}</span><input maxLength={500} value={reference} onChange={(event) => setReference(event.target.value)} /></label>}</>}
        </div>}</Sheet>;
}
function ChangeSheet({ row, data, onClose, done }: { row: PlanChange; data: PlanData; onClose: () => void; done: Done }) {
  const current = data.subscriptions.find((item) => item.comunidade_id === row.comunidade_id);
  return <SubscriptionSheet community={{ id: row.comunidade_id, nome: row.comunidade_nome }} current={current} wanted={row.plano_id} plans={data.plans} onClose={onClose} onSaved={() => done("Plano atualizado", `${row.comunidade_nome} foi avisada`)}
    note={<Note i="swap" c="v">{row.por || "O responsável"} pediu o plano <b>{row.plano_nome}</b> em {date(row.em)}.</Note>} />;
}
function MessageSheet({ row, now, onClose, done }: { row: Row; now: number; onClose: () => void; done: Done }) {
  const id = Number(row.id), status = text(row.status), [answer, setAnswer] = useState(text(row.resposta_proprietario)), post = text(row.entidade_tipo).includes("PUBLICACAO") || text(row.tipo) === "DENUNCIA" ? Number(row.entidade_id) || 0 : 0;
  const act = (action: string, message: string, extra: Row = {}) => async () => { await change({ action, feedbackId: id, ...extra }); return () => void done(message, text(row.usuario_nome)); };
  return <Sheet t={TYPES[text(row.tipo)] || "Mensagem"} onClose={onClose} foot={<Btn i="send" disabled={answer.trim().length < 2} run={act("FEEDBACK_RESPONDER", "Resposta enviada", { resposta: answer })}>{status === "RESPONDIDO" ? "Responder de novo" : "Responder"}</Btn>}><div className={k("stack")}>
    <p className={k("omsg")}>{text(row.mensagem)}</p>
    {text(row.imagem_chave) && <a className={k("ofoto")} href={`/api/feedback/${id}/imagem`} target="_blank" rel="noreferrer"><SafeImage loading="lazy" src={`/api/feedback/${id}/imagem`} alt={`Foto enviada por ${text(row.usuario_nome, "usuário")}`} /></a>}
    <dl className={k("dados")} style={{ margin: 0 }}><div><dt>De</dt><dd>{text(row.usuario_nome)}</dd></div><div><dt>Contato</dt><dd>{text(row.usuario_email, "Não informado")}</dd></div><div><dt>Comunidade</dt><dd>{text(row.comunidade_nome, "Plataforma")}</dd></div><div><dt>Assunto</dt><dd>{human(text(row.categoria, "Geral"))}</dd></div><div><dt>Enviada</dt><dd>{agoLong(text(row.criado_em), now)}</dd></div></dl>
    {post > 0 && Number(row.comunidade_id) > 0 && <Btn c="s w" i="eye" run={async () => { await openCommunity(Number(row.comunidade_id), post); }}>Abrir a publicação apontada</Btn>}
    <label className={k("field")}><span>{status === "RESPONDIDO" ? "Sua resposta" : "Responder"}</span><textarea rows={4} maxLength={2000} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Chega no sino de quem escreveu" /></label>
    <div className={k("duo")}>{status === "PENDENTE" && <Btn c="s" i="eye" run={act("FEEDBACK_EM_ANALISE", "Marcada como em análise")}>Em análise</Btn>}{status === "ARQUIVADO" ? <Btn c="s" i="swap" run={act("FEEDBACK_REABRIR", "Mensagem reaberta")}>Reabrir</Btn> : <Btn c="s" i="book" run={act("FEEDBACK_ARQUIVAR", "Mensagem arquivada")}>Arquivar</Btn>}</div>
    <Hold i="trash" onDone={() => { act("FEEDBACK_EXCLUIR", "Mensagem excluída")().then((after) => after()).catch(sayError); }}>Segure para excluir de vez</Hold></div></Sheet>;
}
