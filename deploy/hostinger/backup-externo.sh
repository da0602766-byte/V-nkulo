#!/usr/bin/env bash
# Cópia diária consistente, cifrada e verificada dos dados de produção.
#
# Resolve o P0-1 da auditoria: hoje não existe nenhuma cópia fora do servidor.
#
# Não para a aplicação e não escreve na origem: usa VACUUM INTO a partir de uma
# conexão somente leitura, que o SQLite garante não modificar o banco de origem,
# capturando um instante consistente mesmo com WAL ativo.
#
# O pacote inclui o arquivo de ambiente, e por isso a cifragem é obrigatória:
# sem AUTH_SECRET a restauração é inútil, porque é ele que chaveia o hash de CPF
# usado no login. Um backup sem ele restaura dados que ninguém consegue acessar.
#
#   ./backup-externo.sh            # executa
#   ./backup-externo.sh --ensaio   # mostra o que faria, sem escrever nada
#
# Antes do primeiro uso, crie a chave de cifragem UMA vez e guarde-a fora do
# servidor (gerenciador de senhas). Sem ela o backup não pode ser aberto:
#   umask 077 && openssl rand -base64 48 > /srv/vinkulo-migracao/backups/.chave-backup

set -euo pipefail

DATA="${VINKULO_DATA:-/srv/vinkulo-migracao/persistencia/producao}"
DEST="${VINKULO_BACKUP_DEST:-/srv/vinkulo-migracao/backups/diario}"
KEYFILE="${VINKULO_BACKUP_KEY:-/srv/vinkulo-migracao/backups/.chave-backup}"
ENVFILE="${VINKULO_ENV_FILE:-/srv/vinkulo-migracao/persistencia/producao.env}"
CONTAINER="${VINKULO_CONTAINER:-vinkulo-producao-app-1}"
REMOTE="${VINKULO_BACKUP_REMOTE:-}"     # ex.: b2:vinkulo-backups  (rclone)
KEEP="${VINKULO_BACKUP_KEEP:-14}"
ENSAIO=0
[ "${1:-}" = "--ensaio" ] && ENSAIO=1

stamp=$(date -u +%Y%m%dT%H%M%SZ)
log() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }
fatal() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- verificações
[ -d "$DATA" ] || fatal "diretório de dados não encontrado: $DATA"
[ -f "$DATA/db.sqlite" ] || fatal "db.sqlite não encontrado em $DATA"
command -v openssl >/dev/null || fatal "openssl não encontrado"
docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true \
  || fatal "contêiner $CONTAINER não está em execução; o VACUUM depende dele"

if [ ! -f "$KEYFILE" ]; then
  fatal "chave de cifragem ausente: $KEYFILE
       crie-a uma vez e guarde uma cópia FORA do servidor:
         umask 077 && openssl rand -base64 48 > $KEYFILE"
fi
perm=$(stat -c '%a' "$KEYFILE")
[ "$perm" = "600" ] || fatal "a chave $KEYFILE está com permissão $perm; ajuste para 600"

if [ ! -f "$ENVFILE" ]; then
  log "AVISO: $ENVFILE não encontrado."
  log "AVISO: sem ele a restauração NÃO recupera o acesso dos usuários (AUTH_SECRET"
  log "AVISO: chaveia o hash de CPF). Ajuste VINKULO_ENV_FILE antes de confiar neste backup."
fi

if [ "$ENSAIO" = 1 ]; then
  log "ENSAIO — nada será escrito."
  log "origem ....... $DATA"
  log "destino ...... $DEST/vinkulo-$stamp.tar.gz.enc"
  log "ambiente ..... $([ -f "$ENVFILE" ] && echo "$ENVFILE" || echo 'AUSENTE')"
  log "remoto ....... $([ -n "$REMOTE" ] && echo "$REMOTE" || echo 'nenhum — a cópia NÃO sai do servidor')"
  log "retenção ..... $KEEP pacotes"
  exit 0
fi

mkdir -p "$DEST"
work=$(mktemp -d)
tmp_in_data="$DATA/.backup-tmp"
cleanup() { rm -rf "$work" "$tmp_in_data"; }
trap cleanup EXIT

