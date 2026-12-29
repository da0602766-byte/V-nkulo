// O wrangler lê os segredos do Worker de um arquivo .dev.vars ao lado do seu
// arquivo de configuração. Este script materializa esse arquivo a partir das
// variáveis de ambiente do container, para que nenhum segredo fique gravado na
// imagem nem no repositório.
import { writeFileSync } from "node:fs";

/** Lidas por worker/index.ts e db/runtime-env.ts. */
const OPCIONAIS = [
  "SYSTEM_OWNER_EMAIL",
  "SYSTEM_OWNER_LOCKED_BEFORE",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_CREDENTIALS_SECRET",
  "MERCADO_PAGO_ACCESS_TOKEN",
  "MERCADO_PAGO_WEBHOOK_SECRET",
];

/** O worker declara AUTH_SECRET como obrigatório; sem ele a sessão não valida. */
const OBRIGATORIAS = ["AUTH_SECRET"];

const [destino] = process.argv.slice(2);
if (!destino) {
  console.error("[vinkulo] uso: write-dev-vars.mjs <caminho do .dev.vars>");
  process.exit(64);
}

const ausentes = OBRIGATORIAS.filter((nome) => !process.env[nome]);
if (ausentes.length > 0) {
  console.error(
    `[vinkulo] variáveis obrigatórias ausentes: ${ausentes.join(", ")}. ` +
      "Defina-as no env_file do compose antes de subir o container.",
  );
  process.exit(78);
}

// Formato dotenv: aspas duplas com escape de \, " e quebras de linha.
const citar = (valor) =>
  `"${valor.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}"`;

const linhas = [];
for (const nome of [...OBRIGATORIAS, ...OPCIONAIS]) {
  const valor = process.env[nome];
  if (valor === undefined || valor === "") continue;
  linhas.push(`${nome}=${citar(valor)}`);
}

writeFileSync(destino, linhas.length > 0 ? `${linhas.join("\n")}\n` : "", { mode: 0o600 });
console.log(`[vinkulo] ${destino}: ${linhas.length} variável(is) de ambiente`);
