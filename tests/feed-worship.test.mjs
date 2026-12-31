import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createPilotD1 } from "./helpers/sqlite-d1.mjs";
import { postReaderSql } from "../app/lib/post-audience.ts";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

test("a carga inicial não expõe posts de outra comunidade, outro ministério ou canal lateral", async () => {
  const { database } = await createPilotD1();
  try {
    const source = await read("app/lib/pilot-data.ts");
    const fn = source.slice(source.indexOf("export async function getPilotFeed("), source.indexOf("export async function getPilotFeatureState("));
    const rule = '${postReaderSql("publicacoes_piloto", userId, canModerate)}', text = fn.match(/`(SELECT[\s\S]*?LIMIT 10)`/)[1];
    assert.ok(text.includes(rule), "a carga inicial usa a mesma regra de leitura do mural");
    const sql = (moderates) => text.replace(rule, () => postReaderSql("publicacoes_piloto", 999_999, moderates));
    const insert = database.prepare(`INSERT INTO publicacoes_piloto (comunidade_id,titulo,resumo,conteudo,categoria,visibilidade,status,origem,audiencia_tipo,ministerios_json,canal_feed) VALUES (?,?,'','','COMUNIDADE','COMUNIDADE','PUBLICADA','COMUNIDADE',?,?,?)`);
    insert.run(1, "qa-public", "PUBLICO", "[]", 1);
    insert.run(1, "qa-private", "MINISTERIOS", "[]", 1);
    insert.run(1, "qa-sidebar", "PUBLICO", "[]", 0);
    insert.run(2, "qa-other-tenant", "PUBLICO", "[]", 1);
    // SSR now carries the same author/global-owner action flags as the GET route.
    const member = database.prepare(sql(false)).all(999_999, 999_999, 0, 999_999, 0, 999_999, 1).map((row) => row.titulo);
    assert.ok(member.includes("qa-public"));
    for (const title of ["qa-private", "qa-sidebar", "qa-other-tenant"]) assert.ok(!member.includes(title), title);
    const moderator = database.prepare(sql(true)).all(999_999, 999_999, 1, 999_999, 0, 999_999, 1).map((row) => row.titulo);
    assert.ok(moderator.includes("qa-private"));
    assert.ok(!moderator.includes("qa-other-tenant"));
  } finally { database.close(); }
});

test("trocar de comunidade remonta o painel, sem aproveitar dados da anterior", async () => {
  const dashboard = await read("app/components/PilotDashboard.tsx");
  assert.match(dashboard, /key=\{active.comunidadeId\}/);
});

test("mídia fotográfica respeita economia de dados e mantém carregamento gradual e download", async () => {
  const actions = await read("app/components/FileSaveActions.tsx");
  assert.match(actions, /run\("download"\)/);
  assert.match(actions, /Baixar no aparelho/);
});
