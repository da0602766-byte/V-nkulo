"use client";
import { useState } from "react";
import { k } from "../k";
import { Av, face, first } from "../face";
import { say } from "../say";
import Sheet from "../Sheet";
import { Btn, Chips, Empty, Head, Ic, Item, Note, Tag, Wait } from "../ui";
import { change, readPeople, useLoad } from "./data";
import { date, has, plural, rows, text, type Row } from "./model";

const ROLE: Record<string, string> = { ADMIN_COMUNIDADE: "Administrador", LIDER_MINISTERIO: "Líder de ministério", LIDER: "Líder", MEMBRO: "Membro", PASTOR: "Pastor", SECRETARIA: "Secretaria" };
const nameRole = (value: unknown) => ROLE[text(value)] || text(value, "Membro").toLocaleLowerCase("pt-BR").replaceAll("_", " ").replace(/^./, (letter) => letter.toLocaleUpperCase("pt-BR"));
const bonds = (row: Row) => rows(row.vinculos_detalhes).filter((item) => text(item.status) === "ATIVO");
const pays = (row: Row) => rows(row.assinaturas_detalhes).some((item) => Number(item.vigente) === 1);
/** O que a conta é para a plataforma, em uma expressão. */
export function personKind(row: Row) {
  if (row.system_owner) return "Proprietário do sistema";
  if (pays(row)) return "Assinante responsável";
  if (row.comunidades_responsavel) return "Responsável sem assinatura vigente";
  const list = bonds(row); return list.some((item) => text(item.papel) !== "MEMBRO") ? "Equipe ou liderança" : list.length ? "Membro" : "Sem comunidade";
}
const GROUPS = { todas: ["Todas", () => true], responsaveis: ["Responsáveis", (row: Row) => pays(row) || Boolean(row.comunidades_responsavel)], equipe: ["Equipe", (row: Row) => bonds(row).some((item) => text(item.papel) !== "MEMBRO")], soltas: ["Sem comunidade", (row: Row) => !row.system_owner && !bonds(row).length && Number(row.ativo) === 1], inativas: ["Desativadas", (row: Row) => Number(row.ativo) !== 1] } as const;
type Group = keyof typeof GROUPS;
const KEYS = Object.keys(GROUPS) as Group[], PAGE = 30;

