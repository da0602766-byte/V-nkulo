import { getD1 } from "../../../../db";
import { recordTenantAudit } from "../../../lib/tenant-audit";
import { requireTenantPermission, type TenantContext } from "../../../lib/tenant";
import { rateLimit } from "../../../lib/access-security";
import { getCommunityHierarchy } from "../../../lib/community-hierarchy-storage";
import { getSubscription } from "../../../lib/commerce";
import { threadReadersSql } from "../../../lib/day-thread-audience";
import { scheduleWebPushDelivery } from "../../../lib/push-delivery-queue";

// O Fio do dia é uma leitura de várias fontes que já existem, ordenada pela
// hora em que cada coisa aconteceu. Só os registros manuais nascem aqui — o
// que o sistema não capta sozinho, como uma visita pastoral ou um imprevisto.

const CAMADAS = ["CULTOS", "PESSOAS", "OPERACAO", "CUIDADO"] as const;
const VISIBILIDADES = ["COMUNIDADE", "LIDERANCA", "PASTORAL"] as const;
type Camada = (typeof CAMADAS)[number];
type Visibilidade = (typeof VISIBILIDADES)[number];

const MAX_ITENS = 200;
const MAX_TITULO = 160;
const MAX_DETALHE = 900;
const FUSO_COMUNIDADE = "America/Sao_Paulo";

type ItemFio = {
  id: string;
  camada: Camada;
  titulo: string;
  detalhe: string;
  ocorreEm: string;
  origem: string;
  origemId: number;
  manual: boolean;
  autor?: string;
  pessoa?: { id: number; nome: string; foto: string | null; titulo: string | null; papel: string | null };
  visibilidade?: Visibilidade;
  podeRetirar?: boolean;
};

const formatadorDia = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO_COMUNIDADE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const formatadorPartes = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO_COMUNIDADE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function chaveDiaValida(valor: string | null) {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [ano, mes, dia] = valor.split("-").map(Number);
  const conferida = new Date(Date.UTC(ano, mes - 1, dia));
  return (
    conferida.getUTCFullYear() === ano &&
    conferida.getUTCMonth() === mes - 1 &&
    conferida.getUTCDate() === dia
  );
}

// Converte meia-noite civil de São Paulo em UTC sem depender do fuso do
// servidor. Workers usam UTC; deixar Date escolher o fuso deslocava os
// registros feitos à noite para o dia seguinte no Brasil.
function meiaNoiteUtc(chave: string) {
  const [ano, mes, dia] = chave.split("-").map(Number);
  const palpite = Date.UTC(ano, mes - 1, dia);
  const partes = Object.fromEntries(
    formatadorPartes
      .formatToParts(new Date(palpite))
      .filter((parte) => parte.type !== "literal")
      .map((parte) => [parte.type, Number(parte.value)]),
  );
  const representacaoUtc = Date.UTC(
    partes.year,
    partes.month - 1,
    partes.day,
    partes.hour,
    partes.minute,
    partes.second,
  );
  return new Date(palpite - (representacaoUtc - palpite));
}

// A janela é sempre um dia civil da comunidade. Sem isso a consulta viraria
// varredura da tabela inteira assim que a comunidade tivesse histórico.
function dia(url: URL) {
  const bruto = url.searchParams.get("dia");
  const chave = chaveDiaValida(bruto) ? bruto! : formatadorDia.format(new Date());
  const inicio = meiaNoiteUtc(chave);
  const proximoDia = new Date(
    Date.UTC(
      Number(chave.slice(0, 4)),
      Number(chave.slice(5, 7)) - 1,
      Number(chave.slice(8, 10)) + 1,
    ),
  );
  const proximaChave = [
    proximoDia.getUTCFullYear(),
    String(proximoDia.getUTCMonth() + 1).padStart(2, "0"),
    String(proximoDia.getUTCDate()).padStart(2, "0"),
  ].join("-");
  const fim = new Date(
    meiaNoiteUtc(proximaChave).getTime() - 1000,
  );
  return { inicio: inicio.toISOString(), fim: fim.toISOString() };
}

