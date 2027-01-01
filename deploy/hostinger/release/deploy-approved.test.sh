#!/usr/bin/env bash
set -euo pipefail
source_script="${1:-$(dirname "$0")/deploy-approved.sh}"
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
export MOCK="$root/mock"
mkdir -p "$MOCK/bin" "$root/base/persistencia/producao/objects" "$root/base/backups" "$root/compose"
touch "$root/base/persistencia/producao/"{db.sqlite,r2.sqlite,production-approved.json} "$root/base/persistencia/producao.env" "$root/compose/docker-compose.yml"
echo sha256:old > "$MOCK/current"
# Existing images: "tag id created". The unrelated ones must survive every cleanup.
seed(){ cat > "$MOCK/images" <<'LIST'
vinkulo:hostinger-producao sha256:old 2026-12-20T00:00:00Z
vinkulo:homologacao sha256:homolog 2026-12-01T00:00:00Z
vinkulo:minha-copia sha256:copia 2026-12-01T00:00:00Z
vinkulo:release-00000000000000a1 sha256:v1 2026-12-11T00:00:00Z
vinkulo:rollback-00000000000000a2 sha256:v1 2026-12-11T00:00:00Z
vinkulo:release-00000000000000a2 sha256:v2 2026-12-12T00:00:00Z
vinkulo:rollback-00000000000000a3 sha256:v2 2026-12-12T00:00:00Z
vinkulo:release-00000000000000a3 sha256:v3 2026-12-13T00:00:00Z
vinkulo:rollback-00000000000000a4 sha256:v3 2026-12-13T00:00:00Z
vinkulo:release-00000000000000a4 sha256:old 2026-12-20T00:00:00Z
vinkulo:release-00000000000000ff sha256:falhou 2026-12-25T00:00:00Z
LIST
}
# "! grep" alone does not stop a script under set -e.
never(){ if grep -qE -- "$1" "$MOCK/calls"; then echo "FAIL: chamada inesperada: $1"; exit 1; fi; }
has(){ grep -q "^$1 " "$MOCK/images"; }
seed
export MOCK_WORK="$root/compose"
export MOCK_DATA="$root/base/persistencia/producao"
sed -e "s@^BASE=.*@BASE=$root/base@" -e '/^\[\[ \$EUID == 0 \]\]/c\:' "$source_script" > "$root/test.sh"
cat > "$MOCK/bin/docker" <<'SH'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$MOCK/calls"
case "$1" in
ps) echo mock-container ;;
inspect)
 case "$3" in
 *working_dir*) echo "$MOCK_WORK" ;;
 *config_files*) echo "$MOCK_WORK/docker-compose.yml" ;;
 *Config.Image*) echo vinkulo:hostinger-producao ;;
 *Mounts*) echo "$MOCK_DATA" ;;
 *State.Health.Status*) echo healthy ;;
 *Image*) cat "$MOCK/current" ;;
 esac ;;
image)
 case "$2" in
 ls) cut -d' ' -f1 "$MOCK/images" ;;
 rm)
  [[ "$#" == 3 ]] || exit 97
  if [[ "${FAIL_RM:-0}" == 1 ]]; then exit 1; fi
  grep -v "^$3 " "$MOCK/images" > "$MOCK/images.tmp"; mv "$MOCK/images.tmp" "$MOCK/images" ;;
 inspect)
  ref="${@: -1}"
  if [[ "$ref" == sha256:* ]]; then grep -q " $ref " "$MOCK/images"; exit; fi
  line=$(grep "^$ref " "$MOCK/images"); read -r _ id made <<< "$line"
  if [[ "$4" == *Created* ]]; then echo "$made $id"; else echo "$id"; fi ;;
 *) exit 99 ;;
 esac ;;
builder) [[ "$*" == "builder prune -af" ]] || exit 96; if [[ "${FAIL_RM:-0}" == 1 ]]; then exit 1; fi ;;
build) bash "$MOCK/bin/docker" tag sha256:new "$4" ;;
compose)
 if [[ " $* " == *" ps -q app "* ]]; then echo mock-container; fi
 if [[ " $* " == *" up -d "* && "${FAIL_UP:-0}" == 1 && "$(cat "$MOCK/current")" == sha256:new ]]; then exit 1; fi ;;
run)
 if [[ " $* " == *" -d "* ]]; then echo stage-container;
 elif [[ "$*" == *SNAPSHOT_INTEGRITY_OK* ]]; then
  [[ " $* " == *" -v ${MOCK_DATA%/persistencia/producao}/deploy-state/stage."*":/data "* && "$*" == *'readOnly:true'* ]] || exit 98
  echo SNAPSHOT_INTEGRITY_OK;
 elif [[ " $* " == *"sha256:new"* && "${MIGRATION_DIFF:-0}" == 1 ]]; then echo different;
 else echo identical; fi ;;