export default function People({ sub, onChanged }: { sub: string; onChanged: () => void }) {
  const [query, setQuery] = useState(""), [at, setAt] = useState<Group>(KEYS.includes(sub as Group) ? sub as Group : "todas"), [page, setPage] = useState(1), [picked, setPicked] = useState<Row | null>(null), [step, setStep] = useState<"" | "desativar" | "excluir">(""), [typed, setTyped] = useState("");
  const { data, error, load } = useLoad(readPeople);
  const list = data?.users.filter((row) => GROUPS[at][1](row) && has(row, query, ["nome", "email", "telefone", "comunidades_nomes", "comunidades_responsavel"])) || [];
  const open = (row: Row | null) => { setPicked(row); setStep(""); setTyped(""); };
  const after = async (message: string, detail: string) => { open(null); say({ i: "check", t: message, s: detail }); onChanged(); await load(); };
  const toggle = (row: Row, on: boolean) => async () => { await change({ action: "ALTERAR_STATUS_USUARIO", userId: Number(row.id), ativo: on }); return () => void after(on ? "Acesso reativado" : "Acesso desativado", text(row.nome)); };
  const mine = (row: Row) => Boolean(row.system_owner) || Number(row.id) === data?.owner?.id, on = Number(picked?.ativo) === 1;
  const count = picked ? rows(picked.vinculos_detalhes) : [], contracts = picked ? rows(picked.assinaturas_detalhes) : [];
  return <><Head t="Pessoas" s={data ? plural(data.users.length, "conta cadastrada", "contas cadastradas") : "Contas de toda a plataforma."} />
    <label className={k("search")}><Ic n="search" /><input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Buscar nome, e-mail ou comunidade" aria-label="Buscar pessoas" /></label>
    {data && <Chips label="Mostrar" at={at} go={(id) => { setAt(id); setPage(1); }} items={KEYS.map((id) => ({ id, t: GROUPS[id][0], n: data.users.filter(GROUPS[id][1]).length }))} />}
    {error && <div style={{ marginTop: 16 }}><Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={() => void load()}>Tentar de novo</button></Note></div>}
    {!data ? !error && <Wait label="Carregando pessoas" rows={8} /> : list.length ? <div className={k("list olist")}>{list.slice(0, page * PAGE).map((row) => <button key={text(row.id)} type="button" className={k("item ln2")} aria-haspopup="dialog" onClick={() => open(row)}><Av p={face(row as Parameters<typeof face>[0])} z={42} /><span className={k("g")}><b className={k("b cut")}>{text(row.nome, "Sem nome")}</b><span className={k("mute sm cut")}>{[personKind(row), text(row.comunidades_nomes)].filter(Boolean).join(" · ")}</span></span>{Number(row.ativo) !== 1 && <Tag>Desativada</Tag>}<Ic n="more" s={20} c="mute" /></button>)}</div>
      : <Empty i="search" t="Ninguém por aqui" s="Confira a busca ou troque o filtro." />}
    {list.length > page * PAGE && <div style={{ marginTop: 14 }}><Btn c="s w" onClick={() => setPage(page + 1)}>Mostrar mais {Math.min(PAGE, list.length - page * PAGE)}</Btn></div>}
    {Boolean(data && data.users.length >= 300) && <p className={k("mute sm")} style={{ marginTop: 12 }}>Mostrando as primeiras 300 em ordem alfabética.</p>}
    {picked && <Sheet t={step === "excluir" ? "Excluir conta" : step === "desativar" ? "Desativar acesso" : text(picked.nome)} onClose={() => open(null)} onBack={step ? () => setStep("") : undefined} stepKey={step || "o"}
      foot={step === "excluir" ? <Btn c="bad" i="trash" disabled={typed.trim() !== "EXCLUIR"} run={async () => { await change({ action: "EXCLUIR_USUARIO_DEFINITIVO", userId: Number(picked.id) }); return () => void after("Conta excluída", text(picked.nome)); }}>Excluir de vez</Btn> : step === "desativar" ? <Btn c="bad" run={toggle(picked, false)}>Desativar</Btn> : undefined}>
      {step === "excluir" ? <div className={k("stack")}><Note i="alert" c="warn">A conta de <b>{text(picked.nome)}</b> e os dados dela somem de todas as comunidades. Não dá para desfazer.</Note><p className={k("mute")}>Se a ideia é só impedir a entrada, prefira desativar.</p><label className={k("field")}><span>Digite EXCLUIR para liberar o botão</span><input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label></div>
        : step === "desativar" ? <p>{first(text(picked.nome))} sai de todos os aparelhos e não consegue entrar até você reativar. Nada é apagado.</p>
          : <><div className={k("row")} style={{ gap: 12 }}><Av p={face(picked as Parameters<typeof face>[0])} z={56} /><div className={k("g")}><b className={k("b")}>{personKind(picked)}</b><p className={k("mute sm")}>{on ? "Acesso ativo" : "Acesso desativado"}</p></div></div>
            <dl className={k("dados")}><div><dt>E-mail</dt><dd>{text(picked.email, "Não informado")}</dd></div><div><dt>Telefone</dt><dd>{text(picked.telefone, "Não informado")}</dd></div><div><dt>Cadastro</dt><dd>{date(picked.criado_em)}</dd></div>{Boolean(picked.comunidades_responsavel) && <div><dt>Responsável por</dt><dd>{text(picked.comunidades_responsavel)}</dd></div>}
              {contracts.map((item, index) => <div key={`a${index}`}><dt>Assinatura</dt><dd>{text(item.nome)}: {text(item.plano)}, {Number(item.vigente) ? "vigente" : "encerrada"}</dd></div>)}</dl>
            <b className={k("b")} style={{ display: "block", marginTop: 16 }}>Comunidades</b>{count.length ? <dl className={k("dados")} style={{ marginTop: 2 }}>{count.map((item, index) => <div key={index}><dt style={{ flex: "1 1 auto" }}>{text(item.nome)}</dt><dd>{nameRole(item.papel)}{text(item.status) !== "ATIVO" ? ", fora" : ""}</dd></div>)}</dl> : <p className={k("mute sm")}>Não participa de nenhuma.</p>}
            {mine(picked) ? <div style={{ marginTop: 14 }}><Note i="shield" c="v">Esta é a conta proprietária. Ela não pode ser desativada nem excluída.</Note></div>
              : <div className={k("list")} style={{ marginTop: 10 }}>{on ? <Item i="lock" t="Desativar acesso" s="Impede a entrada sem apagar nada" onClick={() => setStep("desativar")} /> : <div style={{ padding: "10px 0" }}><Btn c="w" i="check" run={toggle(picked, true)}>Reativar acesso</Btn></div>}<Item i="trash" ic="bad" t="Excluir conta" s="Apaga de vez, com confirmação" onClick={() => setStep("excluir")} /></div>}</>}</Sheet>}
  </>;
}