# -------------------------------------------- cópia consistente sem parar nada
rm -rf "$tmp_in_data"; mkdir -p "$tmp_in_data"
log "copiando bancos com VACUUM INTO (origem somente leitura)"
docker exec "$CONTAINER" node -e '
const { DatabaseSync } = require("node:sqlite");
for (const nome of ["db", "r2"]) {
  const origem = `/data/${nome}.sqlite`;
  try {
    const d = new DatabaseSync(origem, { readOnly: true });
    d.exec(`VACUUM INTO ${JSON.stringify(`/data/.backup-tmp/${nome}.sqlite`)}`);
    d.close();
    console.log(`  ${nome}.sqlite copiado`);
  } catch (e) {
    if (nome === "db") { console.error(`FALHA em ${nome}: ${e.message}`); process.exit(1); }
    console.log(`  ${nome}.sqlite ausente, ignorado`);
  }
}' || fatal "VACUUM INTO falhou; nada foi gravado"

# --------------------------------------------------- verificação DA CÓPIA
log "verificando a cópia antes de empacotar"
docker exec "$CONTAINER" node -e '
const { DatabaseSync } = require("node:sqlite");
const d = new DatabaseSync("/data/.backup-tmp/db.sqlite", { readOnly: true });
const ok = d.prepare("PRAGMA integrity_check").get().integrity_check;
if (ok !== "ok") { console.error(`integrity_check: ${ok}`); process.exit(1); }
if (d.prepare("PRAGMA foreign_key_check").all().length) { console.error("foreign_key_check falhou"); process.exit(1); }
const n = (t) => { try { return d.prepare(`SELECT count(*) c FROM ${t}`).get().c; } catch { return "-"; } };
console.log(`  integridade ok | usuarios=${n("usuarios")} comunidades=${n("comunidades")} vinculos=${n("usuario_comunidades")}`);
d.close();' || fatal "a cópia não passou na verificação; nada foi publicado"

# ------------------------------------------------------------- empacotamento
cp -a "$tmp_in_data/." "$work/"
[ -d "$DATA/objects" ] && cp -a "$DATA/objects" "$work/objects"
[ -f "$DATA/production-approved.json" ] && cp -a "$DATA/production-approved.json" "$work/"
[ -f "$ENVFILE" ] && cp -a "$ENVFILE" "$work/producao.env"

pacote="$DEST/vinkulo-$stamp.tar.gz.enc"
log "empacotando e cifrando"
tar -C "$work" -czf - . \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$KEYFILE" -out "$pacote"
chmod 600 "$pacote"
sha256sum "$pacote" | awk '{print $1}' > "$pacote.sha256"

# ------------------------------------- prova de que o pacote abre e confere
log "conferindo o pacote cifrado"
sha256sum -c --status <(printf '%s  %s\n' "$(cat "$pacote.sha256")" "$pacote") \
  || fatal "o hash do pacote não confere"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$KEYFILE" -in "$pacote" \
  | tar -tzf - > /dev/null || fatal "o pacote cifrado não abre; NÃO confie neste backup"
log "pacote válido: $(du -h "$pacote" | cut -f1)"

# ------------------------------------------------------------------- remoto
if [ -n "$REMOTE" ]; then
  command -v rclone >/dev/null || fatal "VINKULO_BACKUP_REMOTE definido mas rclone não está instalado"
  log "enviando para $REMOTE"
  rclone copy "$pacote" "$REMOTE/" && rclone copy "$pacote.sha256" "$REMOTE/"
  log "ENVIADO — existe cópia fora do servidor"
else
  log "ATENÇÃO: sem destino remoto configurado."
  log "ATENÇÃO: o pacote está NO MESMO DISCO da aplicação e NÃO protege contra"
  log "ATENÇÃO: falha de disco, exclusão acidental ou perda da VPS. O P0-1"
  log "ATENÇÃO: continua aberto até VINKULO_BACKUP_REMOTE ser definido."
fi

# ---------------------------------------------------------------- retenção
cd "$DEST"
ls -1t vinkulo-*.tar.gz.enc 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r velho; do
  log "removendo antigo: $velho"
  rm -f "$velho" "$velho.sha256"
done

log "concluído: $pacote"