function normalizarCamada(valor: unknown): Camada {
  const candidato = String(valor || "").toUpperCase();
  return (CAMADAS as readonly string[]).includes(candidato)
    ? (candidato as Camada)
    : "PESSOAS";
}

function normalizarVisibilidade(valor: unknown): Visibilidade {
  const candidato = String(valor || "").toUpperCase();
  return (VISIBILIDADES as readonly string[]).includes(candidato)
    ? (candidato as Visibilidade)
    : "LIDERANCA";
}

function comFuso(valor: string) {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(valor) ? `${valor.replace(" ", "T")}Z` : valor;
}

// Quem lê o quê. Um registro marcado para a pastoral não aparece para a
// liderança comum, e o de liderança não aparece para membro — a filtragem é
// feita no SQL, não na interface, para não depender de botão escondido.
function visibilidadesVisiveis({ permissions, hierarchy }: Pick<TenantContext, "permissions" | "hierarchy">): Visibilidade[] {
  const visiveis: Visibilidade[] = ["COMUNIDADE"];
  if (permissions.includes("people.view") || permissions.includes("leadership.panel.view")) {
    visiveis.push("LIDERANCA");
  }
  if (hierarchy ? hierarchy.access.includes("pas") : (
    permissions.includes("pastoral.panel.view") ||
    permissions.includes("community.admin.view")
  )) {
    visiveis.push("PASTORAL");
  }
  return visiveis;
}

// Escrever para quem cuida é sempre permitido a quem registra: contar algo à
// liderança ou aos pastores não abre a leitura do que os outros contaram. Para
// a comunidade inteira, vale a mesma permissão de publicar no mural.
function visibilidadesParaEscrever(context: Pick<TenantContext, "permissions" | "hierarchy">): Visibilidade[] {
  if (!context.hierarchy) return visibilidadesVisiveis(context);
  return [
    ...(context.permissions.includes("feed.publish") || context.permissions.includes("leadership.panel.view") ? ["COMUNIDADE" as const] : []),
    "LIDERANCA",
    "PASTORAL",
  ];
}

