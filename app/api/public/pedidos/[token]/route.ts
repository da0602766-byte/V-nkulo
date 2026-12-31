import { getD1 } from "../../../../../db";
import { auditAccess, rateLimit } from "../../../../lib/access-security";
import { normalizeBrazilianPhone, onlyDigits } from "../../../../lib/brazilian-validation";
import { lookupCep } from "../../../../lib/cep";
import { cleanupExternalContacts, EXTERNAL_PREFIX, externalAccount, LINK_PREFIX, openOutsideLink } from "../../../../lib/external-requests";
import { notifyUser } from "../../../../lib/pilot-notifications";
import { PRAYERS, VISITS } from "../../../../lib/prayer-suggestions";
import { resolveRepositoryRecipients } from "../../../../lib/request-recipients";
import { routeRequestToRepository } from "../../../../lib/request-repositories";
import { outsideRequestLimit } from "../../../../lib/request-limits";

const headers = { "Cache-Control": "no-store" };
const refuse = (error: string, status = 400) => Response.json({ error }, { status, headers });
// Texto simples: sem caracteres de controle, que atrapalham a leitura na fila.
const clean = (value: unknown, maximum: number) => typeof value === "string" ? [...value].filter((letter) => letter === "\n" || letter.charCodeAt(0) > 31).join("").trim().slice(0, maximum) : "";
const PERIODS: Record<string, [string, string]> = { MANHA: ["Manhã", "09:00"], TARDE: ["Tarde", "15:00"], NOITE: ["Noite", "19:30"] };

