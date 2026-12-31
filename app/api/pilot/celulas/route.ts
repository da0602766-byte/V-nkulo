import { getD1 } from "../../../../db";
import { recordTenantAudit } from "../../../lib/tenant-audit";
import { requireTenantPermission } from "../../../lib/tenant";
import { overLimit } from "../../../lib/send-limits";

type CellRow = {
  id: number;
  membros: string;
  dias_reuniao: string;
  lider_usuario_id: number | null;
  vice_lider_usuario_id: number | null;
  ativo: number;
  [key: string]: unknown;
};

// O histórico de relatórios de célula desce por (data_reuniao, id).
type CellReportCursor = { data: string; id: number };

function encodeCellReportCursor(cursor: CellReportCursor) {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeCellReportCursor(value: string | null): CellReportCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as Partial<CellReportCursor>;
    const id = Number(parsed.id);
    if (typeof parsed.data !== "string" || !Number.isInteger(id) || id <= 0) {
      return null;
    }
    return { data: parsed.data, id };
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const access = await requireTenantPermission("cells.view");
  if ("error" in access) return access.error;
  const db = getD1();
  const canManage = access.context.permissions.includes("cells.manage");
  await db.prepare(
    `UPDATE celulas SET ativo = 0, arquivada_em = CURRENT_TIMESTAMP,
       atualizado_em = CURRENT_TIMESTAMP
     WHERE comunidade_id = ? AND ativo = 1 AND escopo_confirmado = 1
       AND datetime(COALESCE(ultimo_relatorio_em, criado_em)) <= datetime('now', '-60 days')`,
  ).bind(access.context.comunidadeId).run();
  const result = await db.prepare(
    `SELECT c.id, c.nome, c.responsavel, c.membros, c.observacoes,
      c.dias_reuniao, c.endereco_publico, c.descricao_publica,
      c.rede, c.horario_texto, c.temas, c.foto_capa,
      c.lider_usuario_id, c.vice_lider_usuario_id, c.ultimo_relatorio_em,
      c.arquivada_em, c.ativo, c.criado_em, c.criado_por,
      lider.nome AS lider_nome, vice.nome AS vice_lider_nome,
      COUNT(v.id) AS visitantes_ativos
     FROM celulas c
     LEFT JOIN usuarios lider ON lider.id = c.lider_usuario_id
     LEFT JOIN usuarios vice ON vice.id = c.vice_lider_usuario_id
     LEFT JOIN visitantes v ON v.celula_id = c.id
       AND v.comunidade_id = c.comunidade_id AND v.ativo = 1
       AND v.escopo_confirmado = 1
     WHERE c.comunidade_id = ? AND c.escopo_confirmado = 1
       AND (c.ativo = 1 OR ? = 1)
     GROUP BY c.id ORDER BY c.ativo DESC, c.nome`,
  ).bind(access.context.comunidadeId, canManage ? 1 : 0).all<CellRow>();
  const cellAddress = new URL(request.url);
  const reportCursor = decodeCellReportCursor(
    cellAddress.searchParams.get("cursorRelatorios"),
  );
  const requestedReportSize = Number(
    cellAddress.searchParams.get("limiteRelatorios") || 0,
  );
  const reportPageSize =
    Number.isInteger(requestedReportSize) && requestedReportSize > 0
      ? Math.min(requestedReportSize, 250)
      : 250;
  const memberLists = new Map(result.results.map((cell) => [Number(cell.id), parseArray(cell.membros)]));
  // Só as pessoas citadas nas células. A lista da comunidade inteira vai
  // apenas para quem administra, que escolhe líderes e integrantes nela.
  const mentioned = [...new Set(result.results.flatMap((cell) => [
    cell.lider_usuario_id, cell.vice_lider_usuario_id,
    ...memberLists.get(Number(cell.id))!.map((member) => (member as Record<string, unknown>).userId),
  ]).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
  const [agenda, reports, requests, users, requestsForUser] = await Promise.all([
    db.prepare(
      `SELECT id, celula_id, titulo, inicia_em, termina_em, lembrete,
        visibilidade, criado_por_usuario_id FROM celula_agenda
       WHERE comunidade_id = ? AND datetime(termina_em) >= datetime('now', '-7 days')
       ORDER BY inicia_em ASC LIMIT 250`,
    ).bind(access.context.comunidadeId).all(),
    // O histórico de relatórios é o único destes quatro conjuntos que cresce
    // indefinidamente: agenda é limitada pela janela de datas e a lista de
    // pessoas pelo tamanho da comunidade. Por isso é o que ganha cursor.
    db.prepare(
      `SELECT r.id, r.celula_id, r.data_reuniao, r.aconteceu, r.presentes,
        r.visitantes, r.observacoes, r.criado_em, r.versao, u.nome AS enviado_por_nome
       FROM celula_relatorios r LEFT JOIN usuarios u ON u.id = r.enviado_por_usuario_id
       WHERE r.comunidade_id = ?
         AND (? = 0 OR r.data_reuniao < ? OR (r.data_reuniao = ? AND r.id < ?))
       ORDER BY r.data_reuniao DESC, r.id DESC LIMIT ?`,
    ).bind(
      access.context.comunidadeId,
      reportCursor ? 1 : 0,
      reportCursor?.data ?? "",
      reportCursor?.data ?? "",
      reportCursor?.id ?? 0,
      reportPageSize + 1,
    ).all<{ id: number; data_reuniao: string; celula_id: number }>(),
    db.prepare(
      // Pendentes primeiro: o histórico antigo não pode empurrar quem espera.
      `SELECT s.id, s.celula_id, s.nome, s.contato, s.mensagem, s.status, s.criado_em,
        u.id AS usuario_id, u.foto_perfil, uc.papel, COALESCE(oc.titulo, '') AS titulo
       FROM celula_solicitacoes s
       LEFT JOIN usuario_comunidades uc ON uc.usuario_id = s.usuario_id AND uc.comunidade_id = s.comunidade_id AND uc.status = 'ATIVO'
       LEFT JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
       LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
       WHERE s.comunidade_id = ? AND s.status = 'PENDENTE'
       ORDER BY s.criado_em DESC LIMIT 250`,
    ).bind(access.context.comunidadeId).all(),
    db.prepare(
      `SELECT u.id, u.nome, u.email, u.telefone, u.foto_perfil, uc.papel, COALESCE(oc.titulo, '') AS titulo
       FROM usuario_comunidades uc
       JOIN usuarios u ON u.id = uc.usuario_id
       LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
       WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1
         AND (? = 1 OR u.id IN (SELECT value FROM json_each(?)))
       ORDER BY u.nome ASC LIMIT 2000`,
    ).bind(access.context.comunidadeId, canManage ? 1 : 0, JSON.stringify(mentioned)).all<{
      id: number;
      nome: string;
      email: string;
      telefone: string | null;
      foto_perfil: string | null;
      papel: string;
      titulo: string;
    }>(),
    db.prepare(
      `SELECT id, celula_id, status, criado_em, atualizado_em
       FROM celula_solicitacoes
       WHERE comunidade_id = ? AND usuario_id = ?
       ORDER BY atualizado_em DESC, id DESC LIMIT 100`,
    ).bind(access.context.comunidadeId, access.user.id).all<{
      id: number;
      celula_id: number;
      status: string;
      criado_em: string;
      atualizado_em: string;
    }>(),
  ]);

  const hasMoreReports = reports.results.length > reportPageSize;
  if (hasMoreReports) reports.results.length = reportPageSize;
  const lastReport = reports.results[reports.results.length - 1];
  const nextReportCursor =
    hasMoreReports && lastReport
      ? encodeCellReportCursor({
          data: String(lastReport.data_reuniao ?? ""),
          id: Number(lastReport.id),
        })
      : null;
  const usersById = new Map(users.results.map((user) => [Number(user.id), user]));
  const cells = result.results.map((cell) => {
    const creatorEmail = String(cell.criado_por || "").trim().toLocaleLowerCase("pt-BR");
    const canOperate = canManage || creatorEmail === access.user.email.trim().toLocaleLowerCase("pt-BR") || Number(cell.lider_usuario_id) === access.user.id || Number(cell.vice_lider_usuario_id) === access.user.id;
    const members = memberLists.get(Number(cell.id))!;
    const leader = usersById.get(Number(cell.lider_usuario_id));
    const ownRequest = requestsForUser.results.find((request) => Number(request.celula_id) === Number(cell.id));
    const memberOfCell = members.some((member) => {
      const source = member as Record<string, unknown>;
      return source.kind === "COMMUNITY" && Number(source.userId) === access.user.id;
    });
    // Só quem opera a célula vê a lista completa de integrantes (contato de
    // todo mundo). Mas a própria pessoa precisa saber se já participa — daí
    // este campo, calculado sem expor ninguém além de quem está perguntando.
    const ownMembership = members.find(
      (member) => Number((member as Record<string, unknown>).userId) === access.user.id,
    ) as Record<string, unknown> | undefined;
    const cellData = { ...cell };
    delete cellData.criado_por;
    return {
      ...cellData,
      observacoes: canOperate ? cell.observacoes : null,
      membros_total: members.filter((member) => String((member as Record<string, unknown>).kind) === "COMMUNITY").length,
      lider_titulo: leader?.titulo || "",
      lider_papel: leader?.papel || "MEMBRO",
      lider_foto: leader?.foto_perfil || null,
      minha_participacao: (ownMembership?.role as string | undefined) || (ownMembership ? "MEMBER" : null),
      membros: canOperate ? members.map((member) => {
        const source = member as Record<string, unknown>;
        const profile = usersById.get(Number(source.userId));
        return profile ? {
          ...source,
          name: profile.nome,
          titulo: profile.titulo,
          email: profile.email,
          telefone: profile.telefone,
          fotoPerfil: profile.foto_perfil,
          papelComunidade: profile.papel,
        } : source;
      }) : ownMembership ? members.flatMap((member) => {
        // Quem participa vê com quem caminha: nome, foto e papel, sem contato.
        // Visitantes de fora e quem já saiu da comunidade não aparecem.
        const source = member as Record<string, unknown>;
        const profile = usersById.get(Number(source.userId));
        return source.kind === "COMMUNITY" && profile ? [{
          id: `u-${profile.id}`, kind: "COMMUNITY", userId: profile.id, name: profile.nome, role: source.role || "MEMBER",
          titulo: profile.titulo, papelComunidade: profile.papel, fotoPerfil: profile.foto_perfil,
        }] : [];
      }) : [],
      dias_reuniao: parseArray(cell.dias_reuniao),
      temas: parseArray(cell.temas),
      can_operate: canOperate,
      agenda: agenda.results.filter((item) => Number(item.celula_id) === Number(cell.id) && (canOperate || item.visibilidade === "PUBLICO")),
      relatorios: canOperate ? reports.results.filter((item) => Number(item.celula_id) === Number(cell.id)).slice(0, 12) : [],
      solicitacoes: canOperate ? requests.results.filter((item) => Number(item.celula_id) === Number(cell.id) && item.status === "PENDENTE") : [],
      membro_atual: memberOfCell,
      solicitacao_id: ownRequest?.id ?? null,
      solicitacao_status: ownRequest?.status ?? null,
      solicitacao_criada_em: ownRequest?.criado_em ?? null,
    };
  });
  return Response.json({
    celulas: cells,
    minhasSolicitacoes: requestsForUser.results,
    // Nulo quando o histórico de relatórios chegou ao fim.
    nextReportCursor,
    availableUsers: canManage ? users.results.map((user) => ({ id: user.id, nome: user.nome, papel: user.papel, titulo: user.titulo, foto_perfil: user.foto_perfil })) : [],
    canManage,
  }, { headers: { "Cache-Control": "no-store" } });
}

function parseArray(value: unknown) {
  try {
    const parsed = JSON.parse(String(value || "[]"));
    return Array.isArray(parsed) ? parsed.slice(0, 100) : [];
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  const access = await requireTenantPermission("cells.manage");
  if ("error" in access) return access.error;
  const payload = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const nome = String(payload.nome || "").trim().slice(0, 100);
  const legacyRequest = !payload.liderUsuarioId && Boolean(String(payload.responsavel || "").trim());
  const liderUsuarioId = Number(payload.liderUsuarioId || (legacyRequest ? access.user.id : 0));
  const observacoes = String(payload.observacoes || "").trim().slice(0, 1000);
  const endereco = String(payload.enderecoPublico || "").trim().slice(0, 240);
  const descricao = String(payload.descricaoPublica || "").trim().slice(0, 700);
  const rede = String(payload.rede || "").trim().slice(0, 80);
  const horario = String(payload.horarioTexto || "").trim().slice(0, 120);
  const dias = Array.isArray(payload.diasReuniao)
    ? payload.diasReuniao.map(String).filter((day) => ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"].includes(day))
    : String(payload.diasReuniao || "").split(",").filter((day) => ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"].includes(day));
  if (legacyRequest && !dias.length) dias.push("QUA");
  if (!nome || !Number.isInteger(liderUsuarioId) || liderUsuarioId <= 0 || !dias.length) {
    return Response.json({ error: "Informe nome, líder e ao menos um dia de reunião." }, { status: 400 });
  }
  const db = getD1();
  const blocked = await overLimit(db, "grupo", access.user.id);
  if (blocked) return blocked;
  const leader = legacyRequest
    ? await db.prepare(`SELECT id, nome FROM usuarios WHERE id = ? AND ativo = 1`).bind(liderUsuarioId).first<{ id: number; nome: string }>()
    : await db.prepare(
        `SELECT u.id, u.nome FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id
         WHERE uc.usuario_id = ? AND uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1`,
      ).bind(liderUsuarioId, access.context.comunidadeId).first<{ id: number; nome: string }>();
  if (!leader) return Response.json({ error: "Selecione um líder ativo desta comunidade." }, { status: 400 });
  const duplicate = await db.prepare(
    `SELECT id FROM celulas WHERE comunidade_id = ? AND nome = ? COLLATE NOCASE AND ativo = 1`,
  ).bind(access.context.comunidadeId, nome).first();
  if (duplicate) return Response.json({ error: "Já existe uma célula ativa com esse nome." }, { status: 409 });
  const responsibleName = legacyRequest ? String(payload.responsavel).trim().slice(0, 120) : leader.nome;
  const members = [{ id: `u-${leader.id}`, kind: "COMMUNITY", userId: leader.id, name: leader.nome, role: "LEADER" }];
  const result = await db.prepare(
    `INSERT INTO celulas
     (comunidade_id, nome, responsavel, membros, observacoes, dias_reuniao,
      endereco_publico, descricao_publica, rede, horario_texto, lider_usuario_id, ativo,
      escopo_confirmado, criado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`,
  ).bind(access.context.comunidadeId, nome, responsibleName, JSON.stringify(members), observacoes || null, JSON.stringify([...new Set(dias)]), endereco, descricao, rede, horario, leader.id, access.user.email).run();
  const cellId = Number(result.meta.last_row_id);
  await recordTenantAudit(db, access.context, access.user.id, "CELULA_V45_CRIADA", "SUCESSO", { celulaId: cellId, dias });
  return Response.json({ id: cellId }, { status: 201 });
}