export async function GET(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { comunidadeId, userId, permissions } = access.context;
  const endereco = new URL(request.url);
  const db = getD1();
  if (access.context.communityAccess === "FEED_ONLY") {
    return Response.json({ error: "O Fio do dia exige vínculo com a comunidade." }, { status: 403 });
  }
  if (endereco.searchParams.get("alcance") === "1") return alcance(db, access.context, access.user.nome);
  if (endereco.searchParams.get("sinais") === "1") return sinais(db, access.context, dia(endereco));
  const { inicio, fim } = dia(endereco);
  const itens: ItemFio[] = [];

  // Cultos e encontros do dia.
  if (permissions.includes("events.view")) {
    const eventos = await db
      .prepare(
        `SELECT id, titulo, descricao, local, inicia_em
         FROM eventos_comunidade
         WHERE comunidade_id = ?
           AND (status = 'PUBLICADO' OR ? = 1)
           AND datetime(inicia_em) BETWEEN datetime(?) AND datetime(?)
         ORDER BY datetime(inicia_em) ASC
         LIMIT ?`,
      )
      .bind(comunidadeId, permissions.includes("events.manage") ? 1 : 0, inicio, fim, MAX_ITENS)
      .all<{ id: number; titulo: string; descricao: string; local: string; inicia_em: string }>();
    for (const linha of eventos.results || []) {
      itens.push({
        id: `evento-${linha.id}`,
        camada: "CULTOS",
        titulo: linha.titulo,
        detalhe: linha.local || linha.descricao || "",
        ocorreEm: linha.inicia_em,
        origem: "Evento",
        origemId: linha.id,
        manual: false,
      });
    }
  }

  // Escalas em que esta pessoa foi designada.
  const escalas = await db
    .prepare(
      `SELECT e.id, e.titulo, e.local, e.inicia_em, d.funcao, d.status
       FROM escala_designacoes d
       JOIN escalas_ministerio e ON e.id = d.escala_id
       WHERE d.comunidade_id = ?
         AND d.usuario_id = ?
         AND d.ativo = 1
         AND e.status NOT IN ('RASCUNHO', 'AGENDADA', 'CANCELADA', 'ARQUIVADA')
         AND datetime(e.inicia_em) BETWEEN datetime(?) AND datetime(?)
       ORDER BY datetime(e.inicia_em) ASC
       LIMIT ?`,
    )
    .bind(comunidadeId, userId, inicio, fim, MAX_ITENS)
    .all<{ id: number; titulo: string; local: string; inicia_em: string; funcao: string; status: string }>();
  for (const linha of escalas.results || []) {
    itens.push({
      id: `escala-${linha.id}`,
      camada: "CULTOS",
      titulo: linha.titulo,
      detalhe: [linha.funcao, linha.local].filter(Boolean).join(" · "),
      ocorreEm: linha.inicia_em,
      origem: "Escala",
      origemId: linha.id,
      manual: false,
    });
  }

  // Visitantes recebidos no dia, agrupados: quatorze linhas iguais não são
  // catorze acontecimentos, são um só.
  let totalVisitantesDia = 0;
  if (permissions.includes("visitors.view")) {
    const visitantes = await db
      .prepare(
        `SELECT COUNT(*) AS total, MIN(criado_em) AS primeiro
         FROM visitantes
         WHERE comunidade_id = ?
           AND ativo = 1
           AND escopo_confirmado = 1
           AND datetime(criado_em) BETWEEN datetime(?) AND datetime(?)`,
      )
      .bind(comunidadeId, inicio, fim)
      .first<{ total: number; primeiro: string | null }>();
    const total = Number(visitantes?.total || 0);
    totalVisitantesDia = total;
    if (total > 0 && visitantes?.primeiro) {
      itens.push({
        id: "visitantes-do-dia",
        camada: "PESSOAS",
        titulo: total === 1 ? "1 visitante recebido" : `${total} visitantes recebidos`,
        detalhe: "Abrir a lista para acompanhar o contato",
        ocorreEm: visitantes.primeiro,
        origem: "Visitantes",
        origemId: 0,
        manual: false,
      });
    }
  }

  // Pedidos abertos no dia — só a contagem, nunca o corpo. O que é
  // confidencial não vaza para o fio de quem não pode abrir o pedido.
  const visiveis = visibilidadesVisiveis(access.context);
  const marcadores = visiveis.map(() => "?").join(",");
  const [pedidos, publicacoes, registros, visitantesPorCategoria, escalasDoDia] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS total, MIN(criado_em) AS primeiro
         FROM solicitacoes_comunidade
         WHERE comunidade_id = ?
           AND datetime(criado_em) BETWEEN datetime(?) AND datetime(?)`,
      )
      .bind(comunidadeId, inicio, fim)
      .first<{ total: number; primeiro: string | null }>(),
    db
      .prepare(
        `SELECT p.id, p.titulo, p.criado_em
         FROM publicacoes_piloto p
         WHERE p.comunidade_id = ?
           AND p.status = 'PUBLICADA'
           AND (p.audiencia_tipo <> 'MINISTERIOS' OR p.criado_por = ? OR ? = 1 OR EXISTS (
             SELECT 1 FROM json_each(p.ministerios_json) audiencia
             JOIN ministerio_voluntarios mv ON mv.ministerio_id = CAST(audiencia.value AS INTEGER)
             JOIN ministerios_comunidade m ON m.id = mv.ministerio_id AND m.comunidade_id = p.comunidade_id
             WHERE mv.usuario_id = ? AND mv.ativo = 1))
           AND datetime(p.criado_em) BETWEEN datetime(?) AND datetime(?)
         ORDER BY datetime(p.criado_em) ASC
         LIMIT 20`,
      )
      .bind(comunidadeId, userId, permissions.includes("feed.moderate") ? 1 : 0, userId, inicio, fim)
      .all<{ id: number; titulo: string; criado_em: string }>(),
    db
      .prepare(
        `SELECT f.id, f.camada, f.titulo, f.detalhe, f.ocorre_em, f.visibilidade, f.autor_usuario_id, u.nome AS autor,
          u.foto_perfil, uc.papel, oc.titulo AS titulo_oficial
         FROM fio_registros f
         LEFT JOIN usuarios u ON u.id = f.autor_usuario_id
         LEFT JOIN usuario_comunidades uc ON uc.usuario_id = f.autor_usuario_id AND uc.comunidade_id = f.comunidade_id AND uc.status = 'ATIVO'
         LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
         WHERE f.comunidade_id = ?
           AND f.ativo = 1
           AND (f.visibilidade IN (${marcadores}) OR f.autor_usuario_id = ?)
           AND datetime(f.ocorre_em) BETWEEN datetime(?) AND datetime(?)
         ORDER BY datetime(f.ocorre_em) ASC
         LIMIT ?`,
      )
      .bind(comunidadeId, ...visiveis, userId, inicio, fim, MAX_ITENS)
      .all<{
        id: number; camada: string; titulo: string; detalhe: string;
        ocorre_em: string; visibilidade: string; autor_usuario_id: number; autor: string | null;
        foto_perfil: string | null; papel: string | null; titulo_oficial: string | null;
      }>(),
    permissions.includes("visitors.view")
      ? db
          .prepare(
            `SELECT COALESCE(vc.nome, 'Sem categoria') AS nome, COUNT(*) AS total
             FROM visitantes v
             LEFT JOIN visitante_categorias vc ON vc.id = v.categoria_id
             WHERE v.comunidade_id = ?
               AND v.ativo = 1
               AND v.escopo_confirmado = 1
               AND datetime(v.criado_em) BETWEEN datetime(?) AND datetime(?)
             GROUP BY vc.id, vc.nome
             ORDER BY total DESC
             LIMIT 6`,
          )
          .bind(comunidadeId, inicio, fim)
          .all<{ nome: string; total: number }>()
      : Promise.resolve({ results: [] as { nome: string; total: number }[] }),
    db
      .prepare(
        `SELECT COUNT(*) AS total,
          SUM(CASE WHEN d.status = 'CONFIRMADA' THEN 1 ELSE 0 END) AS confirmadas
         FROM escala_designacoes d
         JOIN escalas_ministerio e ON e.id = d.escala_id
         WHERE d.comunidade_id = ?
           AND d.ativo = 1
           AND e.status NOT IN ('RASCUNHO', 'AGENDADA', 'CANCELADA', 'ARQUIVADA')
           AND datetime(e.inicia_em) BETWEEN datetime(?) AND datetime(?)`,
      )
      .bind(comunidadeId, inicio, fim)
      .first<{ total: number; confirmadas: number }>(),
  ]);
  const totalPedidos = Number(pedidos?.total || 0);
  if (totalPedidos > 0 && pedidos?.primeiro) {
    itens.push({
      id: "pedidos-do-dia",
      camada: "CUIDADO",
      titulo: totalPedidos === 1 ? "1 pedido recebido" : `${totalPedidos} pedidos recebidos`,
      detalhe: "Abrir a triagem para ver o que precisa de resposta",
      ocorreEm: pedidos.primeiro,
      origem: "Pedidos",
      origemId: 0,
      manual: false,
    });
  }
  for (const linha of publicacoes.results || []) {
    itens.push({
      id: `publicacao-${linha.id}`,
      camada: "PESSOAS",
      titulo: linha.titulo,
      detalhe: "Publicado no mural",
      ocorreEm: linha.criado_em,
      origem: "Mural",
      origemId: linha.id,
      manual: false,
    });
  }
  for (const linha of registros.results || []) {
    itens.push({
      id: `fio-${linha.id}`,
      camada: normalizarCamada(linha.camada),
      titulo: linha.titulo,
      detalhe: linha.detalhe || "",
      ocorreEm: linha.ocorre_em,
      origem: "Registro",
      origemId: linha.id,
      manual: true,
      autor: linha.autor || undefined,
      ...(linha.autor ? { pessoa: { id: linha.autor_usuario_id, nome: linha.autor, foto: linha.foto_perfil, titulo: linha.titulo_oficial, papel: linha.papel } } : {}),
      visibilidade: normalizarVisibilidade(linha.visibilidade),
      podeRetirar: podeRetirar(access.context, linha),
    });
  }

  // O banco grava "2026-12-30 12:35:00" em UTC, sem dizer que é UTC. Sem esta
  // marca, o aparelho lia como hora local: o registro aparecia três horas depois.
  for (const item of itens) item.ocorreEm = comFuso(item.ocorreEm);
  itens.sort(
    (esquerda, direita) =>
      Date.parse(esquerda.ocorreEm) - Date.parse(direita.ocorreEm),
  );

  const resumo = {
    visitantes: permissions.includes("visitors.view")
      ? totalVisitantesDia
      : null,
    pedidos: totalPedidos,
    registros: itens.length,
    escalas: {
      total: Number(escalasDoDia?.total || 0),
      confirmadas: Number(escalasDoDia?.confirmadas || 0),
    },
    visitantesPorCategoria: (visitantesPorCategoria.results || []).map((linha) => ({
      nome: linha.nome,
      total: Number(linha.total || 0),
    })),
  };

  return Response.json({
    ok: true,
    dia: inicio,
    itens: itens.slice(0, MAX_ITENS),
    resumo,
  });
}

export async function POST(request: Request) {
  const access = await requireTenantPermission("fio.register");
  if ("error" in access) return access.error;
  const { comunidadeId, userId } = access.context;
  const db = getD1();
  if (!await rateLimit(request, "fio-registro", String(userId), 30)) {
    return Response.json(
      { error: "Você registrou muita coisa em pouco tempo. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": "900" } },
    );
  }

  let corpo: Record<string, unknown>;
  try {
    corpo = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Envio inválido." }, { status: 400 });
  }

  const titulo = String(corpo.titulo || "").trim().slice(0, MAX_TITULO);
  if (!titulo) {
    return Response.json(
      { error: "Escreva um título para o registro." },
      { status: 400 },
    );
  }
  const detalhe = String(corpo.detalhe || "").trim().slice(0, MAX_DETALHE);
  const camada = normalizarCamada(corpo.camada);
  const visibilidade = normalizarVisibilidade(corpo.visibilidade);
  if (!visibilidadesParaEscrever(access.context).includes(visibilidade)) {
    return Response.json(
      { error: "Seu perfil não pode registrar conteúdo com essa visibilidade." },
      { status: 403 },
    );
  }
  const avisar = corpo.avisar === true;
  // Avisar mexe com o celular dos outros: poucas vezes seguidas, e o registro
  // só é gravado depois de saber que o aviso cabe.
  if (avisar && !await rateLimit(request, "fio-aviso", String(userId), 5)) {
    return Response.json(
      { error: "Você já avisou várias vezes agora há pouco. Registre sem aviso ou aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": "900" } },
    );
  }
  const bruto = String(corpo.ocorreEm || "");
  const ocorreEm = bruto && !Number.isNaN(Date.parse(bruto))
    ? new Date(bruto).toISOString()
    : new Date().toISOString();

  const inserido = await db
    .prepare(
      `INSERT INTO fio_registros
        (comunidade_id, autor_usuario_id, camada, titulo, detalhe, ocorre_em, visibilidade)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
    )
    .bind(comunidadeId, userId, camada, titulo, detalhe, ocorreEm, visibilidade)
    .first<{ id: number }>();

  await recordTenantAudit(
    db,
    access.context,
    userId,
    "FIO_REGISTRO_CRIADO",
    "SUCESSO",
    { registroId: inserido?.id, camada, visibilidade, avisar },
  );
  const avisados = avisar && inserido?.id
    ? await avisarLeitores(db, access.context, { id: inserido.id, titulo, visibilidade, autor: access.user.nome })
    : 0;

  return Response.json({
    ok: true,
    id: inserido?.id,
    avisados,
    message: "Registro adicionado ao fio do dia.",
  });
}

