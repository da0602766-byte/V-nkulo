import { getD1 } from "../../../../db";
import { getSessionUser } from "../../../lib/local-auth";
import {
  DEFAULT_COMMUNITY_CREATION_FIELDS,
  parseCommunityCreationAnswers,
  parseCommunityCreationFields,
} from "../../../lib/community-creation";
import { normalizeCommunityModules } from "../../../lib/community-modules";
import { hierarchyLevel, parseHierarchyLevels } from "../../../lib/community-hierarchy.mjs";
import { hasGlobalMinistryManagement, hasGlobalScheduleManagement } from "../../../lib/ministry-access";
import { getActiveTenantContext } from "../../../lib/tenant";
import { recordTenantAudit } from "../../../lib/tenant-audit";
import { overLimit } from "../../../lib/send-limits";
import { cityOf, getPlace, placeFromCep, savePlace, tidyCity, type CommunityPlace } from "../../../lib/community-place";

function clean(value: unknown, maximum: number) {
  return String(value ?? "").trim().slice(0, maximum);
}

type Context = NonNullable<Awaited<ReturnType<typeof getActiveTenantContext>>["context"]>;
type SessionUser = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;
const mayEdit = (user: SessionUser, context: Context) =>
  Boolean(user.system_owner) || context.isCommunityOwner || context.communityAccess === "OWNER" || context.papel === "ADMIN_COMUNIDADE";
