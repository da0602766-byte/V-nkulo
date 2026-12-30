# Deploy automático pelo GitHub Actions

Publica o Vínkulo no VPS da Hostinger a cada push em `main`, depois que a
verificação passa.

## Como a produção funciona

O build gera `dist/server/index.js`, um Worker ESM que espera os bindings da
Cloudflare (`DB`/D1, `BUCKET`/R2, `ASSETS`). O servidor Node do vinext
(`vinext start`) entrega `env` indefinido e responde **HTTP 500**, por isso o
runtime é o **wrangler em modo local**, que materializa esses bindings e
persiste o estado em disco.

| Item | Valor |
| --- | --- |
| Servidor | VPS KVM 2, Ubuntu 26.04 |
| Container | `vinkulo-producao-app-1` |
| Porta | `127.0.0.1:4175`, atrás do nginx do host |
| Estado | bind mount do host em `/data` (`v3/d1`, `v3/r2`) |
| Segredos | `dist/server/.dev.vars`, gerado no boot a partir do ambiente |

> **O diretório de persistência é o banco de dados.** Um deploy que aponte para
> um diretório novo sobe a aplicação com dados vazios. Por isso o compose falha
> de propósito quando `VINKULO_STATE_PATH` não está definido, e o script de
> deploy recusa um caminho que não contenha `v3/`.

## 1. Confirmar o diretório de persistência

No VPS, antes de qualquer coisa:

```bash
docker inspect vinkulo-producao-app-1 \
  --format '{{range .Mounts}}{{.Type}} {{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'
```

Na produção atual a resposta é:

```
bind /srv/vinkulo-migracao/persistencia/producao -> /data
```

Confirme que esse caminho contém a árvore do wrangler:

```bash
ls /srv/vinkulo-migracao/persistencia/producao/v3
```

## 2. Preparar o servidor

```bash
mkdir -p /srv/vinkulo && cd /srv/vinkulo
cp /caminho/do/repo/docker/env.exemplo .env
cp /caminho/do/repo/docker/env.producao.exemplo .env.producao
```

Preencha:

- `.env` → `VINKULO_STATE_PATH` com o caminho do passo 1.
- `.env.producao` → os segredos. `AUTH_SECRET` é obrigatório; os valores atuais
  estão no `.dev.vars` ou no `env_file` do compose antigo em
  `/docker/vinkulo-producao/`.

Os dois arquivos ficam fora do repositório e sobrevivem aos deploys: o script
preserva `.env`, `.env.producao` e `backups/` ao limpar a árvore.

## 3. Criar a chave de deploy

Na sua máquina, não no servidor:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/vinkulo-deploy -C "github-actions-deploy" -N ""
ssh-keyscan -t ed25519 <IP_DO_VPS>
```

Adicione a chave **pública** ao VPS (hPanel → VPS → Chaves SSH, ou
`~/.ssh/authorized_keys` do root).

## 4. Configurar o GitHub

**Settings → Secrets and variables → Actions → Secrets:**

| Secret | Conteúdo |
| --- | --- |
| `VPS_SSH_KEY` | a chave **privada** (`~/.ssh/vinkulo-deploy`), inteira |
| `VPS_KNOWN_HOSTS` | a saída do `ssh-keyscan` |
| `VPS_HOST` | o endereço do servidor |

**Variables** (todas opcionais, com os padrões abaixo):

| Variable | Padrão |
| --- | --- |
| `VPS_USER` | `root` |
| `VPS_SSH_PORT` | `22` |
| `VINKULO_DIR` | `/srv/vinkulo` |
| `VINKULO_PORT` | `4175` |
| `VINKULO_PUBLIC_URL` | `https://vinkulo.tech` |

## 5. Primeiro deploy

Rode **manualmente** da aba Actions → *Publicar em produção* → *Run workflow*,
para acompanhar. A partir daí todo push em `main` publica sozinho.

Para exigir aprovação antes de cada publicação: Settings → Environments →
`producao` → *Required reviewers*.

## O que o deploy faz

1. Roda typecheck, lint e a suíte de testes. Falhou, não publica.
2. Entra no servidor por SSH e atualiza o clone no commit exato.
3. Copia o estado para `backups/estado-<carimbo>.tar.gz` (mantém as 5 últimas).
4. Reconstrói a imagem e sobe o serviço, sem tocar no volume.
5. Espera a aplicação responder em `127.0.0.1:4175`.
6. Se não responder, mostra os logs e volta para a imagem anterior.
7. Confirma que o site público responde 200.

## Reverter à mão

```bash
cd /srv/vinkulo
git fetch --depth 1 origin <commit-bom>
git checkout -f --detach FETCH_HEAD
docker compose build && docker compose up -d
```

Para restaurar o estado de um backup, com o serviço parado:

```bash
cd /srv/vinkulo
docker compose stop app
ESTADO=/srv/vinkulo-migracao/persistencia/producao
docker run --rm -v "$ESTADO":/estado -v /srv/vinkulo/backups:/backup \
  vinkulo:hostinger-producao \
  sh -c 'rm -rf /estado/* && tar xzf /backup/estado-<carimbo>.tar.gz -C /estado'
docker compose up -d
```

## Pontos em aberto

- **O wrangler é um servidor de desenvolvimento.** Funciona e é o que está em
  produção hoje, mas não foi feito para isso: não tem reinício por worker,
  limites de memória ajustáveis nem o perfil de desempenho de um runtime de
  produção. Vale avaliar `workerd` direto ou mover para a Cloudflare.
- **Migrações do banco não são aplicadas pelo deploy.** O `wrangler.json`
  gerado aponta `migrations_dir` para `../../migrations`, que não existe no
  repositório (as migrações estão em `drizzle/`). Continuam sendo aplicadas à
  mão.
- **A renovação automática do VPS e do domínio está desligada.** O VPS expira em
  26/01/2027.
