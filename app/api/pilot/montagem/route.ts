import { getD1 } from "../../../../db";
import { getSubscription } from "../../../lib/commerce";
import { chooseModules, communitySetupKey, getCommunitySetup, parseMeetings, saveMeetings, SETUP_STEPS, upsert, type SetupState, type SetupStep } from "../../../lib/community-setup";
import { entryRulesKey, parseEntryRules, saveSetting } from "../../../lib/entry";
import { requireTenantPermission } from "../../../lib/tenant";
import { recordTenantAudit } from "../../../lib/tenant-audit";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

async function owner() {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return { error: access.error } as const;
  if (!access.context.isCommunityOwner) return { error: fail("Só quem responde pelo projeto faz esta escolha.", 403) } as const;
  const subscription = await getSubscription(access.context.comunidadeId);
  if (!subscription?.active) return { error: fail("Esta comunidade não tem um plano ativo.", 409) } as const;
  return { ...access, plan: subscription.plan } as const;
}

/** Áreas ligadas agora e as que o plano permite. */
export async function GET() {
  const access = await owner();
  if ("error" in access) return access.error;
  const setup = await getCommunitySetup(getD1(), access.context.comunidadeId);
  return Response.json({ construcao: setup && { feito: setup.feito.length, total: SETUP_STEPS.length, adiado: setup.adiado }, modulos: access.context.modules, plano: { nome: access.plan.nome, modulos: access.plan.modulos } }, { headers });
}

/** Primeira arrumação da comunidade e, a qualquer momento, as áreas ligadas dentro do plano. */
export async function POST(request: Request) {
  const access = await owner();
  if ("error" in access) return access.error;
  const { context, user, plan } = access, db = getD1(), id = context.comunidadeId;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null, action = String(body?.acao || "");
  const setup = await getCommunitySetup(db, id);
  const keep = (state: SetupState, step: SetupStep) => upsert(db, communitySetupKey(id), JSON.stringify({ ...state, feito: SETUP_STEPS.filter((item) => item === step || state.feito.includes(item)) }), user.id);

  if (action === "AREAS") {
    const modules = chooseModules(body?.modulos, plan.modulos);
    if (!modules) return fail("Escolha pelo menos uma área do seu plano.", 400);
    await db.batch([upsert(db, `community_modules:${id}`, JSON.stringify(modules), user.id), ...(setup ? [keep(setup, "mod")] : [])]);
    await recordTenantAudit(db, context, user.id, "AREAS_DA_COMUNIDADE_ATUALIZADAS", "SUCESSO", { antes: context.modules, depois: modules });
    return Response.json({ ok: true, modulos: modules }, { headers });
  }
  if (action === "INICIAR") {
    // Comunidade que já funciona: reabre sem esconder nada de quem está dentro.
    if (setup) { if (setup.adiado) await upsert(db, communitySetupKey(id), JSON.stringify({ ...setup, adiado: false }), user.id).run(); return Response.json({ ok: true }, { headers }); }
    const had = async (query: string, ...values: (string | number)[]) => Boolean(await db.prepare(query).bind(...values).first());
    const [cor, cul, min, hie, ent, con] = await Promise.all([had("SELECT 1 FROM configuracoes WHERE chave = ?", `community_theme:${id}`), had("SELECT 1 FROM eventos_comunidade WHERE comunidade_id = ? LIMIT 1", id), had("SELECT 1 FROM ministerios_comunidade WHERE comunidade_id = ? AND status = 'ATIVO'", id), had("SELECT 1 FROM configuracoes WHERE chave = ?", `community_hierarchy:${id}`), had("SELECT 1 FROM configuracoes WHERE chave = ?", entryRulesKey(id)), had("SELECT 1 FROM usuario_comunidades WHERE comunidade_id = ? AND usuario_id <> ? AND status = 'ATIVO' LIMIT 1", id, user.id)]);
    const feito: SetupStep[] = [...(cor ? ["cor" as const] : []), "mod", ...(cul ? ["cul" as const] : []), ...(min ? ["min" as const] : []), ...(hie ? ["hie" as const] : []), ...(ent ? ["ent" as const] : []), ...(con ? ["con" as const] : [])];
    await upsert(db, communitySetupKey(id), JSON.stringify({ feito, encontros: [], refazer: true, adiado: false }), user.id).run();
    await recordTenantAudit(db, context, user.id, "MONTAGEM_DA_COMUNIDADE_REABERTA", "SUCESSO", {});
    return Response.json({ ok: true }, { status: 201, headers });
  }
  if (!setup) return fail("A montagem desta comunidade já foi concluída.", 409);
  if (action === "ENCONTROS") {
    if (!context.modules.includes("events")) return fail("Ligue a área Eventos para marcar os encontros.", 409);
    const meetings = parseMeetings(body?.encontros);
    if (!meetings?.length) return fail("Adicione pelo menos um encontro.", 400);
    await saveMeetings(db, id, user.id, setup, meetings);
    await keep({ ...setup, encontros: meetings }, "cul").run();
    await recordTenantAudit(db, context, user.id, "ENCONTROS_DA_SEMANA_CRIADOS", "SUCESSO", { total: meetings.length });
    return Response.json({ ok: true, encontros: meetings }, { headers });
  }
  if (action === "ENTRADA") {
    const rules = parseEntryRules(body?.entrada);
    if (!rules) return fail("Confira as perguntas e o recado de boas-vindas.", 400);
    await db.batch([saveSetting(db, entryRulesKey(id), rules, user.id), keep(setup, "ent")]);
    await recordTenantAudit(db, context, user.id, "ENTRADA_DA_COMUNIDADE_ATUALIZADA", "SUCESSO", { nivel: rules.nivel, ministerios: rules.ministerios, celula: rules.celula, recado: Boolean(rules.boas) });
    return Response.json({ ok: true, entrada: rules }, { headers });
  }
  if (action === "ADIAR") {
    await upsert(db, communitySetupKey(id), JSON.stringify({ ...setup, adiado: true }), user.id).run();
    return Response.json({ ok: true }, { headers });
  }
  if (action === "FEITO" && ["cor", "min", "hie", "con"].includes(String(body?.passo))) {
    await keep(setup, body!.passo as SetupStep).run();
    return Response.json({ ok: true }, { headers });
  }
  if (action === "CONCLUIR") {
    await db.prepare("DELETE FROM configuracoes WHERE chave = ?").bind(communitySetupKey(id)).run();
    await recordTenantAudit(db, context, user.id, "MONTAGEM_DA_COMUNIDADE_CONCLUIDA", "SUCESSO", { feito: setup.feito });
    return Response.json({ ok: true }, { headers });
  }
  return fail("Ação não reconhecida.", 400);
}
