import { rateLimit } from "../../../../lib/access-security";
import { lookupCep } from "../../../../lib/cep";

/** Preenche cidade e bairro nos cadastros feitos antes de entrar. */
export async function GET(request: Request, { params }: { params: Promise<{ cep: string }> }) {
  if (!await rateLimit(request, "cep", request.headers.get("cf-connecting-ip") || "local", 40)) return Response.json({ error: "Muitas consultas. Aguarde alguns minutos." }, { status: 429 });
  const result = await lookupCep((await params).cep);
  if (result.state === "ok") return Response.json(result.address, { headers: { "Cache-Control": "private, max-age=86400" } });
  return Response.json({ error: result.state === "offline" ? "Consulta de CEP indisponível agora." : "CEP não encontrado." }, { status: { offline: 503, missing: 404, invalid: 400 }[result.state] });
}