/** Oração ou visita pedida por quem não tem conta, pelo link que a comunidade compartilhou. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, network = request.headers.get("cf-connecting-ip") || "local";
  // Freio para robôs; o limite de cada pessoa é contado depois de conferir o pedido.
  if (!await rateLimit(request, "pedido-fora", network, 30)) return refuse("Muitos pedidos saíram desta rede. Aguarde 15 minutos para enviar outro.", 429);
  const db = getD1(), open = await openOutsideLink(db, token);
  if (!open) return refuse("Este link não recebe mais pedidos. Peça um novo à comunidade.", 404);
  if (!await rateLimit(request, "pedido-fora-link", String(open.community.id), 80)) return refuse("Muitos pedidos chegaram agora. Tente de novo em alguns minutos.", 429);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return refuse("Não foi possível ler o pedido.");
  // Campo invisível para pessoas; quem preenche é robô. A resposta igual não ensina nada a ele.
  if (clean(body.site, 200)) return Response.json({ ok: true }, { status: 201, headers });
  const kind = body.tipo === "ORACAO" || body.tipo === "VISITA" ? body.tipo : null;
  if (!kind) return refuse("Escolha oração ou visita.");
  const visit = kind === "VISITA", anonymous = !visit && body.anonimo === true, text = clean(body.texto, 2000), name = anonymous ? "Prefere não se identificar" : clean(body.nome, 120).replace(/\s+/g, " ");
  const phone = body.telefone ? normalizeBrazilianPhone(body.telefone) : "";
  if (text.length < 10) return refuse("Conte um pouco mais sobre o que você precisa.");
  if (name.length < 2) return refuse("Escreva o seu nome.");
  if (phone === null) return refuse("Confira o celular com DDD.");
  if (visit && !phone) return refuse("Para combinar a visita, informe um celular com DDD.");
  if (body.aceite !== true) return refuse("Autorize o uso dos dados para enviar.");
  const contact = phone && ["WHATSAPP", "TELEFONE"].includes(String(body.contato)) ? String(body.contato) : "";
  let place = "", availability = "", preferred: string | null = null;
  if (visit) {
    const cep = onlyDigits(body.cep, 8), number = clean(body.numero, 20), extra = clean(body.complemento, 120);
    const found = await lookupCep(cep);
    if (found.state === "missing" || found.state === "invalid") return refuse("Este CEP não existe. Confira os números.");
    const street = clean(body.rua, 160) || (found.state === "ok" ? found.address.logradouro : "");
    if (!street || !number) return refuse("Informe a rua e o número.");
    place = [`${street}, ${number}`, extra, found.state === "ok" ? [found.address.bairro, `${found.address.cidade} - ${found.address.estado}`].filter(Boolean).join(", ") : "", `CEP ${cep.replace(/(\d{5})(\d{3})/, "$1-$2")}`].filter(Boolean).join(" · ");
    const period = PERIODS[String(body.periodo)], day = clean(body.dia, 10);
    availability = period ? period[0] : "Qualquer horário";
    if (day) {
      const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T${period?.[1] || "15:00"}:00-03:00`) : NaN;
      if (!Number.isFinite(at) || at < Date.now() - 86400000 || at > Date.now() + 180 * 86400000) return refuse("Escolha um dia nos próximos seis meses.");
      preferred = new Date(at).toISOString();
    }
  }
  const theme = (visit ? VISITS : PRAYERS).find((item) => item.id === body.tema);
  const title = `${visit ? "Visita" : "Oração"}${theme ? `: ${theme.t}` : " (pedido de fora)"}`, pastoral = body.pastores === true;
  const blocked = await outsideRequestLimit(db, open.community.id, kind, network, phone || "");
  if (blocked) return blocked;
  const author = await externalAccount(db);
  if (!author) return refuse("Não foi possível enviar agora. Tente novamente.", 503);
  const community = open.community.id;
  // O pedido e o contato nascem juntos: nunca fica um sem o outro.
  const saved = await db.batch([
    db.prepare(`INSERT INTO solicitacoes_comunidade(comunidade_id,solicitante_id,tipo,titulo,descricao,visibilidade,preferencia_contato,disponibilidade,data_preferencial,contato_autorizado) VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .bind(community, author, kind, title, text + (place ? `\n\nEndereço: ${place}` : ""), pastoral ? "PASTORAL" : "PRIVADA", contact, availability, preferred, phone ? 1 : 0),
    db.prepare(`INSERT OR REPLACE INTO configuracoes(chave,valor,atualizado_por) SELECT '${EXTERNAL_PREFIX}'||last_insert_rowid(),?,'pedido-de-fora'`).bind(JSON.stringify({ nome: name, telefone: phone || "" })),
    db.prepare("UPDATE configuracoes SET valor=json_set(valor,'$.recebidos',COALESCE(json_extract(valor,'$.recebidos'),0)+1) WHERE chave=? AND json_valid(valor)").bind(LINK_PREFIX + community),
  ]);
  const id = Number(saved[0].meta.last_row_id);
  const repository = await routeRequestToRepository(db, { communityId: community, requestId: id, requestType: kind, forwardedBy: author });
  const recipients = await resolveRepositoryRecipients(db, community, repository, pastoral);
  const item = await db.prepare("SELECT id FROM solicitacao_repositorio_itens WHERE solicitacao_id=? AND comunidade_id=? LIMIT 1").bind(id, community).first<{ id: number }>();
  const rows = [
    ...recipients.map((user) => db.prepare("INSERT OR IGNORE INTO solicitacao_destinatarios(solicitacao_id,comunidade_id,usuario_id,notificado_em) VALUES(?,?,?,CURRENT_TIMESTAMP)").bind(id, community, user)),
    ...(item ? [db.prepare("INSERT INTO solicitacao_eventos(comunidade_id,item_id,solicitacao_id,tipo,mensagem,visivel_membro,criado_por) VALUES(?,?,?,'PEDIDO_RECEBIDO','Chegou pelo link compartilhado da comunidade.',1,?)").bind(community, item.id, id, author)] : []),
  ];
  for (let index = 0; index < rows.length; index += 50) await db.batch(rows.slice(index, index + 50));
  // O aviso aparece na tela bloqueada: nem nome nem assunto saem da fila.
  await Promise.all(recipients.map((userId) => notifyUser(db, { userId, title: visit ? "Alguém de fora pediu uma visita" : "Alguém de fora pediu oração", message: "Abra o Vínkulo para ver os detalhes com privacidade.", entityId: id, area: "SOLICITACOES", destination: "/painel?view=solicitacoes&aba=atendimento", createdBy: "pedido-de-fora" })));
  await auditAccess("PEDIDO_DE_FORA_RECEBIDO", null, { solicitacaoId: id, tipo: kind, destinatarios: recipients.length }, community);
  await cleanupExternalContacts(db);
  return Response.json({ ok: true }, { status: 201, headers });
}
