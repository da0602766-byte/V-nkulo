#!/bin/sh
set -eu

# Caminho do estado persistente dentro do container (banco D1 e objetos R2).
# Precisa coincidir com o destino do mount declarado no compose.
ESTADO="${VINKULO_STATE_DIR:-/data}"
PORTA="${VINKULO_INTERNAL_PORT:-4175}"

mkdir -p "${ESTADO}"

# Gera os segredos que o wrangler injeta como bindings do Worker.
node /app/docker/write-dev-vars.mjs /app/dist/server/.dev.vars

exec node node_modules/wrangler/bin/wrangler.js dev \
  --config dist/server/wrangler.json \
  --ip 0.0.0.0 \
  --port "${PORTA}" \
  --persist-to "${ESTADO}"
