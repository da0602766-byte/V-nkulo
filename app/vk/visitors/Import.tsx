"use client";
import { useMemo, useState } from "react";
import { CUSTOM_FIELD_TYPES, MAX_CUSTOM_FIELDS, customFieldNameIssue, inferCustomFieldType, displayCustomValue, IMPORT_FIELDS, cellText, formatImportDate, normalizeColumn, prepareImportRows, type CustomFieldDraft, type VisitorCustomField, type ImportField, type SheetTable } from "../../lib/visitor-spreadsheet";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Chips, Empty, Ic, Note, Tag } from "../ui";
import { today } from "./data";
import { people, type Store } from "./model";

export type Loaded = { file: string; tables: SheetTable[]; fields: VisitorCustomField[]; canManage: boolean };
/** Lê o arquivo no aparelho. Nada sai dele antes da confirmação. */
export async function readSheet(file: File): Promise<Loaded> {
  if (file.size > 15 * 1024 * 1024) throw new Error("Use um arquivo de até 15 MB.");
  const { readVisitorWorkbook, visitorWorkbookTables } = await import("../../lib/visitor-spreadsheet"), XLSX = await import("xlsx");
  const tables = visitorWorkbookTables(readVisitorWorkbook(XLSX, await file.arrayBuffer(), /\.csv$/i.test(file.name)));
  if (!tables.length) throw new Error("Não achei uma lista com a coluna Nome neste arquivo.");
  const result = await ask<{ campos: VisitorCustomField[]; canManage: boolean }>("/api/pilot/visitantes/campos", { fallback: "Os campos do cadastro não abriram. Tente de novo." });
  return { file: file.name, tables, fields: result.campos, canManage: Boolean(result.canManage) };
}
const mappingOf = (table: SheetTable, fields: VisitorCustomField[]) => table.mapping.map((value, index): ImportField => { const match = fields.find((field) => field.chave === normalizeColumn(table.headers[index])); return value === "extra" && match ? `custom:${match.id}` : value; });
const draftsOf = (table: SheetTable): CustomFieldDraft[] => table.headers.map((nome, index) => ({ nome, tipo: inferCustomFieldType(table.rows.map((row) => row.values[index])) }));

