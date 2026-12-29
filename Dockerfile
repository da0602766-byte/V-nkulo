# syntax=docker/dockerfile:1

# Imagem de produção do Vínkulo.
#
# O artefato de build (dist/server/index.js) é um Worker ESM que espera os
# bindings da Cloudflare (DB/D1, BUCKET/R2, ASSETS). O servidor Node puro do
# vinext (`vinext start`) entrega `env` indefinido e responde 500, por isso o
# runtime aqui é o wrangler em modo local, que materializa esses bindings e
# persiste o estado em disco.

# ---------------------------------------------------------------- build ----
FROM node:22-bookworm-slim AS build

WORKDIR /app

# O build e o install do projeto exigem flock, timeout, curl e sha256sum.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl util-linux \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

COPY . .

# scripts/build-verified.sh limita o build e valida o artefato ESM.
ENV SITES_BUILD_TIMEOUT=15m
RUN npm run build

# -------------------------------------------------------------- runtime ----
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    CI=1 \
    WRANGLER_SEND_METRICS=false \
    WRANGLER_WRITE_LOGS=false

# O workerd aborta com "No CA certificates were loaded from the system" quando a
# imagem não traz a árvore de certificados: ele a exige mesmo em modo local.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# O wrangler é devDependency, mas é o runtime desta aplicação: as dependências
# completas precisam existir na imagem final.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/docker ./docker

# Diretório do estado persistente: banco D1 (SQLite) e objetos R2.
# Precisa ser um volume, caso contrário cada deploy descarta os dados.
RUN mkdir -p /data/wrangler-state

EXPOSE 4175

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4175/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# O entrypoint grava dist/server/.dev.vars a partir do ambiente antes de subir.
ENTRYPOINT ["/app/docker/entrypoint.sh"]

CMD ["node", "node_modules/wrangler/bin/wrangler.js", "dev", \
     "--config", "dist/server/wrangler.json", \
     "--ip", "0.0.0.0", \
     "--port", "4175", \
     "--persist-to", "/data/wrangler-state"]
