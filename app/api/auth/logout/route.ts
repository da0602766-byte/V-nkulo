import { NextResponse } from "next/server";
import { destroySession } from "../../../lib/local-auth";

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }
  await destroySession();
  const response = NextResponse.redirect(new URL("/login", request.url), 303);
  // A cópia de navegação sai junto com a conta; a página de entrada apaga o conteúdo.
  response.cookies.set("vk_copia", "", { path: "/", maxAge: 0 });
  return response;
}
