#!/usr/bin/env bash
# Publica o Vínkulo no VPS. Executado pelo GitHub Actions via `ssh ... bash -s`,
# então não depende de nada já existir no servidor além do Docker e do git.
#
# O estado de produção (banco D1 e objetos R2) vive num diretório do host,
# montado no container. Este script nunca apaga esse diretório e faz uma cópia
# dele antes de trocar a imagem.
set -euo pipefail

VINKULO_DIR="${VINKULO_DIR:?defina VINKULO_DIR}"
VINKULO_REF="${VINKULO_REF:?defina VINKULO_REF}"
VINKULO_REPO_URL="${VINKULO_REPO_URL:?defina VINKULO_REPO_URL}"
VINKULO_PORT="${VINKULO_PORT:-4175}"
VINKULO_HEALTH_TRIES="${VINKULO_HEALTH_TRIES:-40}"
VINKULO_HEALTH_DELAY="${VINKULO_HEALTH_DELAY:-5}"
VINKULO_BACKUPS_KEEP="${VINKULO_BACKUPS_KEEP:-5}"

log() { printf '[deploy] %s\n' "$*"; }
erro() { printf '[deploy] ERRO: %s\n' "$*" >&2; }

command -v docker >/dev/null || { erro "docker não encontrado no servidor"; exit 69; }
command -v git >/dev/null || { erro "git não encontrado no servidor"; exit 69; }
docker compose version >/dev/null 2>&1 || { erro "docker compose v2 não disponível"; exit 69; }

# ------------------------------------------------------------ 1. fonte ----
if [ ! -d "${VINKULO_DIR}/.git" ]; then
  log "clonando o repositório em ${VINKULO_DIR}"
  mkdir -p "${VINKULO_DIR}"
  git clone --no-checkout "${VINKULO_REPO_URL}" "${VINKULO_DIR}"
fi

cd "${VINKULO_DIR}"

# .env traz VINKULO_STATE_VOLUME; .env.producao traz os segredos do worker.
# Nenhum dos dois é versionado: precisam existir no servidor antes do primeiro
# deploy, senão o compose subiria com um banco vazio.
if [ ! -f .env ]; then
  erro "falta ${VINKULO_DIR}/.env com VINKULO_STATE_VOLUME. Veja docs/guias/DEPLOY_GITHUB_ACTIONS.md"
  exit 78
fi

log "atualizando a fonte para ${VINKULO_REF}"
git fetch --depth 1 origin "${VINKULO_REF}"
git checkout -f --detach FETCH_HEAD
git clean -fdx -e /.env -e /.env.producao -e /backups
log "fonte em $(git rev-parse --short HEAD)"

ESTADO="$(grep -E '^VINKULO_STATE_PATH=' .env | tail -1 | cut -d= -f2- | tr -d '"'"'"'')"
[ -n "${ESTADO}" ] || { erro "VINKULO_STATE_PATH vazio em ${VINKULO_DIR}/.env"; exit 78; }

if [ ! -d "${ESTADO}" ]; then
  erro "o diretório de estado '${ESTADO}' não existe. Confirme o caminho antes de publicar: um diretório novo significa banco vazio."
  exit 78
fi

# O wrangler guarda tudo sob v3/. A ausência dessa pasta indica caminho errado.
if [ ! -d "${ESTADO}/v3" ]; then
  erro "'${ESTADO}' não contém v3/. Esse não parece ser o diretório de persistência do wrangler."
  exit 78
fi

# Nome da tag que o compose usa, para poder reapontá-la no rollback.
IMAGEM="$(grep -E '^VINKULO_IMAGE=' .env | tail -1 | cut -d= -f2- | tr -d '"'"'"'')"
IMAGEM="${IMAGEM:-vinkulo:hostinger-producao}"

# Imagem em uso agora, para voltar atrás se o deploy falhar.
ANTERIOR="$(docker compose images -q app 2>/dev/null | head -1 || true)"
log "imagem atual: ${ANTERIOR:-nenhuma} (tag ${IMAGEM})"

# -------------------------------------------------------- 2. backup -------
mkdir -p backups
CARIMBO="$(date +%Y%m%d-%H%M%S)"
if [ -n "${ANTERIOR}" ]; then
  log "copiando o estado para backups/estado-${CARIMBO}.tar.gz"
  docker run --rm \
    -v "${ESTADO}":/estado:ro \
    -v "${VINKULO_DIR}/backups":/backup \
    "${ANTERIOR}" \
    tar czf "/backup/estado-${CARIMBO}.tar.gz" -C /estado . \
    || erro "não foi possível copiar o estado; seguindo sem backup novo"
  # Mantém apenas as cópias mais recentes.
  ls -1t backups/estado-*.tar.gz 2>/dev/null \
    | tail -n +$((VINKULO_BACKUPS_KEEP + 1)) \
    | xargs -r rm -f
fi

# --------------------------------------------------------- 3. build ------
log "construindo a imagem"
docker compose build

log "subindo o serviço"
docker compose up -d --remove-orphans

# ---------------------------------------------------- 4. health check ----
log "aguardando a aplicação responder em 127.0.0.1:${VINKULO_PORT}"
saudavel=0
for _ in $(seq 1 "${VINKULO_HEALTH_TRIES}"); do
  if curl -fsS -o /dev/null --max-time 10 "http://127.0.0.1:${VINKULO_PORT}/"; then
    saudavel=1
    break
  fi
  sleep "${VINKULO_HEALTH_DELAY}"
done

if [ "${saudavel}" -ne 1 ]; then
  erro "a aplicação não respondeu depois do deploy"
  docker compose logs --tail 80 app || true
  if [ -n "${ANTERIOR}" ] && [ "${ANTERIOR}" != "$(docker compose images -q app 2>/dev/null | head -1)" ]; then
    erro "voltando para a imagem anterior"
    docker image tag "${ANTERIOR}" "${IMAGEM}"
    docker compose up -d --remove-orphans || true
  fi
  exit 1
fi

log "aplicação saudável em $(git rev-parse --short HEAD)"
docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true
log "concluído"