export default function ImportSheet({ store, loaded, onClose }: { store: Store; loaded: Loaded; onClose: () => void }) {
  const { categories, cells, can } = store, day = today();
  const [tables, setTables] = useState(loaded.tables), [at, setAt] = useState(0), [fields, setFields] = useState(loaded.fields), [mapping, setMapping] = useState(() => mappingOf(loaded.tables[0], loaded.fields)), [drafts, setDrafts] = useState(() => draftsOf(loaded.tables[0]));
  const [choices, setChoices] = useState<Record<string, string>>({}), [fallback, setFallback] = useState(""), [step, setStep] = useState(0), [limit, setLimit] = useState(20), [only, setOnly] = useState("todas"), [open, setOpen] = useState(0);
  const [refused, setRefused] = useState<Record<number, string>>({}), [progress, setProgress] = useState<{ at: number; of: number } | null>(null), [saved, setSaved] = useState(0);
  const table = tables[at];
  const custom = useMemo(() => drafts.map((draft, index) => fields.find((field) => mapping[index] === `custom:${field.id}`) || draft), [drafts, fields, mapping]);
  const rows = useMemo(() => prepareImportRows(table, mapping, categories, cells, choices, fallback, day, custom), [table, mapping, categories, cells, choices, fallback, day, custom]);
  const columns = mapping.flatMap((value, index) => value === "extra" || value.startsWith("custom:") ? [index] : []), fresh = columns.filter((index) => mapping[index] === "extra").map((index) => drafts[index]);
  const problems: string[] = [], used = new Set<string>();
  for (const index of columns) {
    const field = custom[index], key = normalizeColumn(field.nome);
    if (mapping[index] === "extra") { const issue = customFieldNameIssue(field.nome); if (issue) problems.push(issue); if (fields.some((item) => item.chave === key)) problems.push(`“${field.nome}” já existe. Escolha esse campo no destino.`); }
    if (used.has(key)) problems.push(`“${field.nome}” recebe duas colunas. Escolha destinos diferentes.`);
    used.add(key);
  }
  if (fields.length + fresh.length > MAX_CUSTOM_FIELDS) problems.push(`A comunidade pode ter até ${MAX_CUSTOM_FIELDS} campos próprios.`);
  if (!loaded.canManage && fresh.length) problems.push("Criar campos é só para quem administra a lista. Escolha um campo existente ou deixe a coluna de fora.");
  const found = useMemo(() => [...new Set(table.rows.flatMap((row) => mapping.flatMap((field, index) => field === "categoriaNome" && cellText(row.values[index]) ? [cellText(row.values[index])] : [])))], [table, mapping]);
  const created = [...new Set(rows.filter((row) => row.payload.categoriaNome && !row.payload.categoriaId).map((row) => row.payload.categoriaNome))];
  if (!can.categories && created.length) problems.push("Criar categorias é só para quem administra a lista. Escolha categorias que já existem.");
  const wrong = rows.filter((row) => row.issues.length), undated = rows.some((row) => !row.payload.dataEntrada) || Boolean(fallback), failing = rows.filter((row) => row.issues.length || refused[row.line]);
  const visible = only === "rever" ? failing : rows, busy = Boolean(progress);
  const choose = (index: number) => { setAt(index); setMapping(mappingOf(tables[index], fields)); setDrafts(draftsOf(tables[index])); setChoices({}); setFallback(""); setRefused({}); setLimit(20); };
  const nameOf = (field: ImportField) => field === "extra" ? "Novo campo" : field === "ignore" ? "Fica de fora" : field.startsWith("custom:") ? fields.find((item) => field === `custom:${item.id}`)?.nome : IMPORT_FIELDS.find((item) => item[0] === field)?.[1];

  const send = async () => {
    if (!rows.length || wrong.length || problems.length || busy) return false;
    const errors: Record<number, string> = {}, done = new Set<number>();
    setRefused({}); setProgress({ at: 0, of: rows.length });
    try {
      let all = fields;
      if (fresh.length) {
        const result = await ask<{ campos: VisitorCustomField[] }>("/api/pilot/visitantes/campos", { body: { campos: fresh }, fallback: "Os campos novos não foram criados. Nenhuma pessoa foi importada." });
        all = result.campos; setFields(all);
        setMapping((current) => current.map((field, index): ImportField => field === "extra" ? `custom:${all.find((item) => item.chave === normalizeColumn(drafts[index].nome))!.id}` : field));
      }
      for (const [index, row] of rows.entries()) {
        try {
          const values = Object.fromEntries(columns.map((column) => { const field = all.find((item) => mapping[column] === `custom:${item.id}` || (mapping[column] === "extra" && item.chave === normalizeColumn(drafts[column].nome))); if (!field) throw new Error("Campo não encontrado. Abra o arquivo de novo."); return [String(field.id), row.customValues[column] ?? ""]; }));
          await ask("/api/pilot/visitantes", { body: { ...row.payload, camposPersonalizados: values }, fallback: "Esta linha não foi salva." }); done.add(row.line);
        } catch (error) { errors[row.line] = (error as Error).message; }
        setProgress({ at: index + 1, of: rows.length });
      }
    } catch (error) { sayError(error); return false; } finally {
      setProgress(null);
      // O que já entrou sai da revisão: tentar de novo nunca repete ninguém.
      if (done.size) { setTables((current) => current.map((item, index) => index === at ? { ...item, rows: item.rows.filter((row) => !done.has(row.line)) } : item)); setSaved((value) => value + done.size); await store.reload(); }
    }
    const left = Object.keys(errors).length; setRefused(errors); setLimit(20);
    if (left) { setOnly("rever"); say({ snd: "erro", i: "alert", t: `${done.size} de ${done.size + left} entraram na lista`, s: "As outras ficaram para revisar" }); return false; }
    return () => { onClose(); say({ i: "check", snd: "ok", t: `${people(done.size)} na lista`, s: loaded.file }); };
  };
  const last = step === 2, foot = !rows.length ? <Btn onClick={onClose}>Concluir</Btn> : last ? <Btn i="check" disabled={wrong.length > 0 || problems.length > 0} run={send}>Importar {people(rows.length)}</Btn> : <Btn onClick={() => setStep(step + 1)}>Continuar</Btn>;
  return <Sheet full t={["Colunas do arquivo", "Categorias e datas", "Conferir"][step]} step={step + 1} steps={3} busy={busy} onClose={onClose} onBack={step ? () => setStep(step - 1) : undefined} foot={foot}>
    {busy && <div className={k("card")} role="status" style={{ marginBottom: 12 }}><div className={k("row between")}><b className={k("b")}>Importando</b><span className={k("num sm")}>{progress!.at} de {progress!.of}</span></div><div className={k("bar")} style={{ marginTop: 10 }}><i style={{ width: `${progress!.at / progress!.of * 100}%` }} /></div></div>}
    {problems.length > 0 && <div role="alert" style={{ marginBottom: 12 }}><Note i="alert" c="warn">{[...new Set(problems)].map((item) => <p key={item}>{item}</p>)}</Note></div>}
    {step === 0 && <div className={k("stack")}><p className={k("mute")}>{loaded.file} · {people(rows.length)}, {table.headers.length} colunas. Diga para onde vai cada uma.</p>
      {tables.length > 1 && <label className={k("field")}><span>Lista da planilha</span><select value={at} onChange={(event) => choose(Number(event.target.value))}>{tables.map((item, index) => <option key={item.name} value={index}>{item.name} · {people(item.rows.length)}</option>)}</select></label>}
      {table.headers.map((header, index) => <div key={index} className={k("card vmap")}><label className={k("field")}><span>{header || `Coluna ${index + 1}`}<small className={k("mute")}>{cellText(table.rows.find((row) => cellText(row.values[index]))?.values[index]).slice(0, 60) || "Sem valores"}</small></span><select value={mapping[index]} aria-label={`Destino de ${header}`} onChange={(event) => { setMapping((current) => current.map((value, item) => item === index ? event.target.value as ImportField : value)); setChoices({}); }}><optgroup label="Ficha">{IMPORT_FIELDS.map((field) => <option key={field[0]} value={field[0]}>{field[1]}</option>)}</optgroup>{fields.length > 0 && <optgroup label="Campos da comunidade">{fields.map((field) => <option key={field.id} value={`custom:${field.id}`}>{field.nome} · {CUSTOM_FIELD_TYPES[field.tipo]}</option>)}</optgroup>}<option value="extra">Criar um campo novo</option><option value="ignore">Não importar</option></select></label>
        {mapping[index] === "extra" && <div className={k("duo rise")} style={{ marginTop: 10 }}><label className={k("field")}><span>Nome do campo</span><input value={drafts[index].nome} maxLength={80} onChange={(event) => setDrafts((current) => current.map((draft, item) => item === index ? { ...draft, nome: event.target.value } : draft))} /></label><label className={k("field")}><span>Tipo</span><select value={drafts[index].tipo} onChange={(event) => setDrafts((current) => current.map((draft, item) => item === index ? { ...draft, tipo: event.target.value as CustomFieldDraft["tipo"] } : draft))}>{Object.entries(CUSTOM_FIELD_TYPES).map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></label></div>}</div>)}</div>}
    {step === 1 && <div className={k("stack")}>{found.map((name) => { const exists = categories.find((item) => normalizeColumn(item.nome) === normalizeColumn(name)); return <label key={name} className={k("field")}><span>{name}</span><select value={choices[name] || "same"} onChange={(event) => setChoices((current) => ({ ...current, [name]: event.target.value }))}><option value="same">{exists ? `Usar ${exists.nome}` : `Criar “${name}”`}</option>{categories.filter((item) => item.id !== exists?.id).map((item) => <option key={item.id} value={item.id}>Usar {item.nome}</option>)}<option value="none">Deixar pela idade</option></select></label>; })}
      {undated && <label className={k("field")}><span>Chegada de quem está sem data</span><input type="date" max={day} value={fallback} onChange={(event) => setFallback(event.target.value)} /><small className={k("mute")}>As datas que já estão na planilha não mudam.</small></label>}
      {!found.length && !undated && <Empty i="check" t="Nada para decidir aqui" s="Todas as linhas têm data e não há categorias no arquivo." />}</div>}
    {step === 2 && (!rows.length ? <Empty i="check" t={`${people(saved)} na lista`} s="Não sobrou nenhuma linha para revisar." /> : <>
      <Chips label="Linhas" at={only} go={(id) => { setOnly(id); setLimit(20); }} items={[{ id: "todas", t: "Todas", n: rows.length }, { id: "rever", t: "Para rever", n: failing.length }]} />
      {wrong.length > 0 && <Note i="alert" c="warn">{wrong.length === 1 ? "1 linha precisa" : `${wrong.length} linhas precisam`} de ajuste antes de importar.</Note>}
      <div className={k("list")}>{visible.slice(0, limit).map((row) => { const issue = [...row.issues, refused[row.line]].filter(Boolean).join(" · "), on = open === row.line, source = table.rows.find((item) => item.line === row.line); return <div key={row.line}><button type="button" className={k("item")} aria-expanded={on} onClick={() => setOpen(on ? 0 : row.line)}><span className={k("g")}><b className={k("b")}>{row.payload.nomeCompleto || `Linha ${row.line}`}</b><span className={k("mute sm")}>{[row.payload.telefone || row.payload.email || "sem contato", row.payload.categoriaNome, formatImportDate(row.payload.dataEntrada)].filter(Boolean).join(" · ")}</span>{issue && <span className={k("sm vbad")}>{issue}</span>}</span>{issue ? <Tag c="bad">Rever</Tag> : <Tag c="ok">Pronta</Tag>}<Ic n={on ? "down" : "next"} s={18} c="mute" /></button>
        {on && <dl className={k("kv rise")} style={{ paddingLeft: 12 }}>{table.headers.map((header, index) => { const text = columns.includes(index) ? displayCustomValue(row.customValues[index], custom[index].tipo) || cellText(source?.values[index]) : cellText(source?.values[index]); return text ? <div key={index}><dt>{header}<small className={k("mute xs")} style={{ display: "block" }}>{nameOf(mapping[index])}</small></dt><dd>{text}</dd></div> : null; })}</dl>}</div>; })}</div>
      {!visible.length && <Empty i="check" t="Tudo certo" s="Nenhuma linha para rever." />}
      {visible.length > limit && <Btn c="s w" onClick={() => setLimit(limit + 40)}>Ver mais {visible.length - limit}</Btn>}
      <p className={k("mute sm")} style={{ marginTop: 14 }}>{[fresh.length ? `${fresh.length} ${fresh.length === 1 ? "campo novo" : "campos novos"}` : "", created.length ? `${created.length} ${created.length === 1 ? "categoria nova" : "categorias novas"}` : ""].filter(Boolean).join(" e ") || "Nenhum campo ou categoria nova"}. Só é criado quando você confirmar.</p></>)}
  </Sheet>;
}
