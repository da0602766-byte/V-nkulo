import { normalizeBrazilianPhone, validateCpfCnpj } from "../../../lib/brazilian-validation";
import { lookupCep } from "../../../lib/cep";
import { getSessionUser } from "../../../lib/local-auth";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user?.ativo) return Response.json({ error: "Faça login para continuar." }, { status: 401 });
  const url = new URL(request.url);
  const type = url.searchParams.get("tipo");
  const value = url.searchParams.get("valor") || "";
  if (type === "documento") return Response.json({ valido: validateCpfCnpj(value) });
  if (type === "celular") {
    const normalized = normalizeBrazilianPhone(value);
    return Response.json({ valido: Boolean(normalized), normalizado: normalized || "" });
  }
  if (type === "cep") {
    const result = await lookupCep(value);
    if (result.state === "invalid") return Response.json({ error: "CEP inválido." }, { status: 400 });
    if (result.state === "missing") return Response.json({ error: "CEP não encontrado." }, { status: 404 });
    if (result.state !== "ok") return Response.json({ error: "Consulta de CEP temporariamente indisponível." }, { status: 503 });
    return Response.json({ valido: true, endereco: result.address });
  }
  return Response.json({ error: "Tipo de validação não suportado." }, { status: 400 });
}
