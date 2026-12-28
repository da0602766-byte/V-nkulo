#!/usr/bin/env bash
set -euo pipefail
source_script="${1:-$(dirname "$0")/deploy-approved.sh}"
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
export MOCK="$root/mock"
mkdir -p "$MOCK/bin" "$root/base/persistencia/producao/objects" "$root/base/backups" "$root/compose"
touch "$root/base/persistencia/producao/"{db.sqlite,r2.sqlite,production-approved.json} "$root/base/persistencia/producao.env" "$root/compose/docker-compose.yml"
echo sha256:old > "$MOCK/current"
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
image) echo sha256:new ;;
build) : ;;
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
! grep -q '^build ' "$MOCK/calls"
set +e
TAG=vinkulo-prod-20261227-010000 MIGRATION_DIFF=1 bash "$root/test.sh" --run
rc=$?
set -e
[[ "$rc" == 25 ]]
! grep -q ' stop -t ' "$MOCK/calls"
TAG=vinkulo-prod-20261227-010001 bash "$root/test.sh" --run
grep -q 'SUCCESS' "$root/base/deploy-state/status"
echo sha256:old > "$MOCK/current"
set +e
TAG=vinkulo-prod-20261227-010002 FAIL_UP=1 bash "$root/test.sh" --run
rc=$?
set -e
[[ "$rc" != 0 ]]
grep -q ROLLED_BACK "$root/base/deploy-state/status"
[[ "$(cat "$MOCK/current")" == sha256:old ]]
set +e
TAG=vinkulo-prod-20261227-010003 FAIL_DRIVE=1 bash "$root/test.sh" --run
rc=$?
set -e
[[ "$rc" != 0 ]]
grep -q ROLLED_BACK "$root/base/deploy-state/status"
[[ "$(cat "$MOCK/current")" == sha256:old ]]
echo 'PASS: approval gate, migration block, backup/staging, success and rollback (mocked Docker/Git).'
