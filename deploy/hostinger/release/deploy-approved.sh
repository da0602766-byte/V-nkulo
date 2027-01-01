#!/usr/bin/env bash
# Local VPS controller. Install a reviewed copy; never run a script downloaded at each tick.
set -Eeuo pipefail
umask 077
BASE=/srv/vinkulo-migracao
STATE="$BASE/deploy-state"
DATA="$BASE/persistencia/producao"
ENV="$BASE/persistencia/producao.env"
BACKUPS="$BASE/backups/releases"
REPO=https://github.com/da0602766-byte/V-nkulo.git
BRANCH=hostinger-producao
PROJECT=vinkulo-producao
IMAGE=vinkulo:hostinger-producao
# Versions kept besides the running one, so a manual rollback is always possible.
KEEP_PREVIOUS=2
MODE="${1:---check}"
[[ $EUID == 0 ]] || { echo 'Execute pelo administrador da VPS.'; exit 1; }
[[ "$MODE" == --check || "$MODE" == --initialize || "$MODE" == --run || "$MODE" == --clean ]] || exit 2
for cmd in docker git flock tar sha256sum curl install mktemp; do command -v "$cmd" >/dev/null; done
[[ -f "$ENV" && -f "$DATA/db.sqlite" && -f "$DATA/r2.sqlite" && -d "$DATA/objects" && -f "$DATA/production-approved.json" ]]
mapfile -t containers < <(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter 'label=com.docker.compose.service=app')
[[ ${#containers[@]} -eq 1 ]] || { echo 'Contêiner de produção não está em execução ou alvo ambíguo.'; exit 1; }
CID="${containers[0]}"
workdir=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$CID")
composefile=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}' "$CID")
[[ "$workdir" = /* && -d "$workdir" && "$composefile" = /* && "$composefile" != *,* && -f "$composefile" ]]
[[ "$(docker inspect --format '{{.Config.Image}}' "$CID")" == "$IMAGE" ]]
[[ "$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' "$CID")" == "$DATA" ]]
compose=(docker compose --project-directory "$workdir" -p "$PROJECT" -f "$composefile")
"${compose[@]}" config --quiet
[[ "$(docker inspect --format '{{.State.Health.Status}}' "$CID")" == healthy ]]
[[ "$(curl -fsS --max-time 10 http://127.0.0.1:4175/__health)" == ok ]]
if [[ "$MODE" == --check ]]; then
  echo 'CHECK_OK: projeto, compose, dados persistentes e saúde de produção conferidos.'
  exit 0
fi
install -d -m 700 "$STATE" "$BACKUPS"
exec 9>"$STATE/lock"
flock -n 9 || exit 0
# Removes only old vinkulo:release-*/rollback-* images and unused build cache. Never touches data,
# backups, other images or containers, and never forces: Docker refuses images still in use.
clean_old(){
  local current="$1" previous="${2:-}" ref info id keep kept=0 removed=0
  local -a found=()
  [[ "$current" == sha256:* ]] || return 1
  while IFS= read -r ref; do
    [[ "$ref" =~ ^vinkulo:(release|rollback)-[a-f0-9]{16}$ ]] || continue
    info=$(docker image inspect --format '{{.Created}} {{.Id}}' "$ref") || continue
    found+=("$info $ref")
  done < <(docker image ls --format '{{.Repository}}:{{.Tag}}' vinkulo)
  keep=" $current "
  if [[ -n "$previous" && "$previous" != "$current" ]]; then keep+="$previous "; kept=1; fi
  # A rollback-* tag proves the image really ran in production; a failed candidate never gets one.
  while read -r _ id ref; do
    [[ "$ref" == vinkulo:rollback-* && "$keep" != *" $id "* ]] || continue
    (( kept < KEEP_PREVIOUS )) || break
    keep+="$id "; kept=$((kept + 1))
  done < <(printf '%s\n' "${found[@]}" | sort -r)
  while read -r _ id ref; do
    [[ -n "$ref" && "$keep" != *" $id "* ]] || continue
    if docker image rm "$ref" >/dev/null; then removed=$((removed + 1)); else echo "Limpeza: $ref mantida."; fi
  done < <(printf '%s\n' "${found[@]}")
  docker builder prune -af >/dev/null || echo 'Limpeza: sobras de montagem mantidas.'
  echo "CLEAN_OK: $removed etiquetas antigas removidas; versão atual e $kept anteriores guardadas."
}
if [[ "$MODE" == --clean ]]; then
  clean_old "$(docker inspect --format '{{.Image}}' "$CID")"
  df -h "$BASE"
  exit 0
fi
# One explicitly published tag marks approval of one exact commit. No continuous main deployment.
latest_tag(){
  git ls-remote --tags --refs "$REPO" 'refs/tags/vinkulo-prod-*' |
    awk '{print $2}' | sed -nE 's@^refs/tags/(vinkulo-prod-[0-9]{8}-[0-9]{6})$@\1@p' | sort | tail -n1
}
tag=$(latest_tag)
if [[ "$MODE" == --initialize ]]; then
  [[ ! -e "$STATE/initialized" ]] || { echo 'Pipeline já inicializado.'; exit 1; }
  printf '%s\n' "$tag" > "$STATE/last-attempted"
  printf '%s\n' "$(date -u +%FT%TZ)" > "$STATE/initialized"
  echo 'INITIALIZED: versões anteriores não serão publicadas automaticamente.'
  exit 0
fi
[[ -f "$STATE/initialized" && -f "$STATE/last-attempted" ]]
last=$(cat "$STATE/last-attempted")
[[ -n "$tag" && "$tag" != "$last" && "$tag" > "$last" ]] || { echo 'Nenhuma nova versão aprovada.'; exit 0; }
# Mark attempt before deployment; a failed release must receive a new explicit tag.
printf '%s\n' "$tag" > "$STATE/last-attempted.tmp"
mv "$STATE/last-attempted.tmp" "$STATE/last-attempted"
printf '%s\n' "$tag PENDING" > "$STATE/status"
stage=''
stage_container=''
stopped=0
switched=0
old_id=$(docker inspect --format '{{.Image}}' "$CID")
trap 'finish "$?"' EXIT
finish(){
  local rc="$1"
  trap - EXIT
  set +e
  if [[ -n "$stage_container" ]]; then docker rm -f "$stage_container" >/dev/null 2>&1; fi
  if [[ -n "$stage" && "$stage" == "$STATE"/stage.* && -d "$stage" ]]; then rm -rf -- "$stage"; fi
  if (( rc != 0 )); then
    if (( switched )); then
      echo 'Falha no deploy: restaurando somente a imagem anterior, sem substituir o banco.'
      if docker tag "$old_id" "$IMAGE" && "${compose[@]}" up -d --no-build --pull never --force-recreate app && wait_health; then
        printf '%s\n' "$tag ROLLED_BACK" > "$STATE/status"
      else
        printf '%s\n' "$tag ROLLBACK_REQUIRES_OPERATOR" > "$STATE/status"
        echo 'Atenção: intervenção operacional necessária. Backup preservado.'
      fi
    elif (( stopped )); then
      if "${compose[@]}" start app && wait_health; then
        printf '%s\n' "$tag FAILED_ORIGINAL_RESTARTED" > "$STATE/status"
      else
        printf '%s\n' "$tag START_REQUIRES_OPERATOR" > "$STATE/status"
      fi
    else
      printf '%s\n' "$tag BLOCKED_OR_FAILED" > "$STATE/status"
    fi
  fi
  exit "$rc"
}
wait_health(){
  for _ in $(seq 1 60); do
    if [[ "$(curl -fsS --max-time 3 http://127.0.0.1:4175/__health 2>/dev/null || true)" == ok ]] &&
      [[ "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' https://vinkulo.tech/ 2>/dev/null || true)" == 200 ]]; then return 0; fi
    sleep 2
  done
  return 1
}
# A private bare repo tracks only the production branch and explicit release tag.
gitdir="$STATE/repo.git"
if [[ ! -d "$gitdir" ]]; then git init --bare -q "$gitdir"; fi
git --git-dir="$gitdir" fetch --no-tags "$REPO" "refs/heads/$BRANCH:refs/heads/production-source"
git --git-dir="$gitdir" fetch --no-tags "$REPO" "refs/tags/$tag:refs/tags/$tag"
sha=$(git --git-dir="$gitdir" rev-parse "$tag^{commit}")
[[ "$sha" =~ ^[a-f0-9]{40}$ ]]
git --git-dir="$gitdir" merge-base --is-ancestor "$sha" refs/heads/production-source
# Require the approved commit to equal current head. A stale approval never publishes newer unapproved code.
[[ "$sha" == "$(git --git-dir="$gitdir" rev-parse refs/heads/production-source)" ]]
candidate="vinkulo:release-${sha:0:16}"
docker build --pull -t "$candidate" "$REPO#$sha"
new_id=$(docker image inspect --format '{{.Id}}' "$candidate")
docker image inspect "$old_id" >/dev/null 2>&1 || { echo 'ROLLBACK_IMAGE_MISSING'; exit 26; }
migration_digest(){
  docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --entrypoint node "$1" -e '
    const fs=require("node:fs"),crypto=require("node:crypto"),path=require("node:path");
    const root="/app/drizzle",hash=crypto.createHash("sha256");
    function walk(dir){for(const n of fs.readdirSync(dir).sort()){const p=path.join(dir,n),s=fs.lstatSync(p);if(s.isDirectory())walk(p);else if(s.isFile()){hash.update(path.relative(root,p)+"\0");hash.update(fs.readFileSync(p));hash.update("\0");}else throw Error("Unsupported migration file");}}
    walk(root);console.log(hash.digest("hex"));'
}
if [[ "$(migration_digest "$old_id")" != "$(migration_digest "$new_id")" ]]; then
  echo 'MIGRATION_REVIEW_REQUIRED: alteração em migrations. Nenhuma mudança no banco ou produção.'
  exit 25
fi
# Offline consistent snapshot: only after successful build, stop the app briefly.
required_bytes=$(du -sb --exclude=backups "$DATA" | awk '{print $1}')
available_bytes=$(df -PB1 "$BACKUPS" | awk 'NR==2{print $4}')
[[ "$required_bytes" =~ ^[0-9]+$ && "$available_bytes" =~ ^[0-9]+$ ]]
(( available_bytes > required_bytes * 2 + 1073741824 )) || { echo 'Espaço insuficiente para backup e validação. Produção não alterada.'; exit 1; }
backup=$(mktemp -d "$BACKUPS/$tag.XXXXXX")
docker tag "$old_id" "vinkulo:rollback-${sha:0:16}"
echo 'Criando snapshot completo e consistente dos dados persistentes.'
stopped=1
"${compose[@]}" stop -t 40 app
tar -C "$DATA" --exclude='./backups' -cpf "$backup/data.tar" .
install -m 600 "$ENV" "$backup/producao.env"
(cd "$backup" && sha256sum data.tar producao.env > SHA256SUMS && sha256sum -c SHA256SUMS)
"${compose[@]}" start app
wait_health
stopped=0
# Stage a copy, never mount the live database to a candidate before cutover.
stage=$(mktemp -d "$STATE/stage.XXXXXX")
tar -xpf "$backup/data.tar" -C "$stage"
# SQLite can create WAL/SHM files in this disposable copy when opening read-only.
docker run --rm --network none --read-only --user 1000:1000 --cap-drop ALL --security-opt no-new-privileges -v "$stage:/data" --entrypoint node "$old_id" -e '
  const {DatabaseSync}=require("node:sqlite");
  for(const path of ["/data/db.sqlite","/data/r2.sqlite"]){const d=new DatabaseSync(path,{readOnly:true});try{if(d.prepare("PRAGMA quick_check").get().quick_check!=="ok"||d.prepare("PRAGMA foreign_key_check").all().length)process.exit(1);}finally{d.close();}}
  console.log("SNAPSHOT_INTEGRITY_OK");'
stage_container=$(docker run -d --network none --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --user 1000:1000 --env-file "$ENV" -e VINKULO_DATA_DIR=/data -e NODE_ENV=production -v "$stage:/data" "$new_id")
stage_ready=0
for _ in $(seq 1 60); do
  if docker exec "$stage_container" node deploy/hostinger/drive-health.mjs >/dev/null 2>&1; then stage_ready=1;break; fi
  sleep 2
done
[[ "$stage_ready" == 1 ]] || { echo 'STAGE_FAILED: candidato não passou no teste com cópia dos dados.'; exit 1; }
docker rm -f "$stage_container" >/dev/null
stage_container=''
# Existing Hostinger compose remains authoritative; never write/replace it.
switched=1
docker tag "$new_id" "$IMAGE"
"${compose[@]}" up -d --no-build --pull never --force-recreate app
wait_health
newcid=$("${compose[@]}" ps -q app)
[[ "$(docker inspect --format '{{.Image}}' "$newcid")" == "$new_id" ]]
docker exec "$newcid" node deploy/hostinger/drive-health.mjs
printf '%s\n' "$tag SUCCESS $sha" > "$STATE/status"
printf '%s\n' "$sha" > "$STATE/deployed-commit"
switched=0
echo 'DEPLOY_OK: backup verificado, candidato testado, produção saudável.'
# The release is already live and recorded: a cleanup problem must never fail or roll it back.
clean_old "$new_id" "$old_id" || echo 'Limpeza não concluída; a publicação continua válida.'