// Quem a assinante liberou para a página pública muda a apresentação e a
// cidade. O nome da comunidade continua só com quem administra.
const mayDescribe = (user: SessionUser, context: Context) => mayEdit(user, context) || Boolean(context.hierarchy?.access.includes("apa"));

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: "Faça login para continuar." }, { status: 401 });
  }
  const tenant = await getActiveTenantContext(user);
  if (!tenant.context) {
    return Response.json({ error: "Selecione uma comunidade." }, { status: 409 });
  }
  const row = await getD1()
    .prepare(
      `SELECT id, nome, slug, descricao_publica, cidade_publica, criado_em
       FROM comunidades WHERE id = ? AND status = 'ATIVA' LIMIT 1`,
    )
    .bind(tenant.context.comunidadeId)
    .first<Record<string, unknown>>();
  if (!row) {
    return Response.json({ error: "Comunidade não encontrada." }, { status: 404 });
  }
  // Quem só observa o mural (proprietário da plataforma) não recebe números nem equipes.
  const context = tenant.context;
  const inside = context.communityAccess !== "FEED_ONLY";
  const canEdit = mayEdit(user, context);
  const lugar = mayDescribe(user, context) ? await getPlace(context.comunidadeId) : null;
  const perfil = inside ? await profileNumbers(context) : null;
  return Response.json(
    {
      ...perfil,
      community: {
        id: Number(row.id),
        nome: String(row.nome || ""),
        slug: String(row.slug || ""),
        descricao: String(row.descricao_publica || ""),
        cidade: tidyCity(String(row.cidade_publica || "")),
        // O CEP só volta para quem pode mudar; a comunidade vê a cidade.
        ...(lugar ? { cep: lugar.cep, bairro: lugar.bairro, localizada: Boolean(lugar.ponto) } : {}),
        criadoEm: String(row.criado_em || ""),
      },
      canEdit,
      canDescribe: mayDescribe(user, context),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Totais, liderança e equipes do perfil. Os totais são só números; as equipes
 * seguem a mesma regra da área de Ministérios: cada pessoa vê aquelas em que está.
 */
async function profileNumbers(context: Context) {
  const db = getD1();
  const cid = context.comunidadeId, uid = context.userId;
  const has = (permission: string, module: string) =>
    context.permissions.includes(permission as never) && (context.modules as string[]).includes(module);
  const seesTeams = has("ministries.view", "ministries");
  const everyTeam = hasGlobalMinistryManagement(context) || hasGlobalScheduleManagement(context) ? 1 : 0;
  const [totals, teams, officials] = await Promise.all([
    db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1 WHERE uc.comunidade_id = ?1 AND uc.status = 'ATIVO') AS pessoas,
        (SELECT COUNT(*) FROM ministerios_comunidade WHERE comunidade_id = ?1 AND status = 'ATIVO') AS ministerios,
        (SELECT COUNT(*) FROM celulas WHERE comunidade_id = ?1 AND escopo_confirmado = 1 AND ativo = 1) AS celulas,
        (SELECT COUNT(*) FROM eventos_comunidade WHERE comunidade_id = ?1 AND status = 'PUBLICADO' AND datetime(COALESCE(termina_em, inicia_em)) >= datetime('now')) AS eventos`,
    ).bind(cid).first<Record<string, number>>(),
    seesTeams
      ? db.prepare(
          `SELECT m.id, m.nome, m.categoria, u.nome AS lider_nome,
            (SELECT json_group_array(json_object('id', p.id, 'nome', p.nome, 'foto', p.foto_perfil, 'titulo', p.titulo, 'papel', p.papel)) FROM (
              SELECT pessoa.id, pessoa.nome, pessoa.foto_perfil, oc.titulo, vinculo.papel
              FROM ministerio_voluntarios mv
              JOIN usuarios pessoa ON pessoa.id = mv.usuario_id AND pessoa.ativo = 1
              JOIN usuario_comunidades vinculo ON vinculo.usuario_id = mv.usuario_id AND vinculo.comunidade_id = mv.comunidade_id AND vinculo.status = 'ATIVO'
              LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = vinculo.id
              WHERE mv.ministerio_id = m.id AND mv.comunidade_id = m.comunidade_id AND mv.ativo = 1
              ORDER BY CASE WHEN mv.papel = 'LIDER' THEN 0 ELSE 1 END, pessoa.nome LIMIT 3) p) AS equipe
           FROM ministerios_comunidade m
           LEFT JOIN usuario_comunidades uc ON uc.usuario_id = m.responsavel_usuario_id AND uc.comunidade_id = m.comunidade_id AND uc.status = 'ATIVO'
           LEFT JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
           WHERE m.comunidade_id = ?1 AND m.status = 'ATIVO'
             AND (?2 = 1 OR m.responsavel_usuario_id = ?3 OR EXISTS (
               SELECT 1 FROM ministerio_voluntarios own WHERE own.ministerio_id = m.id AND own.comunidade_id = m.comunidade_id AND own.usuario_id = ?3 AND own.ativo = 1))
           ORDER BY m.nome, m.id LIMIT 60`,
        ).bind(cid, everyTeam, uid).all<Record<string, unknown>>()
      : null,
    db.prepare(
      `SELECT u.id, u.nome, u.foto_perfil AS foto, oc.titulo, uc.papel, uc.id AS vinculo
       FROM oficiais_comunidade oc
       JOIN usuario_comunidades uc ON uc.id = oc.usuario_comunidade_id AND uc.status = 'ATIVO'
       JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
       WHERE uc.comunidade_id = ? AND TRIM(COALESCE(oc.titulo, '')) <> '' ORDER BY u.nome LIMIT 200`,
    ).bind(cid).all<{ id: number; nome: string; foto: string | null; titulo: string; papel: string; vinculo: number }>(),
  ]);
  const seesRecords = context.permissions.includes("people.view");
  return {
    numeros: {
      pessoas: Number(totals?.pessoas || 0),
      ministerios: seesTeams ? Number(totals?.ministerios || 0) : null,
      celulas: has("cells.view", "cells") ? Number(totals?.celulas || 0) : null,
      eventos: has("events.view", "events") ? Number(totals?.eventos || 0) : null,
    },
    equipes: (teams?.results || []).map((team) => ({
      id: Number(team.id), nome: String(team.nome || ""), categoria: String(team.categoria || ""),
      lider: String(team.lider_nome || ""), pessoas: JSON.parse(String(team.equipe || "[]")),
    })),
    // Quem serve do diaconato para cima, do nível mais alto para o mais simples.
    lideres: officials.results
      .map((person) => ({ id: Number(person.id), nome: person.nome, foto: person.foto || "", titulo: person.titulo, papel: person.papel, nivel: hierarchyLevel(person.titulo, person.papel), ...(seesRecords ? { vinculo: Number(person.vinculo) } : {}) }))
      .filter((person) => person.nivel > 1)
      .sort((left, right) => right.nivel - left.nivel || left.nome.localeCompare(right.nome, "pt-BR"))
      .slice(0, 24),
  };
}

/**
 * Registra apenas uma solicitação. A comunidade só nasce depois da análise
 * e ativação explícita pelo proprietário global na Área do Proprietário.
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return Response.json(
      { error: "Crie uma conta ou entre para solicitar uma comunidade." },
      { status: 401 },
    );
  }
  if (!user.ativo) {
    return Response.json({ error: "Usuário inativo." }, { status: 403 });
  }
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "A ficha enviada é inválida." }, { status: 400 });
  }
  const nome = clean(payload.nome, 120);
  const descricao = clean(payload.descricao, 600);
  const cidade = clean(payload.cidade, 120);
  const emailInstitucional = clean(payload.emailInstitucional, 180).toLowerCase();
  if (
    nome.length < 3 ||
    descricao.length < 20 ||
    cidade.length < 2 ||
    !/^\S+@\S+\.\S+$/.test(emailInstitucional)
  ) {
    return Response.json(
      { error: "Informe nome, cidade, descrição e e-mail institucional válidos." },
      { status: 400 },
    );
  }
  const db = getD1();
  const blocked = await overLimit(db, "comunidade", user.id);
  if (blocked) return blocked;
  const configRow = await db
    .prepare(
      "SELECT valor FROM configuracoes WHERE chave = 'community_creation_form:v1' LIMIT 1",
    )
    .first<{ valor: string }>();
  let fieldSource: unknown = DEFAULT_COMMUNITY_CREATION_FIELDS;
  try {
    if (configRow?.valor) fieldSource = JSON.parse(configRow.valor);
  } catch {
    fieldSource = DEFAULT_COMMUNITY_CREATION_FIELDS;
  }
  const fields = parseCommunityCreationFields(fieldSource);
  const answers = parseCommunityCreationAnswers(payload.extraFields, fields);
  if ("error" in answers) {
    return Response.json({ error: answers.error }, { status: 400 });
  }
  const modules = normalizeCommunityModules(payload.modules, []);
  if (!modules.length) {
    return Response.json(
      { error: "Selecione ao menos uma aba operacional para a comunidade." },
      { status: 400 },
    );
  }
  const hierarchy = payload.hierarchy === undefined ? null : parseHierarchyLevels(payload.hierarchy);
  if (payload.hierarchy !== undefined && !hierarchy) {
    return Response.json(
      { error: "Revise a hierarquia: acessos com dados de pessoas começam em Aspirante." },
      { status: 400 },
    );
  }
  const duplicate = await db
    .prepare(
      `SELECT id FROM solicitacoes_criacao_comunidade
       WHERE solicitante_id = ? AND status IN ('PENDENTE', 'EM_ANALISE')
       LIMIT 1`,
    )
    .bind(user.id)
    .first<{ id: number }>();
  if (duplicate) {
    return Response.json(
      {
        error:
          "Você já possui uma solicitação em análise. Aguarde a decisão do proprietário.",
      },
      { status: 409 },
    );
  }
  const result = await db
    .prepare(
      `INSERT INTO solicitacoes_criacao_comunidade
       (solicitante_id, nome, descricao, cidade, email_institucional,
        ficha_criacao, status)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDENTE')`,
    )
    .bind(
      user.id,
      nome,
      descricao,
      cidade,
      emailInstitucional,
      JSON.stringify({ respostas: answers.data, modules, ...(hierarchy ? { hierarchy } : {}) }),
    )
    .run();
  const requestId = Number(result.meta.last_row_id);
  await db
    .prepare(
      `INSERT INTO auditoria_piloto
       (comunidade_id, usuario_id, evento, resultado, metadados)
       VALUES (NULL, ?, 'SOLICITACAO_CRIACAO_COMUNIDADE_REGISTRADA', 'SUCESSO', ?)`,
    )
    .bind(
      user.id,
      JSON.stringify({ solicitacaoId: requestId, nome, cidade, modules }),
    )
    .run();
  return Response.json(
    {
      requestId,
      status: "PENDENTE",
      message:
        "Solicitação enviada. O proprietário revisará, configurará e ativará a comunidade.",
    },
    { status: 202 },
  );
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: "Faça login para continuar." }, { status: 401 });
  }
  const tenant = await getActiveTenantContext(user);
  if (!tenant.context) {
    return Response.json({ error: "Selecione uma comunidade." }, { status: 409 });
  }
  const canEdit = mayEdit(user, tenant.context);
  if (!mayDescribe(user, tenant.context)) {
    return Response.json(
      { error: "Você não pode editar esta comunidade." },
      { status: 403 },
    );
  }
  const payload = (((await request.json().catch(() => null)) ?? {})) as Record<string, unknown>;
  const nome = canEdit ? clean(payload.nome, 120) : tenant.context.comunidadeNome;
  const descricao = clean(payload.descricao, 600);
  let cidade = tidyCity(clean(payload.cidade, 120)), lugar: CommunityPlace | null | undefined;
  if (nome.length < 3 || descricao.length < 20 || (cidade.length < 2 && !payload.cep)) {
    return Response.json(
      { error: "Informe nome, cidade e uma descrição com pelo menos 20 caracteres." },
      { status: 400 },
    );
  }
  const db = getD1(), before = await getPlace(tenant.context.comunidadeId);
  if (payload.cep) {
    const cep = String(payload.cep).replace(/\D/g, "");
    if (before?.cep === cep && before.ponto) cidade = cityOf(before);
    else {
      const blocked = await overLimit(db, "edicao", user.id);
      if (blocked) return blocked;
      const found = await placeFromCep(cep);
      if ("error" in found) return Response.json({ error: found.error }, { status: found.status });
      lugar = found; cidade = cityOf(found);
    }
  } else if (before && (payload.cep === "" || cidade !== cityOf(before))) lugar = null; // Cidade escrita à mão: a posição antiga não vale mais.
  await db
    .prepare(
      `UPDATE comunidades SET nome = CASE WHEN ? = 1 THEN ? ELSE nome END, descricao_publica = ?, cidade_publica = ?
       WHERE id = ? AND status = 'ATIVA'`,
    )
    .bind(canEdit ? 1 : 0, nome, descricao, cidade, tenant.context.comunidadeId)
    .run();
  if (lugar !== undefined) await savePlace(tenant.context.comunidadeId, lugar, user.id).run();
  await recordTenantAudit(
    db,
    tenant.context,
    user.id,
    "PERFIL_DA_COMUNIDADE_ATUALIZADO",
    "SUCESSO",
    { comunidadeId: tenant.context.comunidadeId },
  );
  return Response.json({ updated: true, cidade });
}
