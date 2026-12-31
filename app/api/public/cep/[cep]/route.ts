import { rateLimit } from "../../../../lib/access-security";
import { locateCep, lookupCep } from "../../../../lib/cep";

/** Preenche cidade e bairro nos cadastros feitos antes de entrar. */
export async function GET(request: Request, { params }: { params: Promise<{ cep: string }> }) {
  if (!await rateLimit(request, "cep", request.headers.get("cf-connecting-ip") || "local", 40)) return Response.json({ error: "Muitas consultas. Aguarde alguns minutos." }, { status: 429 });
  const result = await lookupCep((await params).cep);
  // `ponto=1` acrescenta a posição aproximada, para ordenar comunidades por perto.
  const near = result.state === "ok" && new URL(request.url).searchParams.get("ponto") === "1" ? { ponto: await locateCep(result.address.cep) } : null;
  if (result.state === "ok") return Response.json({ ...result.address, ...near }, { headers: { "Cache-Control": "private, max-age=86400" } });
  return Response.json({ error: result.state === "offline" ? "Consulta de CEP indisponível agora." : "CEP não encontrado." }, { status: { offline: 503, missing: 404, invalid: 400 }[result.state] });
}
