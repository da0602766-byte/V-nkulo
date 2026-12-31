import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O vinext aplica este teto a todo formulário com arquivo, não só a Server Actions.
  // O padrão de 1 MB recusava fotos antes de a rota responder. O teto de cada rota
  // continua em worker/index.ts (validateApiRequest) e em deploy/hostinger/http-server.mjs.
  experimental: { serverActions: { bodySizeLimit: "21mb" } },
};

export default nextConfig;