// Quem escreveu pode retirar o próprio registro. Quem modera o mural retira o
// que foi mostrado à comunidade inteira, e nada do que é reservado.
function podeRetirar(
  context: Pick<TenantContext, "permissions" | "userId">,
  registro: { autor_usuario_id: number; visibilidade: string },
) {
  return Number(registro.autor_usuario_id) === context.userId ||
    (registro.visibilidade === "COMUNIDADE" && context.permissions.includes("feed.moderate"));
}

export async function DELETE(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { comunidadeId, userId } = access.context;
  if (access.context.communityAccess === "FEED_ONLY") {
    return Response.json({ error: "Ação não permitida." }, { status: 403 });
  }
  const corpo = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = Number(corpo?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Registro inválido." }, { status: 400 });
  const db = getD1();
  const registro = await db
    .prepare("SELECT autor_usuario_id, visibilidade FROM fio_registros WHERE id = ? AND comunidade_id = ? AND ativo = 1")
    .bind(id, comunidadeId)
    .first<{ autor_usuario_id: number; visibilidade: string }>();
  // A mesma resposta para "não existe" e "não é seu": o número não revela nada.
  if (!registro || !podeRetirar(access.context, registro)) {
    return Response.json({ error: "Registro não encontrado." }, { status: 404 });
  }
  await db.batch([
    db.prepare("UPDATE fio_registros SET ativo = 0, atualizado_em = CURRENT_TIMESTAMP WHERE id = ? AND comunidade_id = ?")
      .bind(id, comunidadeId),
    // O aviso já entregue deixa de mostrar o que foi retirado.
    db.prepare(`UPDATE notificacoes_sistema SET titulo = 'Registro retirado do Fio do dia', mensagem = 'Quem escreveu retirou este registro.'
      WHERE comunidade_id = ? AND entidade_id = ? AND destino_rota = ?`)
      .bind(comunidadeId, id, DESTINO_FIO),
  ]);
  await recordTenantAudit(db, access.context, userId, "FIO_REGISTRO_RETIRADO", "SUCESSO", {
    registroId: id, visibilidade: registro.visibilidade, proprio: Number(registro.autor_usuario_id) === userId,
  });
  return Response.json({ ok: true });
}

const DESTINO_FIO = "/painel?view=fio";
const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || "Alguém";

// As duas condições que valem para a comunidade inteira, e não para cada pessoa.
async function regraDeLeitura(db: ReturnType<typeof getD1>, context: TenantContext) {
  const [hierarquia, assinatura] = await Promise.all([
    getCommunityHierarchy(context.comunidadeId, db),
    getSubscription(context.comunidadeId),
  ]);
  const existe = {
    people: context.modules.includes("people"),
    pastoral: !assinatura || assinatura.plan.recursos.includes("reports"),
  };
  return (visibilidade: Visibilidade) => threadReadersSql(visibilidade, hierarquia?.levels, existe);
}

// Quantas pessoas vão ler, para quem escreve decidir antes de compartilhar.
// Só números, e só das opções que esta pessoa pode usar.
async function alcance(db: ReturnType<typeof getD1>, context: TenantContext, autor: string) {
  if (!context.permissions.includes("fio.register")) {
    return Response.json({ error: "Seu acesso ainda não registra no Fio do dia." }, { status: 403 });
  }
  const leitores = await regraDeLeitura(db, context);
  const opcoes = visibilidadesParaEscrever(context);
  const contagem = await db
    .prepare(
      `SELECT ${opcoes.map((opcao) => `SUM(CASE WHEN ${leitores(opcao)} THEN 1 ELSE 0 END) AS ${opcao}`).join(", ")}
       FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
       WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND uc.usuario_id <> ?`,
    )
    .bind(context.comunidadeId, context.userId)
    .first<Record<string, number>>();
  return Response.json(
    { autor: primeiroNome(autor), alcance: Object.fromEntries(opcoes.map((opcao) => [opcao, Number(contagem?.[opcao] || 0)])) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

// O que o mural precisa para convidar a pessoa ao Fio: quantos registros ela
// fez hoje e quantos pedidos de oração chegaram na semana. Nunca o conteúdo, e
// um pedido sozinho não aparece, para não apontar para alguém.
async function sinais(db: ReturnType<typeof getD1>, context: TenantContext, hoje: { inicio: string; fim: string }) {
  const linha = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM fio_registros WHERE comunidade_id = ?1 AND autor_usuario_id = ?2 AND ativo = 1
          AND datetime(ocorre_em) BETWEEN datetime(?3) AND datetime(?4)) AS meus,
        (SELECT COUNT(*) FROM solicitacoes_comunidade WHERE comunidade_id = ?1 AND solicitante_id <> ?2 AND tipo = 'ORACAO'
          AND status <> 'CONCLUIDA' AND datetime(criado_em) >= datetime('now', '-7 days')) AS oracoes,
        (SELECT json_group_array(ocorre_em) FROM (SELECT ocorre_em FROM fio_registros WHERE comunidade_id = ?1 AND autor_usuario_id = ?2 AND ativo = 1
          AND datetime(ocorre_em) BETWEEN datetime(?3) AND datetime(?4) ORDER BY datetime(ocorre_em) LIMIT 12)) AS horas`,
    )
    .bind(context.comunidadeId, context.userId, hoje.inicio, hoje.fim)
    .first<{ meus: number; oracoes: number; horas: string }>();
  const oracoes = Number(linha?.oracoes || 0);
  return Response.json(
    { meus: Number(linha?.meus || 0), oracoes: oracoes >= 2 ? oracoes : 0, horas: JSON.parse(linha?.horas || "[]") },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

// O texto só aparece no aviso quando é para todos. Para a liderança e para os
// pastores, a tela bloqueada diz apenas que há algo para ler.
async function avisarLeitores(
  db: ReturnType<typeof getD1>,
  context: TenantContext,
  registro: { id: number; titulo: string; visibilidade: Visibilidade; autor: string },
) {
  const leitores = await regraDeLeitura(db, context);
  const nome = primeiroNome(registro.autor);
  const [titulo, mensagem] = {
    COMUNIDADE: [`${nome} registrou no Fio do dia`, registro.titulo],
    LIDERANCA: ["Novo registro para a liderança", "Abra o Fio do dia para ler."],
    PASTORAL: ["Novo registro reservado aos pastores", "Abra o Fio do dia para ler com privacidade."],
  }[registro.visibilidade];
  const resultado = await db
    .prepare(
      `INSERT INTO notificacoes_sistema
        (tipo, titulo, mensagem, area, entidade_id, usuario_id, comunidade_id, remetente_usuario_id, destino_rota, criado_por)
       SELECT 'INFO', ?, ?, 'USUARIOS', ?, uc.usuario_id, ?, ?, ?, 'VÍNKULO'
       FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
       WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND uc.usuario_id <> ?
         AND ${leitores(registro.visibilidade)}`,
    )
    .bind(titulo.slice(0, 120), mensagem.slice(0, 500), registro.id, context.comunidadeId, context.userId, DESTINO_FIO,
      context.comunidadeId, context.userId)
    .run();
  const total = Number(resultado.meta.changes || 0);
  if (total) scheduleWebPushDelivery(db);
  return total;
}