tag)
 made=$(awk -v id="$2" '$2==id{print $3;exit}' "$MOCK/images")
 { grep -v "^$3 " "$MOCK/images"; echo "$3 $2 ${made:-2026-12-27T00:00:00Z}"; } > "$MOCK/images.tmp"; mv "$MOCK/images.tmp" "$MOCK/images"
 if [[ "$3" == vinkulo:hostinger-producao ]]; then echo "$2" > "$MOCK/current"; fi ;;
exec)
 if [[ "$*" == *drive-health.mjs* && "${FAIL_DRIVE:-0}" == 1 && "$2" == mock-container ]]; then exit 1; fi ;;
rm) : ;;
*) exit 99 ;;
esac
SH
cat > "$MOCK/bin/git" <<'SH'
#!/usr/bin/env bash
set -eu
if [[ "$1" == ls-remote ]]; then
 if [[ -n "${TAG:-}" ]]; then printf '0000000000000000000000000000000000000000\trefs/tags/%s\n' "$TAG"; fi
elif [[ "$1" == init ]]; then mkdir -p "${@: -1}";
elif [[ "$1" == --git-dir=* ]]; then
 case "$2" in
 fetch|merge-base) : ;;
 rev-parse) printf '%040d\n' 1 ;;
 *) exit 99 ;;
 esac
else exit 99; fi
SH
cat > "$MOCK/bin/curl" <<'SH'
#!/usr/bin/env bash
if [[ " $* " == *"vinkulo.tech"* ]]; then printf '200'; else printf 'ok'; fi
SH
chmod +x "$MOCK/bin/"*
export PATH="$MOCK/bin:$PATH"
bash "$root/test.sh" --check
TAG='' bash "$root/test.sh" --initialize
TAG='' bash "$root/test.sh" --run
never '^build '
set +e
TAG=vinkulo-prod-20261227-010000 MIGRATION_DIFF=1 bash "$root/test.sh" --run
rc=$?
set -e
[[ "$rc" == 25 ]]
never ' stop -t '
never '^image rm '
TAG=vinkulo-prod-20261227-010001 bash "$root/test.sh" --run
grep -q 'SUCCESS' "$root/base/deploy-state/status"
# Kept: running version, the one just replaced (old) and the newest before it (v3). Gone: v1, v2 and the failed candidate.
for ref in hostinger-producao homologacao minha-copia release-0000000000000000 rollback-0000000000000000 release-00000000000000a3 rollback-00000000000000a4 release-00000000000000a4; do has "vinkulo:$ref"; done
for ref in release-00000000000000a1 rollback-00000000000000a2 release-00000000000000a2 rollback-00000000000000a3 release-00000000000000ff; do ! has "vinkulo:$ref" || exit 1; done
[[ "$(ls "$root/base/backups/releases" | wc -l)" == 1 ]]
cp "$MOCK/images" "$MOCK/before"
bash "$root/test.sh" --clean
cmp "$MOCK/before" "$MOCK/images"
# A cleanup failure keeps the release live and recorded.
seed; echo sha256:old > "$MOCK/current"
TAG=vinkulo-prod-20261227-010002 FAIL_RM=1 bash "$root/test.sh" --run
grep -q 'vinkulo-prod-20261227-010002 SUCCESS' "$root/base/deploy-state/status"
[[ "$(cat "$MOCK/current")" == sha256:new ]]
has vinkulo:release-00000000000000a1
# Failed releases never clean anything.
seed; : > "$MOCK/calls"
echo sha256:old > "$MOCK/current"
set +e
TAG=vinkulo-prod-20261227-010003 FAIL_UP=1 bash "$root/test.sh" --run
rc=$?
set -e
[[ "$rc" != 0 ]]
grep -q ROLLED_BACK "$root/base/deploy-state/status"
[[ "$(cat "$MOCK/current")" == sha256:old ]]
set +e
TAG=vinkulo-prod-20261227-010004 FAIL_DRIVE=1 bash "$root/test.sh" --run
rc=$?
set -e
[[ "$rc" != 0 ]]
grep -q ROLLED_BACK "$root/base/deploy-state/status"
[[ "$(cat "$MOCK/current")" == sha256:old ]]
never '^(image rm|builder) '
echo 'PASS: approval gate, migration block, backup/staging, success, rollback and image cleanup (mocked Docker/Git).'
