#!/bin/sh
set -eu

# Gera os segredos que o wrangler injeta como bindings do Worker.
node /app/docker/write-dev-vars.mjs /app/dist/server/.dev.vars

exec "$@"
