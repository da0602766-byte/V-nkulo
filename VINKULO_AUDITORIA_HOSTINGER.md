# Auditoria técnica — Vínkulo na Hostinger

**Data:** 29/12/2026 (UTC)
**Escopo:** infraestrutura Hostinger, integridade da publicação, banco de dados, segurança, performance, auditoria funcional, mobile/PWA, recuperação e continuidade.
**Commit auditado:** `5f0f0cc62c206eded431c7097ae52e27ff9ebe57` (branch `hostinger-producao`, tag `vinkulo-prod-20261228-162612`).
**Natureza:** auditoria somente de leitura. Nenhum dado, conta, arquivo ou configuração de produção foi alterado, e nenhuma correção foi aplicada ou publicada. A única ação de escrita feita depois, já com autorização, está registrada na seção 18: a criação de um snapshot da VPS.

---

## 1. Resumo executivo

O Vínkulo está no ar em **https://vinkulo.tech**, servido por um **VPS KVM 2 da Hostinger** (Ubuntu 26.04 LTS, 2 vCPU, 8 GB RAM, 100 GiB de disco, IP `189.12.127.160`), através de um contêiner Docker `vinkulo-producao` atrás de Nginx. A aplicação responde corretamente, tem HTTPS válido, cabeçalhos de segurança aplicados, proteção de CSRF funcionando e isolamento entre comunidades verificado por trava automatizada. Na verificação local do commit publicado, **1.052 de 1.052 testes passaram**, o `tsc --noEmit` passou sem erros e o lint acusou 0 erros (1 aviso preexistente).

Esse é o lado bom. Há, porém, problemas sérios — e os três mais graves não são de código:

1. **Não existe nenhum backup fora do servidor.** A API da Hostinger reporta **0 backups** e **nenhum snapshot** para esta VPS. As cópias que o pipeline de release cria ficam **no mesmo disco da aplicação**. Hoje já há dados reais em produção (duas comunidades: *Jerusalém* e *Santa fé*). Uma falha de disco, um erro de operação ou uma corrupção do SQLite significa **perda definitiva**.
2. **A compressão está desligada para CSS e JavaScript.** Medido na produção: a folha de estilo principal tem **1.400.450 bytes servidos sem compressão**, e a primeira visita à página inicial transfere **~2,09 MB** (1.890 KB de CSS+JS crus + 181 KB de fontes), em **34 requisições sobre HTTP/1.1**. O HTML é comprimido; CSS, JS, JSON e o manifesto não são. É uma correção de uma linha no Nginx com ganho estimado de ~75–80% no peso da primeira visita.
3. **O proprietário não tem como recuperar a própria senha.** A recuperação de acesso não envia e-mail — não há nenhuma infraestrutura de e-mail no projeto. O link de redefinição é entregue como notificação interna a usuários com papel `PASTOR` ou `ADMIN_COMUNIDADE` nas comunidades do solicitante. O proprietário global não possui vínculo real em `usuario_comunidades`, então **o token é criado e entregue a ninguém**, enquanto a tela responde que "a liderança responsável receberá um link seguro". A perda da senha do proprietário hoje só se resolve com intervenção direta no banco via SSH.

Há ainda uma divergência de premissa que vale registrar: o repositório principal (`main`) é um aplicativo para **Cloudflare Workers com D1 e R2**, publicado historicamente no ChatGPT Sites (`adote-gestao.da0602766.chatgpt.site`). A operação na Hostinger vive em uma branch separada, `hostinger-producao`, que adiciona uma camada de adaptação (ponte HTTP Node, SQLite no lugar do D1, arquivos no lugar do R2). **Nada disso está na `main`.** Além disso, o `docker-compose.yml` que está rodando em produção traz, em sua primeira linha, o comentário *"Production candidate. Do not deploy until data restoration and cutover are approved"*, e o `deploy/hostinger/README.md` começa com **"Não publicar ainda."** O sistema foi publicado assim mesmo. Não é necessariamente errado, mas significa que as ressalvas escritas por quem preparou a migração nunca foram formalmente encerradas, e a auditoria as encontrou abertas.

### Painel de situação

| Área | Situação | Comentário |
|---|---|---|
| Disponibilidade | **Boa** | HTTP 200, contêiner `healthy`, sem reinicializações inesperadas, CPU em 0,7% |
| Backup e recuperação | **Crítica** | Nenhuma cópia externa; backups no mesmo disco |
| Performance de rede | **Crítica** | Sem gzip para CSS/JS; 2,09 MB por visita; HTTP/1.1 |
| Segurança de aplicação | **Boa, com reparos** | Sem SQLi; CSRF ativo; isolamento verificado; CSP permissiva |
| Segurança de infraestrutura | **Atenção** | Sem firewall Hostinger; sem chave SSH; sem SPF/DMARC |
| Integridade da publicação | **Boa** | Commit publicado = tag aprovada = HEAD da branch |
| Banco de dados | **Atenção** | Duas tabelas quentes sem índice; `_journal.json` dessincronizado |
| Observabilidade | **Crítica** | Nenhum log de erro, nenhum monitoramento |
| Continuidade | **Atenção** | Rollback de imagem existe; rollback de dados não é testável sem backup |

### Contagem por prioridade

| | Quantidade |
|---|---|
| **P0 — Crítico** | 3 |
| **P1 — Alta** | 13 |
| **P2 — Média** | 19 |
| **P3 — Baixa** | 11 |
| **Total** | 46 |

**Custo das correções:** praticamente tudo o que está em P0 e P1 é resolvido **sem nenhum custo adicional** — mudanças de configuração no Nginx, no Docker, no DNS e no código. Os únicos itens com custo potencial são backup externo (a partir de ~US$ 0–5/mês, com opção gratuita viável) e monitoramento externo (plano gratuito suficiente). O plano KVM 2 contratado é adequado e **não precisa de upgrade**.

---

## 2. Diagnóstico da infraestrutura

### 2.1 O que está contratado e o que está em uso

Levantado pela API da Hostinger em 29/12/2026:

- **Hospedagem web (Shared/Cloud/Agency):** nenhum site. `hosting_websites_list` retorna lista vazia. O Vínkulo **não** está em hospedagem compartilhada.
- **VPS:** 1 instância — ID `2310581`, plano **KVM 2**, `srv2310581.hstgr.cloud`, Ubuntu 26.04 LTS, criada em **26/12/2026 22:19 UTC**, estado `running`, `actions_lock: unlocked`.
- **Recursos:** 2 vCPU, 8.192 MB RAM, 102.400 MB de disco, 8.192.000 MB de tráfego mensal.
- **Rede:** IPv4 `189.12.127.160`, IPv6 `2a02:4780:c6:c22e::1`.
- **Avisos de serviço:** nenhum. Sem suspensão, bloqueio, captcha ou restrição de banco.
- **Managed Apps / Agency:** nada provisionado.

### 2.2 Consumo medido (janela de 7 dias, resolução de 1 h)

| Métrica | Valor observado | Limite | Uso |
|---|---|---|---|
| CPU média | 0,52% – 0,80% | 2 vCPU | **< 1%** |
| CPU em picos de build | 2,3% – 3,6% (máx. 6,7%) | 2 vCPU | folgado |
| `cpu_usage_throttled` | **0 em todos os pontos** | — | nunca limitado |
| `cpu_limit` | **0 em todos os pontos** | — | nunca penalizado |
| Memória | 1,81 – 1,84 GB estável | 8 GB | **~21%** |
| Disco | **36,36 GB** (33,9 GiB) | 100 GiB | **~34%** |
| Tráfego de entrada | picos de 0,6–1,1 GB por build | 8 TB/mês | desprezível |
| Uptime | 174.663 s contínuos (~48,5 h) | — | sem reboot |

**Leitura:** CPU e memória estão amplamente sobredimensionados para a carga atual. O recurso sob pressão é o **disco**, e não por causa dos dados — por causa do pipeline de build. Nenhum processo desnecessário aparece: há exatamente **um** contêiner em execução.

### 2.3 Crescimento do disco — correlação com os deploys

Confrontando as métricas horárias com as tags de release do GitHub:

| Momento (UTC) | Disco | Evento |
|---|---|---|
| 27/12 01:00 | 7,22 GB | VPS recém-provisionada |
| 27/12 03:00–04:00 | 11,2 → 16,8 GB | primeiro build da imagem |
| 27/12 04:18 | 16,85 GB | `docker_compose_up` (Docker Manager) |
| 27/12 22:00 | 19,30 GB | início do release |
| 27/12 23:00 | **26,13 GB** | tag `vinkulo-prod-20261227-225731` → **+6,83 GB** |
| 28/12 12:00 | **32,96 GB** | tags `...-113224` e `...-113935` → **+6,83 GB** |
| 28/12 17:00 | **36,36 GB** | tag `vinkulo-prod-20261228-162612` → **+3,40 GB** |
| 29/12 02:00 | 36,36 GB | estável |

**Cada release custa, em média, ~5,7 GB de disco permanente.** A causa é estrutural e está em `deploy/hostinger/release/deploy-approved.sh`:

- `docker build -t "vinkulo:release-${sha:0:16}"` cria uma imagem nova por release e **nada a remove**;
- `docker tag "$old_id" "vinkulo:rollback-${sha:0:16}"` fixa a imagem anterior **para sempre**, impedindo que o Docker colete suas camadas;
- `backup=$(mktemp -d "$BACKUPS/$tag.XXXXXX")` com `tar -cpf "$backup/data.tar"` cria uma cópia por release e **não há nenhuma rotina de poda**.

A imagem é grande por desenho: `FROM node:24-bookworm` (não `-slim`), `COPY . .` do repositório inteiro, `npm ci` **com** devDependencies. Medido localmente a partir do mesmo commit: `node_modules` = 1.016 MB, `dist` = 58 MB, árvore de fontes = 293 MB.

Com ~71 GiB livres a esse ritmo, **restam aproximadamente 12 releases** antes do disco encher. O script tem uma trava de espaço (`available > required*2 + 1GB`) que faz o deploy **falhar com segurança** em vez de corromper — o que é um acerto —, mas o resultado prático é que o pipeline de publicação simplesmente **para de funcionar** sem aviso prévio.

### 2.4 Domínio, DNS, HTTPS e SSL

Zona DNS hospedada na Hostinger para `vinkulo.tech`:

| Nome | Tipo | Valor | TTL |
|---|---|---|---|
| `@` | A | `189.12.127.160` | 14400 |
| `@` | AAAA | `2a02:4780:c6:c22e::1` | 14400 |
| `@` | MX | `10 vinkulo.tech.` | 14400 |
| `www` | CNAME | `vinkulo.tech.` | 300 |

**Não existe nenhum registro TXT na zona.** Sem SPF, sem DKIM, sem DMARC, sem CAA.

Certificado verificado na conexão real:

```
Subject:   CN = vinkulo.tech
Issuer:    C = US, O = Let's Encrypt, CN = YE1
SAN:       DNS:vinkulo.tech          <-- único nome
Válido:    27/12/2026 03:34 UTC  ->  27/03/2027 03:34 UTC
TLS:       TLSv1.3 / TLS_AES_256_GCM_SHA384
Verificação do certificado: OK (ssl_verify_result = 0)
```

Dois problemas diretos: o certificado **não cobre `www.vinkulo.tech`**, embora o DNS publique esse nome; e a renovação automática não pôde ser confirmada (ver limitações).

Na negociação ALPN, o cliente ofereceu `h2,http/1.1` e **o servidor aceitou `http/1.1`** — ou seja, o Nginx está sem HTTP/2.

### 2.5 Ambiente de execução e runtime

Projeto Docker Compose `vinkulo-producao`, caminho `/docker/vinkulo-producao/docker-compose.yml`:

```
Contêiner:  vinkulo-producao-app-1
Imagem:     vinkulo:hostinger-producao
Estado:     Up 10 hours (healthy)
Porta:      127.0.0.1:4175 -> 4175/tcp   (somente loopback)
```

O endurecimento do contêiner é, honestamente, melhor do que a média: `read_only: true`, `cap_drop: [ALL]`, `security_opt: no-new-privileges:true`, `init: true`, `tmpfs: /tmp`, `restart: unless-stopped`, `healthcheck` a cada 30 s com `start_period` de 60 s, dados em bind mount com `create_host_path: false`, e publicação restrita ao loopback. O que **falta** são limites de recursos (`mem_limit`, `cpus`, `pids_limit`) e configuração de log (`logging.options.max-size`), ambos ausentes.

Node.js: a imagem usa `node:24-bookworm`; o `package.json` exige `>=22.13.0`. Compatível. A tag não está fixada por digest, então builds não são reprodutíveis bit a bit.

### 2.6 Logs e reinicializações

- **Ações da VPS:** apenas duas em todo o histórico — `ct_create` (27/12 00:17, sucesso) e `docker_compose_up` (27/12 04:18, sucesso). **Nenhuma reinicialização inesperada, nenhuma ação falha.**
- **Snapshots de CPU alta:** lista vazia (nenhum evento de limite de CPU nos últimos 30 dias).
- **Monarx (antimalware):** instalado; varredura iniciada em 29/12 02:05 UTC e ainda sem conclusão — `scanned_files: 0`, `malicious: 0`, `compromised: 0`. **Não há resultado útil ainda**; não é possível afirmar que o servidor está limpo com base nisso.
- **Logs da aplicação:** o projeto Docker tem, no total, **uma única linha** de log da aplicação desde que subiu:

```
2026-12-28T16:30:54.190606112Z  Vínkulo production runtime listening inside container
```

Esse horário coincide com a tag de release das 16:26 do dia 28, confirmando que o controlador de release funcionou. Mas uma linha em dois dias é a prova de que **não existe log de requisição nem log de erro**.

---

## 3. Integridade da publicação

### 3.1 Correspondência entre o publicado e o código autorizado

**Confere.** A cadeia de custódia é verificável de ponta a ponta:

| Elo | Valor |
|---|---|
| Última tag de release | `vinkulo-prod-20261228-162612` |
| Commit da tag | `5f0f0cc62c206eded431c7097ae52e27ff9ebe57` |
| HEAD de `origin/hostinger-producao` | `5f0f0cc62c206eded431c7097ae52e27ff9ebe57` |
| Commit da tag é ancestral da branch | sim |
| Tag == HEAD da branch | sim |
| Reinício do contêiner | 28/12 16:30:54 UTC |
| Horário da tag | 28/12 16:26:12 UTC |

O `deploy-approved.sh` exige exatamente isso (`[[ "$sha" == "$(git rev-parse refs/heads/production-source)" ]]`), de modo que uma aprovação antiga nunca publica código mais novo. O timer dispara a cada 5 minutos; a diferença de 4 minutos entre a tag e o reinício é consistente com um ciclo do timer. **O controlador de release está instalado e operante.**

Existem **4 tags de release** no total: `20261227-225731`, `20261228-113224`, `20261228-113935`, `20261228-162612`.

### 3.2 Relação entre `main` e produção

`origin/hostinger-producao` está **38 commits à frente** e **0 atrás** de `origin/main`. A `main` é ancestral — nenhum trabalho foi descartado. A branch de produção acrescenta, entre outras coisas: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, todo o diretório `deploy/hostinger/` (adaptadores SQLite/arquivos, servidor HTTP, provisionador, controlador de release, verificador de backup) e a dependência `jose@6.3.1`.

**Consequência operacional:** a camada que mantém a Hostinger de pé **não existe na `main`**. Quem clonar a `main` e tentar reproduzir produção não consegue. O repositório é **público** (`"private": false, "visibility": "public"`) — o código em si não contém segredos (verificado: `.dockerignore` exclui `.env*`, `*.pem`, `*.key`, `*.sqlite*`, `client_secret*.json`, `production-approved.json`), mas a arquitetura, os caminhos de arquivos privados e a estratégia de proxy estão publicamente legíveis.

### 3.3 Variáveis de ambiente

`deploy/hostinger/production.mjs` exige e valida, na partida:

`AUTH_SECRET`, `GOOGLE_CREDENTIALS_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SYSTEM_OWNER_EMAIL`, `SYSTEM_OWNER_LOCKED_BEFORE`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `VINKULO_PUBLIC_ORIGIN`, `VINKULO_PROXY_KEY`.

Como a aplicação está no ar e `/api/auth/google/start` responde `303` redirecionando para `accounts.google.com` com um `client_id` preenchido, **confirma-se que a integração Google está configurada**. (Nenhum valor de segredo foi lido, exibido ou registrado nesta auditoria.)

**Lacuna encontrada:** o runtime monta o ambiente do worker com uma lista branca fixa —

```js
const env = { ...Object.fromEntries(required.filter(k => process.env[k]).map(k => [k, process.env[k]])), DB, BUCKET, ASSETS, IMAGES };
```

— e `required` **não inclui** `MERCADO_PAGO_ACCESS_TOKEN` nem `MERCADO_PAGO_WEBHOOK_SECRET`, que o código **usa** (confirmado em `db/runtime-env.ts` e nos consumidores). Portanto, mesmo que esses valores estejam no `producao.env`, **eles nunca chegam à aplicação**. Na prática isso é coerente com a decisão de produto ("Não há processamento de pagamentos"): `/api/payments/webhook` responde `503` fixo e o webhook da loja de estacionamento responde `503` quando o checkout não está disponível. Mas a lista branca é **silenciosa**: qualquer variável futura que alguém adicione ao `.env` será ignorada sem nenhum aviso.

### 3.4 Migrações do banco

Em `drizzle/` há **102 arquivos `.sql`** (`0000`–`0098`, com três prefixos duplicados). O `drizzle/meta/_journal.json` tem **66 entradas**, a última sendo `0094_parking_scene`. **36 arquivos não constam do journal**, incluindo os quatro mais recentes: `0095_calendar_management`, `0096_parking_report_closure`, `0097_cell_report_revisions`, `0098_report_schedules`.

Investiguei como as migrações são de fato aplicadas, e a conclusão é tranquilizadora para os dados mas preocupante para a manutenção:

- **`deploy/hostinger/bootstrap-fresh.mjs` ignora o journal** e aplica todos os arquivos por ordem de nome:
  ```js
  const migrations = (await readdir(migrationsDir)).filter(n => /^\d{4}_.+\.sql$/.test(n)).sort();
  if (migrations.length < 100) throw new Error('Expected migration inventory is missing');
  ```
- Os testes (`tests/pilot-database.test.mjs`) fazem o mesmo.
- `production.mjs` **não aplica migração nenhuma** — valida o hash do esquema contra `production-approved.json` e recusa subir em caso de divergência.

Ou seja: **o banco de produção tem as 102 migrações aplicadas**. Não há migração pendente. O problema é de ferramenta: `npm run db:generate` (`drizzle-kit`) parte do snapshot `0094` e do journal, de modo que a próxima migração gerada **vai diferir contra um esquema desatualizado** e produzir SQL incorreto ou duplicado. Isso é uma armadilha para o próximo trabalho de banco.

Os prefixos duplicados (`0053_parking_event_link` + `0053_reforma_fluxos`, `0060_fio_registros` + `0060_google_drive_privacy`, `0069_recepcao_avisos_biblioteca` + `0069_usuario_comunidades_status_idx`) resolvem-se de forma determinística pela ordenação lexicográfica, então não causam dano hoje; são um risco de confusão futura.

### 3.5 Build de produção

Reproduzido integralmente a partir do commit publicado:

| Verificação | Resultado |
|---|---|
| `npm run install:ci` | **passou** (575 pacotes) |
| `npm run build` | **passou** — "Validated Sites artifact: ESM Worker, hosting manifest and RSC assets" |
| `tsc --noEmit --noUnusedLocals --noUnusedParameters` | **passou**, 0 erros |
| `npm run lint` | **0 erros**, 1 aviso (`tests/internal-motion.test.mjs:14` — variável não usada) |
| `node --test tests/*.test.mjs` | **1052/1052 aprovados**, 0 falhas, 0 ignorados, 70,1 s |

Vale registrar um achado de cadeia de suprimentos descoberto aqui: a primeira execução do `install:ci` **falhou** porque `xlsx` não vem do registro npm e sim de uma URL direta:

```
"xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"
```

É a única dependência do `package-lock.json` fora de `registry.npmjs.org`. Como o `Dockerfile` roda `npm run install:ci` **a cada build**, uma indisponibilidade do `cdn.sheetjs.com` **quebra toda publicação de produção**. Existe hash de integridade no lockfile (`sha512-oLDq3jw7...`), então não há risco de substituição silenciosa de conteúdo — o risco é de **disponibilidade**.

### 3.6 Rotinas agendadas

Três mecanismos distintos, todos verificados no código:

1. **`vinkulo-release.timer`** (systemd) — `OnBootSec=5min`, `OnUnitInactiveSec=5min`. Confirmado em funcionamento pela correlação tag→reinício.
2. **`setInterval` no runtime** (`production.mjs`) — executa `worker.scheduled()` a cada 5 minutos, com guarda de reentrância (`if (running) return`). Dispara `releaseScheduledMinistries`, `closeParkingReports` e `deliverScheduledReports`.
3. **Tarefas de manutenção no caminho das requisições** (`worker/index.ts`) — via `ctx.waitUntil`, acopladas ao tráfego dos usuários: otimizador da plataforma (5 min), expurgo de mensagens privadas (**a cada requisição**), fechamento de estacionamento (60 s), planilhas de visitantes (60 s), limpeza de acessos (10 min), fila de push (30 s), auto-sync (60 s).

O terceiro mecanismo é herança do modelo Cloudflare Workers e merece atenção — detalhado em P1-5 e P2-6.

**Não há cron externo configurado** para `/api/system/supabase-sync`, que existe justamente para ser acordado de fora. Se a sincronização Supabase estiver ativa, ela depende de tráfego de usuário para rodar.

### 3.7 Pipeline de deploy — testes, aprovação, backup e rollback

Análise de `deploy/hostinger/release/deploy-approved.sh`. É, de longe, a peça mais bem construída da operação:

| Requisito | Situação | Evidência |
|---|---|---|
| Testes antes de publicar | **Sim** | O `Dockerfile` roda `node --test` sobre os adaptadores e os testes de Drive, Google, arquivos e **isolamento de tenant** durante o `docker build`. Build falha ⇒ release não acontece. |
| Aprovação explícita | **Sim** | Só publica mediante uma tag `vinkulo-prod-AAAAMMDD-HHMMSS` que aponte exatamente para o HEAD da branch. Nunca publica `main` continuamente. |
| Backup antes de trocar | **Sim** | Para o app (`compose stop -t 40`), gera `tar` consistente do diretório de dados, copia o `.env`, gera e **confere** `SHA256SUMS`, religa e espera `healthy`. |
| Verificação do candidato | **Sim** | Extrai o backup em cópia descartável, roda `PRAGMA quick_check` e `PRAGMA foreign_key_check` nos dois bancos, sobe o candidato contra essa cópia isolada e só então troca. |
| Trava de migração | **Sim** | Compara o digest SHA-256 de `/app/drizzle` entre a imagem antiga e a nova; se mudou, aborta com `MIGRATION_REVIEW_REQUIRED` e **não toca no banco**. |
| Rollback | **Parcial** | Restaura a **imagem** anterior e reavalia a saúde; registra `ROLLBACK_REQUIRES_OPERATOR` se falhar. **Não** restaura dados automaticamente (decisão correta), mas também não há procedimento testado para isso. |
| Trava de concorrência | **Sim** | `flock -n 9`. |
| Trava de espaço | **Sim** | Exige `available > required*2 + 1 GiB`. |
| Verificação pública pós-troca | **Sim** | `wait_health` só aceita `200` em `https://vinkulo.tech/` **e** `ok` em `/__health`. |
| **CI no repositório** | **Não** | `.github/workflows/` **não existe**. Nenhum commit ou PR é validado antes de virar candidato. |

### 3.8 Divergências entre desenvolvimento e produção

| Aspecto | Desenvolvimento / `main` | Produção Hostinger |
|---|---|---|
| Runtime | Cloudflare Workers (Miniflare/Wrangler) | Node 24 em contêiner Docker |
| Banco | D1 (assíncrono, em rede) | `node:sqlite` `DatabaseSync` (**síncrono, em processo**) |
| Objetos | R2 | arquivos em disco + catálogo SQLite (`FileR2`) |
| Imagens | Cloudflare Images | `sharp` local |
| Cron | `triggers.crons` do Wrangler | `setInterval` + `ctx.waitUntil` no tráfego |
| Borda/TLS | Cloudflare | Nginx local + Let's Encrypt |
| Servidor HTTP | plataforma | `deploy/hostinger/http-server.mjs` |

A diferença mais consequente é o banco. No D1 cada consulta é assíncrona e não bloqueia; com `DatabaseSync` **toda consulta bloqueia o event loop do único processo Node**. Padrões escritos para o D1 — por exemplo os sete `Promise.all` de `getActiveTenantContext`, ou `db.batch` — continuam corretos, mas **deixam de ser paralelos**: executam em série, bloqueando. Isso não é um bug; é uma premissa arquitetural que mudou e que amplifica qualquer consulta lenta (ver P1-6).

---

## 4. Banco de dados

### 4.1 Estrutura

Esquema reconstruído a partir das 102 migrações: **138 tabelas** e **210 índices** (186 explícitos + 24 automáticos). O desenho multi-tenant é consistente: **64 tabelas** carregam `comunidade_id`.

### 4.2 Integridade e relacionamentos

`production.mjs` executa, em toda partida e antes de aceitar tráfego:

```js
if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Foreign key check failed');
if (!['usuarios','comunidades','usuario_comunidades','configuracoes'].every(...)) throw new Error('Required tables absent');
if (!approvedSchema(schema, approval.schemaHash)) throw new Error('Schema approval mismatch');
```

Como a aplicação está no ar, **`PRAGMA foreign_key_check` passou** e o hash do esquema confere com o aprovado. Chaves estrangeiras ficam ativas em runtime (`enableForeignKeyConstraints: true` + `PRAGMA foreign_keys=ON`). O pipeline de release ainda roda `PRAGMA quick_check` sobre uma cópia a cada deploy. **A integridade referencial está verificada e protegida.**

### 4.3 Índices ausentes — o achado mais relevante de performance

Varredura automatizada: **17 tabelas possuem `comunidade_id` sem nenhum índice encabeçado por essa coluna**. Duas delas estão em caminho quente e **não têm índice algum**:

```
### auditoria_piloto
    (nenhum índice)
### notificacoes_sistema
    (nenhum índice)
```

Planos de execução reais, obtidos com `EXPLAIN QUERY PLAN` sobre o esquema reconstruído:

```
-- contador de notificações não lidas (app/lib/community-central-data.ts:78)
-- executa em todo carregamento da Central da Comunidade
SCAN n
CORRELATED SCALAR SUBQUERY 1
SEARCH l USING COVERING INDEX notificacoes_lidas_usuario_notificacao_unique (usuario_id=? AND notificacao_id=?)

-- auditoria por comunidade (Área do Proprietário)
SCAN auditoria_piloto

-- limpeza de sessões expiradas (executa em TODO login, local-auth.ts:createSession)
SCAN sessoes
```

Três varreduras completas de tabela em caminhos que rodam o tempo todo. A de sessões é agravada pelo uso de `datetime(expira_em) <= CURRENT_TIMESTAMP`: a função sobre a coluna inviabiliza qualquer índice, mesmo que fosse criado.

O restante do esquema é bem indexado — `visitantes` tem 4 índices compostos bem escolhidos, `estacionamento_reservas` tem 4, `publicacoes_piloto` tem um índice coberto de 4 colunas, `mensagens_privadas` tem 2. **A lacuna é pontual, não sistêmica**, o que torna a correção barata.

### 4.4 Retenção e crescimento

- `auditoria_piloto`: expurgo em 14 dias, mas **somente quando o otimizador roda** (`platform-optimizer.ts:258`). O otimizador vem `enabled: true` por padrão, mas é configurável pelo proprietário e pode ser desligado. Toda autenticação grava uma linha aqui (`auditAccess`).
- `notificacoes_sistema`: só há expurgo para `area='CHAT'` (semanal) e para `area='VISITANTES' AND criado_por='visitor-sharing'` (30 dias). **As demais áreas não têm retenção nenhuma** — crescem indefinidamente, numa tabela sem índice. Esse é o pior par possível e os dois problemas se multiplicam.
- `controlled_auth_rate_limits`: limpo a cada chamada de `rateLimit` (registros > 24 h).
- `sessoes`: limpo a cada login.

### 4.5 Consultas lentas, N+1 e conexões

- **N+1:** varri `app/api/` e `app/lib/` em busca de `await db.prepare` dentro de laços. Os achados estão concentrados em rotas de migração pontual (`app/api/storage/migrate/route.ts`) e em utilitários que iteram sobre uma lista fixa de tabelas (`platform-reset.ts`, `visitor-drive-migration.ts`, `delete-user-account.ts`, todos usando `PRAGMA` por tabela). **Nenhum N+1 em caminho de leitura quente.** O código favorece `Promise.all` e `db.batch`, o que é a prática correta.
- **Conexões excessivas:** não se aplica — há exatamente **uma** conexão `DatabaseSync`, compartilhada. Não há pool nem risco de esgotamento; o custo é a serialização total.
- **Sobrecarga por consulta:** `sqlite-d1.mjs` re-prepara cada statement a cada execução (`const s = db.prepare(this.query)` dentro de `execute`), sem cache, e executa **dois `SELECT total_changes()` extras por statement**. É desperdício mensurável em volume.
- **Durabilidade vs. velocidade:** `PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL`. Com WAL, `FULL` força `fsync` em cada commit. É a escolha mais segura e foi deliberada; o custo em escrita é real. `NORMAL` com WAL seria o padrão recomendado e reduziria muito a latência de escrita, com uma janela de risco restrita a falha de energia do host.

### 4.6 Registros duplicados, isolamento e preservação

- **Duplicados:** as restrições `UNIQUE` estão presentes onde importa (`sessoes.token_hash`, `notificacoes_lidas (usuario_id, notificacao_id)`, `estacionamento_reservas.codigo`, `identidades_cpf.cpf_hash` via HMAC com chave). O `bootstrap-fresh.mjs` verifica contagens antes de liberar a instalação.
- **Isolamento entre comunidades:** ver seção 5.3. **Verificado.**
- **Preservação dos usuários reais:** o marcador `production-approved.json` distingue `vinkulo-hostinger-v1` (migração verificada) de `vinkulo-hostinger-fresh-v1` (instalação limpa). **Não consegui ler esse arquivo** (exige SSH). Pelo código do `bootstrap-fresh.mjs` e pelo fato de o diretório de produção ser criado com `mkdir` exclusivo, o caminho mais provável é o de **instalação limpa**, com as comunidades *Jerusalém* e *Santa fé* criadas depois, já na Hostinger. **Isso precisa ser confirmado pelo proprietário** — é a diferença entre "os dados do ChatGPT Sites foram migrados" e "começou-se do zero". A auditoria não pode decidir isso de fora, e a pergunta importa para o item 1 das regras obrigatórias.
- **Vínculos, funções e permissões:** consistentes no código (`tenant-policy.mjs`, `permissionsForTenantRole`, `effectiveTenantRole`), com 1.052 testes cobrindo papéis, permissões e acessos temporários.

### 4.7 Backups e restauração

| Item | Situação |
|---|---|
| Backups da Hostinger (`vps_backups_list`) | **`total: 0`** |
| Snapshot da Hostinger (`vps_snapshots_get`) | **HTTP 404 — "Virtual machine does not have a snapshot"** |
| Backups de release (`/srv/vinkulo-migracao/backups/releases/`) | existem, **no mesmo disco**, sem poda |
| Backup externo / fora do servidor | **nenhum** |
| Restauração testada | **nenhuma evidência** |
| Verificador de cópia | existe (`verify-backup.mjs`), mas não substitui um backup externo |

Este é o P0-1.

---

## 5. Segurança

### 5.1 O que está correto (verificado, não presumido)

Começo pelo que resistiu ao exame, porque é bastante:

**Autenticação e sessões** (`app/lib/local-auth.ts`, `app/lib/cpf-login.ts`):
- Cookie `__Host-adote_session` — prefixo `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`.
- Sessão com dupla verificação: assinatura HMAC-SHA256 **e** linha correspondente em `sessoes`, numa única consulta por índice (`SEARCH s USING INDEX sessoes_token_hash_unique`).
- O payload carrega `p` = prefixo do hash do `senha_hash`; trocar a senha **invalida todas as sessões** mesmo as já emitidas.
- Comparações em tempo constante (`safeEqual`, e `timingSafeEqual` no servidor HTTP).
- Sessão do proprietário com escopo próprio (`scope: 'owner'`) e expiração de **1 hora** contra 14 dias da sessão de membro.
- `memberSessionUser()` **rebaixa o proprietário global para `ACOMPANHANTE` no login comum** — o acesso global só existe na sessão de escopo `owner`. Separação de privilégio real, não cosmética.
- `isSystemOwnerAccount()` amarra a identidade do proprietário a `SYSTEM_OWNER_EMAIL` **e** a `SYSTEM_OWNER_LOCKED_BEFORE` (a conta precisa ter sido criada antes daquele instante), impedindo que uma conta nova com o mesmo e-mail assuma o papel.
- Tokens de redefinição com hash, uso único via reivindicação atômica (`UPDATE ... WHERE id = ? AND usado = 0` + checagem de `changes`), 30 min de validade.
- CPF armazenado como **HMAC com chave** (`privateHash('cpf', ...)`), não hash simples — o espaço de 11 dígitos não é pesquisável por força bruta offline. Decisão acertada e bem comentada no código.
- Cadastro público **desativado** (`/api/auth/cadastro` → `403`); ativação de admin **desativada** (`/api/auth/ativar-admin` → `423`).

**Proteção de rotas — verificada na produção real:**

```
GET  /proprietario        -> 307  ->  /proprietario/acesso
GET  /painel              -> 307  ->  /login?motivo=cookie_ausente
GET  /api/pilot/central   -> 401  {"error":"Faça login para continuar."}
GET  /api/auth/preview    -> 403  {"error":"O acesso automático existe somente na prévia local."}
```

**CSRF — verificado na produção real:**

```
POST /api/auth/login  (Origin: https://atacante.example)  -> 403  "Origem da solicitação não permitida."
POST /api/auth/login  (Sec-Fetch-Site: cross-site)        -> 403  "Origem da solicitação não permitida."
```

**SQL Injection:** varredura de todas as interpolações dentro de `prepare()` em `app/` e `db/`. Todos os casos encontrados interpolam **identificadores de uma lista fixa** (nomes de tabela/coluna validados por `includes([...])`), fragmentos SQL constantes, ou `?` gerados por `map(()=>'?')`. Exemplo representativo, de `app/api/storage/migrate/route.ts`, que valida duas vezes antes de interpolar:

```js
if (!["publicacoes_piloto","programacoes_editoriais","ministerios_comunidade","cadastros_membros_temporarios","usuarios"].includes(candidate.table)) continue;
if (!["imagem_url","imagem_thumbnail_url","banner_url","foto_url","foto_perfil"].includes(candidate.column)) continue;
await getD1().prepare(`UPDATE ${candidate.table} SET ${candidate.column} = ? WHERE id = ? AND ${candidate.column} = ?`)
```

**Nenhum valor de usuário chega a uma consulta por concatenação. Não encontrei SQL Injection.**

**Upload de arquivos** (`app/api/pilot/uploads/route.ts`): lista branca de MIME (`image/jpeg`, `image/png`, `image/webp`), **verificação de assinatura de bytes** (`hasValidImageSignature`), limite de 8 MB, autorização por finalidade (`canManageMinistry`, `canManageCell`, `feed.publish`, `system_owner`), nomes gerados com `crypto.randomUUID()`, e **SVG bloqueado** (não está no mapa de tipos). Está correto.

**Dependências:** `npm audit --omit=dev` → **0 vulnerabilidades**. O aviso moderado da cadeia `satori → @vercel/og → vinext`, relatado em auditorias anteriores do projeto, **não aparece mais** nesta versão.

### 5.2 Cabeçalhos de segurança (verificados na resposta real)

```
strict-transport-security: max-age=31536000; includeSubDomains
x-content-type-options: nosniff
x-frame-options: DENY
referrer-policy: strict-origin-when-cross-origin
permissions-policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()
cross-origin-opener-policy: same-origin
cross-origin-resource-policy: same-origin
x-permitted-cross-domain-policies: none
content-security-policy: default-src 'self'; base-uri 'self'; object-src 'none';
  frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:;
  font-src 'self' data:; style-src 'self' 'unsafe-inline';
  script-src 'self' 'unsafe-inline'; connect-src 'self'
cache-control: no-store, must-revalidate
```

Cobertura muito boa. O ponto fraco é `script-src 'self' 'unsafe-inline'` (ver P1-11). Faltam `Cross-Origin-Embedder-Policy` e `preload` no HSTS.

### 5.3 Isolamento multicomunidade

Esta é a prioridade declarada pelo proprietário, então examinei de três ângulos.

**Ângulo 1 — desenho.** `app/lib/tenant.ts` resolve o contexto sempre a partir do banco: `listTenantMemberships()` consulta `usuario_comunidades` com `status='ATIVO'` e `comunidades.status='ATIVA'`. O cookie `__Host-vinkulo_community` guarda apenas um `membershipId` **assinado por HMAC** e, mesmo válido, só é aceito se corresponder a um vínculo presente na lista vinda do banco:

```js
const membership = memberships.find(item => item.membershipId === selected?.membershipId) ?? memberships[0];
if (!membership) return { context: null, memberships };
```

Um cookie forjado não concede acesso a comunidade alheia. O proprietário global recebe um vínculo sintético (`900000000 + c.id`) apenas para comunidades `ATIVA`.

**Ângulo 2 — trava automatizada existente.** `tests/tenant-isolation-guard.test.mjs` percorre as rotas, extrai as consultas, e **falha o build** se alguma endereçar `id = ?` em tabela com `comunidade_id` sem filtrar `comunidade_id`, exigindo que exceções entrem numa lista **com motivo escrito**. Há 6 exceções documentadas, todas de escopo global do proprietário ou com posse verificada por outro eixo (rede, token de convite, `criado_por`). O teste também falha se uma exceção se tornar obsoleta. **Esse teste passa.**

**Ângulo 3 — verificação independente.** A trava tem dois limites que considero relevantes: inspeciona **apenas `app/api/pilot/`** e **apenas SQL em template literals** (consultas escritas com aspas são invisíveis a ela). Escrevi e rodei uma versão estendida sobre **361 arquivos** de `app/api/` **e** `app/lib/`, incluindo strings com aspas simples e duplas. Resultado: **27 candidatos** fora da cobertura atual.

Analisei todos. Classificação:
- **`/api/proprietario/*`** (a maioria) — escopo global por desenho, protegido por `requireGlobalOwner()`; `feedback_plataforma` e `solicitacoes_criacao_comunidade` são administrados pelo proprietário em todas as comunidades.
- **`auditoria_piloto`** — inserções de auditoria com `EXISTS(...)` como guarda, não leituras de dados de terceiros.
- **`editorial-scheduler.ts`, `temporary-access.ts`, `mobile-module-operations.ts`** — `id` proveniente de registro já carregado com escopo, ou com guarda adicional (`AND id IN (${OWN_CHECKLIST})`, `AND status = ?`).
- **Vários** são artefatos do regex (trechos de código que casaram por acidente, não SQL).

O único caso voltado ao usuário final foi `app/api/feedback/[id]/imagem/route.ts`, que inspecionei linha a linha:

```js
const item = await getD1().prepare("SELECT usuario_id, imagem_chave FROM feedback_plataforma WHERE id = ? LIMIT 1").bind(id).first();
if (!item?.imagem_chave) return new Response("Foto não encontrada.", { status: 404 });
if (!user.system_owner && Number(item.usuario_id) !== Number(user.id)) {
  return new Response("Acesso não autorizado.", { status: 403 });
}
```

Verificação de posse presente e correta. **Não encontrei IDOR nem vazamento entre comunidades.** Registro a ressalva honesta: isso é análise estática e revisão dirigida, não um teste de penetração autenticado com duas contas reais de comunidades distintas — que é o que daria prova definitiva (ver seção 14).

### 5.4 Rate limiting

`app/lib/access-security.ts` implementa limitação em duas chaves (por IP e por identificador), com HMAC nas chaves, janela de 15 min, `ON CONFLICT ... RETURNING` atômico e **falha fechada** (se a leitura não retornar, o acesso é negado). Login: 8 tentativas por CPF; `max*10` = 80 por IP. Recuperação de senha: 5 por CPF.

Na Hostinger, a chave de IP vem de `cf-connecting-ip`, que `http-server.mjs` preenche a partir de `X-Vinkulo-Client-IP` — e **rejeita com 403 qualquer requisição sem um IP válido nesse cabeçalho**. Portanto a limitação por IP funciona, desde que o Nginx esteja enviando o cabeçalho (está, senão nada responderia).

Dois reparos: 80 tentativas por IP a cada 15 min é generoso para quem rotaciona CPFs, e cada tentativa custa **3 escritas síncronas no banco** (ver P2-5).

### 5.5 LGPD — conformidade técnica

**A favor:**
- CPF sob HMAC com chave, nunca em claro; apenas os dois últimos dígitos (`finais`) ficam legíveis.
- Senhas com PBKDF2-SHA256 e sal por usuário.
- Mensagens privadas cifradas no Drive comunitário; o banco guarda só o ponteiro.
- Fotos e arquivos novos no Google Drive do usuário ou somente no aparelho; a plataforma persiste referências, não cópias.
- `app/lib/delete-user-account.ts` existe e navega as chaves estrangeiras com `PRAGMA foreign_key_list` — **direito de eliminação implementado**.
- Páginas `/privacidade`, `/termos`, `/exclusao-de-dados` publicadas.
- Auditoria com metadados sensíveis ocultados e retenção de 14 dias.
- `Referrer-Policy: no-referrer` nas rotas com token na URL (`/convite/`, `/escala/`, `/redefinir-senha`, `/cadastro-membro/`, `/contratacao/`).
- Push sem conteúdo no payload — o service worker resolve o texto no servidor, autenticado.

**Contra:**
- **Sem registro de operações de tratamento** (art. 37) — não existe log que permita reconstituir quem acessou qual dado pessoal e quando, porque não existe log nenhum (P1-5).
- **Sem notificação de incidente viável** (art. 48) — sem monitoramento, um vazamento não seria detectado.
- `/api/pilot/uploads/[...key]` serve imagens **sem autenticação** (P2-3), com `Cache-Control: public, max-age=31536000, immutable`. São URLs-capacidade com UUID aleatório, mas fotos de membros e de visitantes ficam acessíveis a qualquer pessoa que obtenha a URL, indefinidamente, inclusive cruzando comunidades.
- **Sem SPF/DKIM/DMARC** (P1-3) — terceiros podem forjar e-mails em nome de `@vinkulo.tech` e induzir titulares a entregar credenciais.
- O link de redefinição de senha é entregue a **lideranças da comunidade** (P1-12), o que expõe o controle da conta de um titular a outro usuário.

### 5.6 Integrações externas e Google Drive

- **Google OAuth:** ativo e configurado. `/api/auth/google/start` redireciona para `accounts.google.com` com `client_id` e `redirect_uri` preenchidos. O desenho segue a decisão do projeto: o login Google **só encontra contas já existentes** e nunca cria conta ou vínculo automaticamente; a autorização do Drive é consentimento **separado**.
- **Drive:** `app/lib/drive-media-access.ts` e `google-integration.ts` controlam tokens e referências assinadas; `deploy/hostinger/drive-health.mjs` é usado como prova de vida do candidato no pipeline de release. Permissões de arquivo do Drive **não puderam ser verificadas** sem autorização OAuth real (limitação declarada).
- **Supabase:** a vinculação de contas Auth (`supabase-auth-link.ts`) é duplamente travada — exige a flag `supabase_auth_link_policy.enabled` **e** uma integração ativa com `serviceRoleKey`. Quando ligada, `loginWithCpf` passa a **senha em texto claro** para `linkAuthAfterVerifiedLogin(user.id, user.email, senha)`, que a envia ao projeto Supabase configurado. É um projeto do próprio proprietário, mas é uma transmissão de credencial a serviço externo e deve ser uma decisão consciente, documentada e revisada (P2-16).
- **Mercado Pago / pagamentos:** inoperante por desenho e por configuração. `/api/payments/webhook` → `503` fixo.

### 5.7 Superfície de rede e endurecimento do servidor

| Item | Situação |
|---|---|
| Grupo de firewall da Hostinger | **`firewall_group_id: null`** — nenhum firewall gerenciado atribuído |
| Chaves SSH na VPS | **lista vazia** — nenhuma chave pública no root |
| Monarx | instalado, sem varredura concluída |
| Porta da aplicação | `127.0.0.1:4175` — **apenas loopback**, correto |
| Autenticação do proxy | `X-Vinkulo-Proxy-Key` comparada com `timingSafeEqual`; acesso direto sem a chave é recusado com `403` |
| Cabeçalhos do visitante | `http-server.mjs` **descarta** `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`, `x-vinkulo-proxy-key` e `x-vinkulo-client-ip` vindos do cliente antes de repassar |
| Validação de Host | exige `req.headers.host === origin.host`, senão `403` |

A ausência de chave SSH significava que o acesso administrativo dependia de **senha de root** — corrigido em 29/12, ver seção 18.

**Correção de 29/12 sobre o firewall.** A auditoria externa registrou `firewall_group_id: null` e, não podendo inspecionar o sistema, tratou a superfície exposta como incógnita. Com acesso, a incógnita se resolveu a favor do servidor: o **`ufw` está ativo e corretamente configurado**, com exatamente três portas abertas, em IPv4 e IPv6:

```
Status: active
[ 1] 22/tcp    ALLOW IN  Anywhere
[ 2] 80/tcp    ALLOW IN  Anywhere
[ 3] 443/tcp   ALLOW IN  Anywhere
[ 4] 22/tcp (v6)   ALLOW IN  Anywhere (v6)
[ 5] 80/tcp (v6)   ALLOW IN  Anywhere (v6)
[ 6] 443/tcp (v6)  ALLOW IN  Anywhere (v6)
```

Tudo o mais é recusado pela política padrão de entrada. **Existe firewall de host, e ele está certo.** O firewall gerenciado da Hostinger seria defesa em profundidade — útil por filtrar antes de o tráfego chegar à máquina —, não uma camada ausente. Isso rebaixa bastante o item, que eu havia descrito como lacuna.

---

## 6. Performance e otimização

### 6.1 Medições reais em produção (29/12/2026, 02:11–02:20 UTC)

Página inicial `https://vinkulo.tech/`:

```
dns: 0.000020   connect: 0.000107   tls: 0.614576
ttfb: 0.901444  total: 1.027019     http: 200
tamanho: 56.193 bytes crus / 14.991 bytes com gzip
```

Tempo de processamento no servidor (TTFB − handshake TLS): **~287 ms**. Aceitável para uma página renderizada no servidor; não é excelente.

### 6.2 Compressão — o defeito dominante

Medição por arquivo, pedindo com e sem `Accept-Encoding`:

| Recurso | Sem compressão | Com `--compressed` | `Content-Encoding` |
|---|---|---|---|
| `/` (HTML) | 56.193 B | **14.991 B** | `gzip` |
| `/assets/index-DeUgBMA7.css` | **1.400.450 B** | 1.400.450 B | *(nenhum)* |
| `/assets/LandingPageExperience-CXi5CZlG.js` | 176.022 B | 176.022 B | *(nenhum)* |
| `/manifest.webmanifest` | 639 B | 639 B | *(nenhum)* |
| `/sw.js` | 9.536 B | 9.536 B | *(nenhum)* |

**O Nginx comprime apenas `text/html`** — o padrão de fábrica, quando se liga `gzip on` sem declarar `gzip_types`. CSS, JavaScript, JSON e o manifesto saem **crus**.

Peso somado da primeira visita à página inicial, medido recurso a recurso:

```
HTML (comprimido na rede) .................  ~15 KB
CSS + JS referenciados (34 arquivos) ...... 1.890 KB   <-- SEM compressão
Fontes em preload (23 arquivos woff2) .....   181 KB
------------------------------------------------------
TOTAL .....................................  2.087 KB
```

Com `gzip_types` configurado, os 1.890 KB cairiam para algo em torno de **400–450 KB**. A primeira visita passaria de ~2,09 MB para **~600 KB**, uma redução de ~70%. É a correção de melhor relação esforço/benefício de toda a auditoria: **uma linha de configuração, zero custo, zero risco funcional.**

### 6.3 Cache de assets

```
GET /assets/_vinext_fonts/instrument-sans-9d9d2b4013ea/instrument-sans-416253b0.woff2
HTTP/1.1 200 OK
Content-Type: font/woff2
cache-control: public, max-age=3600
```

Sem `ETag`, sem `Last-Modified`, sem `immutable`, e com apenas **1 hora** de validade. Os nomes de arquivo já contêm hash de conteúdo (`instrument-sans-416253b0.woff2`), ou seja, **nunca mudam de conteúdo** — poderiam ser `max-age=31536000, immutable`. Como está, todo visitante que volte após 1 hora **rebaixa os 2 MB inteiros de novo**, e sem validador nem o 304 é possível.

A origem está em `deploy/hostinger/static-assets.mjs`:

```js
'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache'
```

### 6.4 HTTP/1.1

```
ALPN: curl offers h2,http/1.1
ALPN: server accepted http/1.1
```

Sem HTTP/2. Com **34 requisições de assets** mais 23 fontes em preload, o navegador fica limitado a ~6 conexões paralelas por origem e enfileira o resto. HTTP/2 multiplexaria tudo numa conexão. (Ressalva: havia um proxy no caminho da minha conexão; a leitura de ALPN é coerente com `proxy_http_version 1.1` no modelo de configuração do repositório, mas convém confirmar localmente.)

### 6.5 Peso dos bundles (medido no build do commit publicado)

```
Total de JS no cliente: 3.391 KB em 116 arquivos

  618,0 KB  parking-three-BjFBHvKK.js          (three.js — estúdio 3D)
  480,5 KB  xlsx-DR4W_luh.js                   (planilhas)
  208,2 KB  PilotDashboard-CCsq3cVA.js
  206,2 KB  ParkingWorkspace-DsV3Z2WC.js
  185,2 KB  framework-CT7kA8TQ.js
  171,9 KB  LandingPageExperience-CXi5CZlG.js
  127,0 KB  SecretaryMinisterialWorkspace-C6aHbXgY.js
  126,9 KB  jsQR-DMfxOdIb.js

CSS:
  1.367,6 KB  index-DeUgBMA7.css               <-- bloqueia a renderização
     76,3 KB  ParkingWorkspace-tg1XcwAO.css
     61,4 KB  PilotDashboard-C-4470pQ.css

Fontes: 23 arquivos woff2, 181,9 KB
```

A **divisão de código funciona bem** — `three.js`, `xlsx` e `jsQR` estão isolados em chunks próprios e não entram na página inicial. O problema está no CSS: **uma folha única de 1,37 MB** que bloqueia a renderização em todas as páginas. Para comparação, uma folha global saudável fica abaixo de 100 KB. O valor sugere Tailwind sem purga efetiva somado a CSS manual acumulado; precisa de investigação dedicada (P1-7b).

As **23 fontes em preload** via cabeçalho `Link` são outro problema: preload promove todas a prioridade alta, fazendo-as competir com o CSS e o JS críticos. Três famílias (Instrument Sans, Bricolage Grotesque, IBM Plex Mono) com muitos subsets cada. O razoável é pré-carregar 2–4 arquivos realmente usados acima da dobra e deixar o resto sob `font-display: swap`.

### 6.6 Backend

- **TTFB de ~287 ms** no servidor para a home. Com CPU a 0,7%, a latência não vem de saturação, e sim do trabalho serializado por requisição.
- **SQLite síncrono + varreduras de tabela** (seção 4.3) é a combinação que vai degradar primeiro: cada `SCAN notificacoes_sistema` bloqueia **todas** as requisições concorrentes, não só a do usuário que o provocou.
- **Manutenção no caminho da requisição:** `purgeExpiredPrivateMessagesIfDue(env.DB)` roda **em toda requisição** (autolimita-se consultando o banco — ou seja, pelo menos uma consulta extra por requisição). Mais seis rotinas disparam por tráfego em janelas de 30 s a 10 min. Em Workers isso é grátis; em Node com SQLite síncrono, **soma latência direta para o usuário**.
- **Contadores em memória** (`nextOptimizerCheckAt`, `nextAutoSyncCheckAt`, etc.) zeram a cada reinício do contêiner, fazendo **todas as rotinas dispararem juntas** na primeira requisição após um deploy — justamente quando o sistema está mais frio.
- **Sem timeout no `scheduled()`:** se uma execução travar, a guarda `running` permanece `true` **para sempre** e o cron de 5 minutos nunca mais roda, silenciosamente.
- **Sobrecarga por consulta:** re-preparação de statement + 2 `SELECT total_changes()` extras por statement (seção 4.5).
- **`synchronous=FULL`** com WAL: `fsync` a cada commit.

### 6.7 Core Web Vitals

**Não medidos.** Não há dados de campo (sem RUM, sem CrUX acessível) e este ambiente de auditoria não executa um navegador real contra a produção. O que posso afirmar com base nas medições de rede:

- **LCP:** quase certamente ruim em rede móvel. 1,37 MB de CSS bloqueante sem compressão, antes de qualquer pixel, é incompatível com o alvo de 2,5 s em 4G mediano.
- **CLS:** mitigado pelo preload das fontes (evita FOUT/salto), embora ao custo de banda.
- **INP:** não avaliável; depende de interação real.
- **TTFB:** ~0,9 s total medido, ~0,29 s de servidor — dentro do aceitável (alvo < 0,8 s).

Recomendo rodar Lighthouse em modo móvel com throttling de 4G **depois** de ligar o gzip, para medir o ganho e estabelecer a linha de base.

### 6.8 Renderizações, requisições duplicadas, imagens e animações

- **Imagens:** `/_vinext/image` com `sharp` (`limitInputPixels: 40.000.000`), formatos `webp`/`avif`/`jpeg`, larguras restritas a uma lista branca. Conversão para WebP no navegador antes do envio (até 50 MB de original). Boa arquitetura.
- **Lazy loading:** componentes pesados são carregados sob demanda (`GlobalVisualEditorLazy`, `ParkingWorkspace`, `three`). Confirmado pela divisão de chunks.
- **Animações:** o projeto tem trabalho explícito de movimento (`motion@15.0.3`, commits "Vínkulo Motion") com guarda de `prefers-reduced-motion` coberta por teste (`tests/internal-motion.test.mjs`). Não avaliei jank em dispositivo real.
- **Renderizações desnecessárias e requisições duplicadas:** exigem profiling em navegador — não realizado (limitação).
- **Chat:** polling reduzido e ativo só com a página visível e conversa aberta, conforme o estado do projeto. Desenho adequado.

---

## 7. Auditoria funcional

### 7.1 Rotas e áreas construídas no artefato publicado

O build do commit publicado gera **182 rotas de API** e as páginas abaixo, todas presentes no artefato:

```
/  /login  /login/google-concluido  /log1  /painel  /painel/modulos/:id
/painel/visitantes  /proprietario  /proprietario/acesso  /comunidades
/comunidades/:slug  /planos  /contato  /creditos  /privacidade  /termos
/exclusao-de-dados  /primeiro-acesso  /redefinir-senha  /vincular-cpf
/sem-comunidade  /ativar-admin  /cadastro-membro/:token  /convite/:token
/escala/:token  /contratacao/:token  /compartilhar/publicacao/:id
```

Cobertura das áreas pedidas: Login, Central da Comunidade, Comunidades, Ministérios, Escalas, Repertórios, Pedidos de oração e visita, Visitantes, Células, Feed, Estacionamento, Notificações, Calendário, Exportação de PDF (`/api/pilot/escalas/[id]/pdf`, `/api/pilot/diaconia/[id]/pdf`), Google Drive, Perfil, Configurações, Área do Proprietário, Administração/permissões, PWA e ponte Android — **todas têm rota e código correspondentes**.

### 7.2 Verificações funcionais executadas na produção

| Verificação | Resultado |
|---|---|
| `GET /` | `200`, HTML completo renderizado |
| `GET /comunidades` | `200`, **lista 2 comunidades reais** ("Jerusalém", "Santa fé") com filtros, ordenação e carrossel |
| `GET /login` | `200`, com `GoogleNativeAuth` e `google-authorization-client` carregados |
| `GET /api/status` | `200` |
| `GET /__health` | `200 ok` |
| `GET /robots.txt` | `200` |
| `GET /sitemap.xml` | `200` |
| `GET /manifest.webmanifest` | `200`, `application/manifest+json` |
| `GET /sw.js` | `200`, `text/javascript` |
| `GET /api/auth/google/start` | `303` para `accounts.google.com` |
| Rotas protegidas sem sessão | redirecionam ou `401`/`403` corretamente |
| Guardas de CSRF | `403` em `Origin` externa e `Sec-Fetch-Site: cross-site` |
| POST de 9 MB em `/api/storage/copies` | chegou à aplicação (`401`) — **o Nginx aceita ao menos 9 MB** |

### 7.3 Suíte de testes

**1.052 testes, 1.052 aprovados, 0 falhas, 0 ignorados, 0 cancelados** (70,1 s), executados aqui sobre o commit exato que está publicado. Entre eles, testes dedicados a: isolamento de tenant, privacidade do Drive, privacidade de push por sessão, acesso temporário, auditoria de papéis, acesso a relatórios de gestão, privacidade de notificação do proprietário, privacidade de compartilhamento de publicação, políticas legadas de acesso, segurança de release e permissões de dispositivo móvel.

### 7.4 Defeitos funcionais identificados por leitura de código

Não foi possível navegar as telas autenticadas (ver limitações), então estes achados vêm de análise de código, não de clique:

1. **Recuperação de senha sem destinatário** — P0-3. Confirmado por leitura: `app/api/auth/esqueci-senha/route.ts` gera o token e o entrega por notificação apenas a `papel IN ('PASTOR','ADMIN_COMUNIDADE')` das comunidades do solicitante. Sem gestor elegível, **o token vai para ninguém** e a resposta ao usuário afirma que foi enviado. **Erro silencioso** — exatamente a categoria que o pedido manda procurar.

2. **Trava de conta morta** — P2-1. As colunas `tentativas_login` e `bloqueado_ate` são **lidas** no login e **zeradas** no sucesso, mas nenhum ponto do código as **incrementa**. Busca em `app/`, `db/` e `drizzle/`: as únicas escritas são `tentativas_login=0`. A trava de conta por tentativas, portanto, **nunca dispara**.

3. **Variável de versão incorreta** — P3-1. `/api/status` devolve `"version": "V4.5"` fixo no código, enquanto o projeto está em V4.9.x.

4. **`robots.txt` bloqueia o site inteiro** — P2-11. `Disallow: /` para todos os agentes, embora exista uma Landing Page comercial e um `sitemap.xml` servindo `200`. Pode ser intencional, mas é **contraditório**: a página comercial não será encontrada por nenhuma igreja que pesquise.

5. **Variáveis de pagamento nunca injetadas** — seção 3.3. Coerente com a decisão de produto, mas o mecanismo é silencioso.

### 7.5 O que não foi verificado funcionalmente

Botões sem função, links quebrados, telas em branco, falhas de formulário, problemas de responsividade e erros de console **dentro das áreas autenticadas** não foram verificados. Isso exigiria credenciais de teste, e as regras obrigatórias proíbem dados fictícios e alterações em produção. É a maior lacuna desta auditoria e está registrada na seção 14 com a proposta de como fechá-la.

---

## 8. Dispositivos móveis, PWA e WebView

### 8.1 Service Worker — bem construído

`public/sw.js` (cache `vinkulo-shell-v12` / `vinkulo-static-v11`) acerta nos pontos que costumam quebrar PWAs:

- **Nunca cacheia HTML autenticado** nem nada sob `/api/`.
- **`script` e `style` são sempre network-first** (`return fresh`) — evita a falha clássica de misturar CSS velho com JS novo após um deploy.
- Imagens e fontes usam cache-first com atualização em segundo plano via `event.waitUntil`.
- Navegação com **timeout de 12 s**, duas tentativas, e tratamento só para `502/503/504` — **nunca substitui `login`, `403` ou `404`** por página offline, e nunca repete escritas de API.
- Página de recuperação **embutida no próprio worker** (`RECOVERY_HTML`), com CSP própria restritiva, funcionando mesmo sem storage.
- `/mobile-app/` é explicitamente ignorado (servido pelo APK assinado) e `/local-media/` lê do IndexedDB do aparelho.
- Push **sem conteúdo no payload**: o worker recebe apenas `notificationId` e `bindingId` (validado como UUID) e busca o texto em `/api/push-subscriptions/notification` com `credentials: 'same-origin'`. Sem sessão, não exibe nada. **Desenho correto para privacidade.**
- `notificationclick` restringe o destino à mesma origem.

### 8.2 Manifesto — lacunas

```json
{ "name": "Vínkulo — Gestão de Comunidades", "short_name": "Vínkulo",
  "display": "standalone", "orientation": "portrait-primary",
  "icons": [ {"sizes":"192x192","purpose":"any"}, {"sizes":"512x512","purpose":"any"} ] }
```

- **Nenhum ícone `maskable`** — no Android, o ícone instalado aparece com moldura/fundo branco em vez de se adaptar ao formato adaptativo do sistema.
- Sem `screenshots` — sem a interface rica de instalação no Chrome/Android.
- Sem `shortcuts` — sem atalhos de toque longo.
- `orientation: portrait-primary` trava a orientação, o que atrapalha em tablet.

### 8.3 Invalidação de cache no aparelho

O `activate` remove apenas caches cujo nome difira das constantes atuais. Como os nomes só mudam quando alguém incrementa `v11`/`v12` manualmente, e os assets têm hash no nome, **cada deploy acrescenta arquivos novos ao mesmo cache sem remover os antigos**. Não há limite de tamanho, nem LRU, nem respeito a `max-age`. Em aparelhos de uso prolongado, o Cache Storage **cresce indefinidamente** (P2-10) — o Android acaba despejando, mas de forma imprevisível.

### 8.4 Navegação por toque, uso com uma mão, teclado virtual

A skill `.agents/skills/vinkulo-ui-density/SKILL.md` registra regras adequadas e específicas: campos de 16 px no celular (evita o zoom automático do iOS), alvo de toque mínimo de 44 px, quebra natural de controles no celular, rolagem interna para notas longas, nada de `height: 100vh` em cartões. Há 15 scripts de QA visual em `scripts/qa/`. **As regras existem e estão escritas.** A conformidade da interface real em aparelho físico **não foi verificada** (limitação).

### 8.5 APK e WebView

Quatro APKs versionados em `public/downloads/` (1.7.1, 1.24.1, 1.24.2, 1.24.3 — ~0,7 MB cada) com manifesto `android-release.json` e script de verificação (`scripts/verify-android-release.mjs`). A branch de produção suspendeu o modo offline ("Suspender modo offline e ajustar o feed e a revisão da escala", commit `b5b03f1`). Homologação em aparelho físico **permanece pendente**, conforme a própria documentação do projeto.

### 8.6 Download e compartilhamento

`static-assets.mjs` declara `.apk` como `application/vnd.android.package-archive`; `/api/pilot/uploads/[...key]?download=1` força `Content-Disposition: attachment` com `Cache-Control: private, no-store`; tipos não reconhecidos são rebaixados a `application/octet-stream` com `nosniff`. Correto.

---

## 9. Recuperação e continuidade

| Cenário | Preparo atual | Avaliação |
|---|---|---|
| **Falha na hospedagem** (perda da VPS) | Nenhum backup fora do servidor; nenhum snapshot | **Perda total de dados.** Sem preparo. |
| **Deploy malsucedido** | `deploy-approved.sh` restaura a imagem anterior, reavalia a saúde, sinaliza `ROLLBACK_REQUIRES_OPERATOR` | **Bom**, dentro do limite de ser só código |
| **Corrupção do banco** | `PRAGMA quick_check` + `foreign_key_check` a cada release e na partida; `verify-backup.mjs` disponível | **Detecção boa, recuperação inexistente** (sem cópia externa) |
| **Migração incorreta** | Trava por digest de `/app/drizzle`: diferença ⇒ `MIGRATION_REVIEW_REQUIRED` e nenhuma alteração no banco | **Muito bom** |
| **Indisponibilidade de integrações** | Google Drive, Supabase e pagamentos degradam com `503`/`409` em vez de quebrar | **Bom** |
| **Restauração de backup** | Procedimento documentado no README; **nunca testado**; sem cópia para testar | **Não comprovado** |
| **Rollback de versão** | Por imagem Docker, com tag `vinkulo:rollback-<sha>` preservada | **Bom** (ao custo de disco — P1-4) |
| **Monitoramento de erros** | **Nenhum** | **Ausente** |
| **Crescimento de comunidades/usuários** | SQLite síncrono em processo único; duas tabelas quentes sem índice | **Limite estrutural** (ver 9.1) |
| **Perda da senha do proprietário** | Sem caminho de recuperação funcional | **Ausente** — P0-3 |
| **Expiração do certificado** | Vence 27/03/2027; renovação automática não confirmada | **Risco aberto** — P1-2 |

### 9.1 Teto de crescimento

A arquitetura atual — um processo Node, uma conexão SQLite síncrona, `synchronous=FULL` — tem um teto que não se resolve com mais CPU ou RAM:

- **Hoje** (2 comunidades, uso baixo): folgado. CPU em 0,7%, memória em 21%.
- **Dezenas de comunidades com milhares de notificações e registros de auditoria:** as varreduras de `notificacoes_sistema` e `auditoria_piloto` passam a bloquear o event loop por dezenas ou centenas de milissegundos **para todos os usuários simultaneamente**. Esse é o primeiro muro, e ele chega por causa dos índices, não do hardware.
- **Depois disso:** mesmo com os índices criados, um único processo com escrita serializada e `fsync` por commit limita a taxa de escrita. O caminho de evolução seria `synchronous=NORMAL`, cache de statements preparados, e eventualmente mover as leituras pesadas para fora do event loop (worker threads) ou migrar para um banco com concorrência real (PostgreSQL).
- **O disco** (P1-4) é o limite mais próximo no tempo: ~12 releases.

A boa notícia: as duas primeiras barreiras são resolvidas com índices e configuração, sem reescrever a aplicação.

---

## 10. O que foi esquecido

Avaliação independente do que se espera de uma aplicação profissional em produção, para além da lista do pedido. Classificação: **obrigatório** (não operar sem), **recomendado** (adotar logo), **opcional** (melhoria).

### Obrigatório

| # | Item | Situação |
|---|---|---|
| 1 | Backup externo, automático e com restauração testada | **ausente** |
| 2 | Monitoramento de disponibilidade com alerta | **ausente** |
| 3 | Log de erros da aplicação com rastreio | **ausente** |
| 4 | Caminho de recuperação de acesso do proprietário | **ausente** |
| 5 | Certificado cobrindo todos os nomes publicados no DNS | **incompleto** (sem `www`) |
| 6 | Renovação automática de certificado comprovada | **não confirmada** |
| 7 | SPF, DKIM e DMARC no domínio | **ausentes** |
| 8 | Rotação de logs do Docker | **ausente** |
| 9 | Poda de imagens e backups antigos | **ausente** |
| 10 | Firewall gerenciado | **ausente** |
| 11 | Acesso SSH por chave em vez de senha | **ausente** |
| 12 | Registro de operações de tratamento (LGPD art. 37) | **ausente** |

### Recomendado

| # | Item | Situação |
|---|---|---|
| 13 | CI no repositório (testes em PR e push) | ausente |
| 14 | Compressão para todos os tipos textuais | ausente — **P0-2** |
| 15 | HTTP/2 | ausente |
| 16 | Cache imutável para assets com hash | ausente |
| 17 | Limites de CPU/memória/PIDs no contêiner | ausentes |
| 18 | Imagem de produção sem devDependencies | ausente |
| 19 | Imagem base fixada por digest | ausente |
| 20 | Build multi-stage | ausente |
| 21 | `_journal.json` sincronizado com `drizzle/` | dessincronizado |
| 22 | CSP com nonce em vez de `unsafe-inline` | ausente |
| 23 | Cron externo para `/api/system/supabase-sync` | ausente |
| 24 | Runbook de incidentes (quem faz o quê, em que ordem) | ausente |
| 25 | Staging permanente separado de produção | só efêmero, dentro do deploy |
| 26 | `sharp` declarado como dependência direta | ausente — **armadilha**, ver P1-10 |
| 27 | Espelho interno das dependências fora do registro npm | ausente |
| 28 | Página de status pública | ausente |

### Opcional

| # | Item | Situação |
|---|---|---|
| 29 | Brotli além de gzip | ausente |
| 30 | Registro CAA no DNS | ausente |
| 31 | `Cross-Origin-Embedder-Policy` | ausente |
| 32 | HSTS com `preload` | ausente |
| 33 | Ícones `maskable` e `screenshots` no manifesto | ausentes |
| 34 | RUM / Core Web Vitals de campo | ausente |
| 35 | Fail2ban ou equivalente no SSH | não verificado |
| 36 | `security.txt` | ausente |
| 37 | Replicação de leitura / réplica quente | ausente |

---

## 11. Catálogo de problemas

Formato por item: **Causa · Evidência · Impacto · Solução · Critério de validação.**

### P0 — Crítico

---

#### P0-1 · Nenhum backup fora do servidor

- **Causa.** Não existe hoje nenhuma cópia dos dados fora da VPS. O pipeline de release cria cópias, mas em `/srv/vinkulo-migracao/backups/releases/`, no mesmo disco e na mesma máquina da aplicação.
  **Ressalva sobre o agendamento da Hostinger:** a API expõe apenas listar, restaurar e excluir backups — não há operação para consultar ou ativar o agendamento, e `vps_virtual-machines_get` não traz esse campo. O parâmetro `enable_backups` ("Enable weekly backup schedule") só existe em `vps_virtual-machines_setup`, no momento do provisionamento. Como o agendamento é **semanal** e a VPS foi criada em 26/12, a lista vazia é compatível com duas hipóteses: agendamento desativado, ou ativado sem que a primeira execução tenha ocorrido. **Só é possível distinguir as duas no hPanel.** O que está estabelecido é que, hoje, não há backup algum para restaurar.
- **Evidência.** `vps_backups_list` → `{"data":[],"meta":{"total":0}}`. `vps_snapshots_get` → `HTTP 404: "Virtual machine does not have a snapshot"` (um snapshot foi criado na Etapa 0 em 29/12/2026 02:53 UTC, id `539741`, **mas ele expira em 24 h**: `expires_at` `2026-12-30T02:53:07Z`, `restore_time` 1800 s — serve como ponto de retorno para uma janela de mudança, **não como backup**). `deploy-approved.sh` grava em `BACKUPS=$BASE/backups/releases`, com `BASE=/srv/vinkulo-migracao`, o mesmo volume de `DATA`. Produção já contém dados reais: `/comunidades` lista "Jerusalém" e "Santa fé".
- **Impacto.** Perda irreversível de todos os dados de todas as comunidades diante de falha de disco, exclusão acidental, comprometimento do servidor ou corrupção do SQLite. Uma cópia no mesmo disco não protege contra nenhuma dessas hipóteses. Viola diretamente a regra obrigatória "Preserve todos os dados reais do sistema".
- **Solução.** (a) Conferir no hPanel se o agendamento semanal de backup está ativo e, se não estiver, ativá-lo — incluído no plano, **sem custo adicional**; a API não permite fazer isso. (b) Criar um snapshot antes de cada janela de mudança, lembrando que ele **expira em 24 h e é sobrescrito a cada novo snapshot** — é rede de segurança para a janela, não backup. (c) Implantar um `systemd timer` diário que gere cópia consistente do diretório de dados (com a aplicação parada, ou via `VACUUM INTO` com ela no ar), cifre com `age` ou `gpg`, e envie para fora da VPS — Backblaze B2 (10 GB grátis), Cloudflare R2 (10 GB grátis) ou Google Drive via `rclone`. (d) Reter 7 diárias + 4 semanais + 3 mensais. (e) **Executar uma restauração real em servidor descartável e documentar o resultado.**
- **Critério de validação.** `vps_backups_list` retorna pelo menos uma entrada; existe snapshot; a cópia diária aparece no destino externo com hash conferido; e um relatório datado registra uma restauração bem-sucedida, com contagem de usuários, comunidades e objetos **igual** à origem.

---

#### P0-2 · Compressão desativada para CSS e JavaScript

- **Causa.** O Nginx está com `gzip on` sem `gzip_types`, então aplica o padrão de fábrica — somente `text/html`. **Confirmado na configuração em 29/12** (`nginx -T`): a única diretiva de compressão em todo o arquivo é `46: gzip on;`. Não há `gzip_types`, `gzip_vary`, `gzip_comp_level` nem `brotli`.
- **Evidência.** Medido em produção: `/assets/index-DeUgBMA7.css` devolve **1.400.450 bytes** com e sem `Accept-Encoding`, sem cabeçalho `Content-Encoding`. Idem para `LandingPageExperience-CXi5CZlG.js` (176.022 B), `/sw.js` (9.536 B) e `/manifest.webmanifest` (639 B). O HTML, em contraste, cai de 56.193 para 14.991 B com `gzip`. Primeira visita medida recurso a recurso: **2.087 KB**, dos quais 1.890 KB são CSS+JS crus.
- **Impacto.** Em 4G mediano (~1,5 Mbps efetivos), são vários segundos só de transferência antes do primeiro pixel, porque o CSS bloqueia a renderização. Afeta todos os usuários, com peso maior exatamente no público de celular intermediário e conexão lenta que o pedido destaca. Consome banda do servidor e do usuário sem necessidade.
- **Solução.** No bloco `http` do Nginx:
  ```nginx
  gzip on;
  gzip_vary on;
  gzip_comp_level 6;
  gzip_min_length 1024;
  gzip_proxied any;
  gzip_types text/plain text/css text/javascript application/javascript
             application/json application/manifest+json application/xml
             image/svg+xml application/wasm;
  ```
  `gzip_vary on` é indispensável: a resposta da aplicação define `Vary` sem `Accept-Encoding`, e sem isso qualquer cache intermediário futuro serviria corpo comprimido a cliente que não o pediu. Opcionalmente, compilar `ngx_brotli` para mais ~20%.
- **Critério de validação.** `curl -sS -o /dev/null -D- --compressed https://vinkulo.tech/assets/index-DeUgBMA7.css` devolve `content-encoding: gzip` e `vary` contendo `Accept-Encoding`; o `size_download` comprimido cai abaixo de 200 KB; a soma da primeira visita fica abaixo de 700 KB.

---

#### P0-3 · O proprietário não consegue recuperar a própria senha

- **Causa.** Não existe envio de e-mail no projeto — nenhuma biblioteca ou serviço de SMTP/API de e-mail em todo o código. A recuperação entrega o link como notificação interna a usuários com papel `PASTOR` ou `ADMIN_COMUNIDADE` nas comunidades do solicitante. O proprietário global não tem vínculo real em `usuario_comunidades` (recebe um vínculo *sintético* em memória, `900000000 + c.id`, que não existe no banco).
- **Evidência.** `app/api/auth/esqueci-senha/route.ts` consulta `usuario_comunidades` com `gestao.papel IN ('PASTOR','ADMIN_COMUNIDADE')` e notifica apenas esses. `app/lib/tenant.ts:listTenantMemberships` mostra que o vínculo do proprietário é derivado por `COALESCE(uc.id, 900000000 + c.id)`, não persistido. `bootstrap-fresh.mjs` cria a instalação com `count(db,'comunidades') !== 0 ⇒ erro` — ou seja, o proprietário nasce sem nenhuma comunidade. Busca por `nodemailer|sendgrid|mailgun|resend|smtp|postmark|ses`: nenhum resultado em `app/`, `deploy/` ou `scripts/`.
- **Impacto.** Perder a senha do proprietário significa perder o acesso à Área do Proprietário — aprovação de comunidades, auditoria, configurações globais, otimizador. A única saída é manipular o banco por SSH. Pior: a tela responde *"a liderança responsável receberá um link seguro"*, afirmando um envio que não ocorreu. É um erro silencioso que atinge também qualquer membro sem gestor elegível na comunidade.
- **Solução.** Em duas frentes.
  (a) **Imediato, sem custo:** documentar e testar um procedimento de recuperação do proprietário via SSH (um comando `node` que abre o `db.sqlite`, aplica PBKDF2 com o mesmo formato e atualiza `senha_hash`/`senha_salt`, invalidando as sessões). Guardar a senha atual do proprietário num gerenciador de senhas com cópia de segurança offline.
  (b) **Correção adequada:** adicionar entrega por e-mail. O domínio já está na Hostinger e **o plano inclui contas de e-mail**; `mail_api-tokens_create` emite token para a Mail API. Alternativas gratuitas: Resend (3.000/mês) ou Brevo (300/dia). Com e-mail disponível, enviar o link de redefinição ao próprio titular e usar a notificação à liderança apenas como via secundária.
  (c) Corrigir a mensagem: quando nenhum destinatário for encontrado, **não afirmar que foi enviado**; registrar o caso em auditoria.
- **Critério de validação.** Um teste de recuperação ponta a ponta, com a conta do proprietário, entrega o link ao titular e permite redefinir a senha sem intervenção manual. Enquanto a letra (b) não existir, há um procedimento escrito, datado e **testado** de recuperação por SSH.

---

### P1 — Alta prioridade

---

#### P1-1 · O certificado TLS não cobre `www.vinkulo.tech`

- **Causa.** Certificado emitido apenas para o nome base; o DNS publica `www` como CNAME.
- **Evidência.** `X509v3 Subject Alternative Name: DNS:vinkulo.tech` — SAN única. Zona DNS: `www CNAME vinkulo.tech.` com TTL 300.
- **Impacto.** Quem digitar `www.vinkulo.tech` recebe aviso de certificado inválido do navegador. Para uma plataforma comercial que depende de confiança, é um dos piores primeiros contatos possíveis.
- **Solução.** Reemitir incluindo o nome: `certbot --nginx -d vinkulo.tech -d www.vinkulo.tech`, e configurar redirecionamento 301 de `www` para o domínio canônico (a aplicação exige `Host == VINKULO_PUBLIC_ORIGIN`, então `www` precisa redirecionar, não fazer proxy).
- **Critério de validação.** `curl -I https://www.vinkulo.tech/` responde `301` para `https://vinkulo.tech/` sem erro de TLS; o SAN do certificado lista os dois nomes.

---

#### P1-2 · Renovação automática do certificado não comprovada

- **Situação em 29/12: resolvido.** `systemctl list-timers` mostra `certbot.timer` **ativo**, última execução 28/12 14:59 UTC e próxima 29/12 07:34 UTC, acionando `certbot.service`. A renovação automática está agendada e rodando. Resta apenas confirmar, na primeira renovação real, que o *deploy hook* recarrega o Nginx. O restante deste item fica como registro do que se verificou.
- **Causa original.** Não foi possível inspecionar `certbot.timer`/`certbot.service` sem SSH.
- **Evidência.** Certificado válido de 27/12/2026 a **27/03/2027** (Let's Encrypt, 90 dias), emitido no dia do provisionamento. Nenhuma ação de renovação registrada em `vps_actions_list`.
- **Impacto.** Se a renovação não estiver agendada, **o site fica inacessível em 27/03/2027** com erro de certificado expirado, sem aviso prévio.
- **Solução.** Confirmar `systemctl list-timers | grep certbot` e executar `certbot renew --dry-run`. Garantir que o *deploy hook* recarregue o Nginx. Acrescentar o vencimento do certificado ao monitoramento externo (P1-5).
- **Critério de validação.** `certbot renew --dry-run` conclui com sucesso; `systemctl list-timers` mostra o timer ativo com próxima execução; o monitor externo alerta com 20 dias de antecedência.

---

#### P1-3 · Domínio sem SPF, DKIM e DMARC, com MX apontado para a própria VPS

- **Causa.** Foi criado um registro `MX 10 vinkulo.tech.` sem que exista servidor de e-mail na VPS. A simples existência de um MX faz a Hostinger **remover os registros anti-spoofing padrão** (MX nulo e SPF/DMARC de rejeição) que ela mantém em domínios sem e-mail real.
- **Evidência.** Zona DNS de `vinkulo.tech`: `@ MX 10 vinkulo.tech.`, e **nenhum registro TXT** na zona inteira — sem SPF, sem DKIM, sem DMARC. O MX aponta para `189.12.127.160`, onde roda apenas um contêiner ouvindo em `127.0.0.1:4175`.
- **Impacto.** Duplo. **Segurança:** qualquer pessoa pode enviar e-mail que se apresente como `@vinkulo.tech` e passar nos filtros, montando phishing contra pastores, líderes e membros — e pedindo exatamente as credenciais da plataforma. **Funcional:** nenhum e-mail enviado para `@vinkulo.tech` chega a lugar algum; mensagens para `contato@vinkulo.tech` desaparecem.
- **Solução.** Decidir primeiro se o domínio terá e-mail.
  - **Sem e-mail:** remover o MX e publicar `@ TXT "v=spf1 -all"` e `_dmarc TXT "v=DMARC1; p=reject; rua=mailto:<endereço>"`.
  - **Com e-mail:** criar as contas na Hostinger (incluído no plano) e publicar o MX, o SPF e o DKIM que ela indicar, mais o DMARC em `p=none` evoluindo para `p=reject`.
  Em qualquer caso, essa decisão interage com P0-3: se houver e-mail, a recuperação de senha pode usá-lo.
- **Critério de validação.** `dig TXT vinkulo.tech` e `dig TXT _dmarc.vinkulo.tech` retornam as políticas; um teste em `mail-tester.com` ou `dmarcian` pontua sem falha de SPF/DMARC; se houver e-mail, uma mensagem de teste é entregue na caixa.

---

#### P1-4 · Crescimento ilimitado do disco: ~5,7 GB por release

- **Causa.** `deploy-approved.sh` cria, a cada release e sem remover nada: uma imagem `vinkulo:release-<sha16>`, uma tag permanente `vinkulo:rollback-<sha16>` (que impede a coleta das camadas antigas) e um diretório de backup com `data.tar`. Não há `docker image prune`, nem remoção de tags antigas, nem rotação de backups. A imagem é grande por construção: `node:24-bookworm` (não `-slim`), `COPY . .` do repositório inteiro, `npm ci` **com** devDependencies.
- **Causa real, medida em 29/12.** O `docker system df` mostra que o maior consumidor **não são as imagens de rollback, e sim o cache de build**:

```
TYPE           TOTAL   ACTIVE   SIZE      RECLAIMABLE
Images             8        2   15.6GB    7.783GB (49%)
Containers         3        3   22.81MB   0B
Local Volumes      0        0   0B        0B
Build Cache       54        0   20.52GB   6.136GB
```

  São **20,52 GB de cache de build com zero entradas ativas**, mais 7,78 GB de imagens recuperáveis. `/var/lib` ocupa 30 GB dos 34 GB usados; `/srv/vinkulo-migracao` são só 2,5 GB. Ou seja: **cerca de 14 GB são recuperáveis de imediato** com `docker system prune -f` e `docker builder prune`, e perto de 27 GB se o cache for descartado por inteiro (`docker builder prune -a`). Isso reposiciona o item: o problema não é guardar imagens de rollback, que têm função, e sim **nunca descartar o cache de build** — consequência direta de construir na própria VPS (P2-17).
- **Evidência do crescimento.** Métricas horárias correlacionadas com as tags: 27/12 22h = 19,30 GB → 23h = **26,13 GB** (+6,83); 28/12 12h = **32,96 GB** (+6,83); 28/12 17h = **36,36 GB** (+3,40). Medido localmente no mesmo commit: `node_modules` = 1.016 MB, `dist` = 58 MB, árvore de fontes = 293 MB. Disco: 36,36 GB de 100 GiB (~34%) após 4 releases em 2 dias.
- **Impacto, revisado em 29/12.** Após a limpeza do cache (34 GB → 19 GB), o prazo deixou de ser curto. O mecanismo, porém, segue intacto: sem poda automática, o cache volta a crescer a cada build. Antes da limpeza restavam ~12 releases. Ao esgotar, a trava de espaço do script (`available > required*2 + 1 GiB`) faz o deploy **falhar com segurança** — o que evita corrupção, mas significa que **o pipeline de publicação para de funcionar** sem aviso. Se o disco encher por outra via, as escritas do SQLite falham e a aplicação quebra.
- **Solução.** (a) Ao final do `finish()` bem-sucedido, remover tags de rollback com mais de N releases e rodar `docker image prune -f`. (b) Rotacionar `$BACKUPS` mantendo as 3 mais recentes. (c) Converter o `Dockerfile` para multi-stage, com `node:24-bookworm-slim` no estágio final e apenas `dist/`, `drizzle/`, `deploy/hostinger/`, `public/` e as dependências de produção — ver P1-10 antes, por causa do `sharp`. (d) Configurar `logging.options.max-size`/`max-file` no Compose. (e) Monitorar o disco (P1-5).
- **Critério de validação.** Depois de três releases consecutivos, `df -h /` mostra o uso **estável**, sem crescimento líquido; `docker images` lista no máximo 3 tags de rollback; `$BACKUPS` tem no máximo 3 diretórios.

---

#### P1-5 · Nenhuma observabilidade: erros engolidos, zero monitoramento

- **Causa.** O tratamento de erros descarta sistematicamente a causa, e não há nenhuma ferramenta de log, métrica ou alerta.
- **Evidência.** Em `production.mjs`: `main().catch(() => { console.error('Production startup blocked: ...'); process.exitCode = 1; })` — **a exceção real é descartada**. Em `http-server.mjs`: `catch(e){ if(!res.destroyed) fail(res, e.status===413?413:500); }` — nenhum log, nenhuma pilha. Tarefas de fundo: `console.error('Background task failed')` e `console.error('Scheduled task failed')`, sem o erro. Em `worker/index.ts`, dezenas de `.catch(() => undefined)`. Busca por `sentry|datadog|newrelic|bugsnag|rollbar|opentelemetry|prometheus|uptimerobot|healthchecks.io` em `app/`, `deploy/`, `scripts/`, `worker/`: nenhum resultado. O projeto Docker acumulou **uma única linha** de log em dois dias.
- **Impacto.** Um erro 500 em produção é indiagnosticável: não há mensagem, pilha, rota, nem horário. Uma queda não gera alerta — o proprietário só descobre quando um usuário avisa. Um travamento do `scheduled()` passa despercebido indefinidamente. Para a LGPD, não há registro das operações de tratamento (art. 37) nem como detectar incidente (art. 48).
- **Solução.** Em três camadas, todas com opção gratuita.
  (a) **Logs estruturados:** registrar método, rota, status, duração e um identificador de requisição em `http-server.mjs`, **sem dados pessoais**; preservar `error.stack` nos `catch` de `production.mjs` e das tarefas de fundo. Escrever em stdout e deixar o Docker rotacionar (P1-4d).
  (b) **Rastreio de erros:** Sentry tem plano gratuito (5k eventos/mês) e SDK para Node; `GlitchTip` é alternativa auto-hospedada. Capturar as exceções que hoje morrem no `catch`.
  (c) **Disponibilidade externa:** UptimeRobot (50 monitores grátis) ou Better Stack contra `https://vinkulo.tech/__health` a cada 5 min, com alerta por e-mail/Telegram, além de monitor do vencimento do certificado e alerta de disco acima de 80%.
- **Critério de validação.** Um erro provocado deliberadamente em ambiente de teste aparece no rastreador com pilha e rota; derrubar o contêiner em teste dispara alerta em até 10 min; `docker logs` mostra uma linha por requisição com duração.

---

#### P1-6 · `notificacoes_sistema` e `auditoria_piloto` sem nenhum índice

- **Causa.** As duas tabelas foram criadas sem índice algum, inclusive sem índice em `comunidade_id` e `usuario_id`, e são consultadas em caminhos de alta frequência.
- **Evidência.** Varredura do esquema reconstruído das 102 migrações:
  ```
  ### auditoria_piloto        (nenhum índice)
  ### notificacoes_sistema    (nenhum índice)
  ```
  `EXPLAIN QUERY PLAN` sobre as consultas reais:
  ```
  -- contador de não lidas, em todo carregamento da Central (community-central-data.ts:78)
  SCAN n
  CORRELATED SCALAR SUBQUERY 1
  -- auditoria por comunidade (Área do Proprietário)
  SCAN auditoria_piloto
  -- limpeza de sessões, em TODO login (local-auth.ts:createSession)
  SCAN sessoes
  ```
  Ao todo, **17 tabelas** com `comunidade_id` não têm índice encabeçado por essa coluna.
- **Impacto — com a dimensão real medida em 29/12.** O banco tem hoje **3 usuários, 2 comunidades, 3 vínculos, 3 sessões, 0 notificações e 21 registros de auditoria**, num `db.sqlite` de 1,6 MB. Nessa escala a varredura é instantânea e **o impacto prático hoje é nulo** — registro isso com clareza, porque a redação anterior sugeria um problema corrente. O item continua válido como risco de crescimento, e é o primeiro que aparece, amplificado pela arquitetura: na Hostinger o banco é `node:sqlite` `DatabaseSync`, **síncrono**, numa única conexão em um único processo. Cada varredura **bloqueia o event loop**, ou seja, trava **todas** as requisições concorrentes, não apenas a que a causou. E `notificacoes_sistema` só tem retenção para `area='CHAT'` e para o compartilhamento de visitantes — as demais áreas crescem para sempre. É o gargalo que vai aparecer primeiro conforme as comunidades crescerem.
- **Solução.** Nova migração (`0099_indices_quentes.sql`):
  ```sql
  CREATE INDEX IF NOT EXISTS notificacoes_sistema_usuario_comunidade_idx
    ON notificacoes_sistema (usuario_id, comunidade_id, area, id);
  CREATE INDEX IF NOT EXISTS notificacoes_sistema_comunidade_criado_idx
    ON notificacoes_sistema (comunidade_id, criado_em);
  CREATE INDEX IF NOT EXISTS auditoria_piloto_comunidade_criado_idx
    ON auditoria_piloto (comunidade_id, criado_em);
  CREATE INDEX IF NOT EXISTS auditoria_piloto_usuario_evento_idx
    ON auditoria_piloto (usuario_id, evento, criado_em);
  CREATE INDEX IF NOT EXISTS auditoria_piloto_criado_idx
    ON auditoria_piloto (criado_em);
  CREATE INDEX IF NOT EXISTS sessoes_expira_idx ON sessoes (expira_em);
  ```
  Trocar `WHERE datetime(expira_em) <= CURRENT_TIMESTAMP` por `WHERE expira_em <= CURRENT_TIMESTAMP` (a coluna guarda ISO-8601, que é comparável como texto), senão o índice de `sessoes` não é usado. Definir retenção para as demais áreas de `notificacoes_sistema` no otimizador. **Atenção:** uma migração nova aciona a trava `MIGRATION_REVIEW_REQUIRED` do pipeline — é intencional e exige aprovação explícita, e por isso deve ser feita junto com P1-13.
- **Critério de validação.** `EXPLAIN QUERY PLAN` das três consultas passa de `SCAN` para `SEARCH ... USING INDEX`; `PRAGMA integrity_check` e `foreign_key_check` continuam `ok`; os 1.052 testes seguem passando; o TTFB da Central cai de forma mensurável.

---

#### P1-7 · Cache de assets com 1 hora e sem validador; CSS global de 1,37 MB

- **Causa.** Duas coisas distintas, com o mesmo efeito. (a) `static-assets.mjs` emite `public, max-age=3600` para `/assets/`, sem `ETag`, `Last-Modified` nem `immutable`, apesar de os nomes já conterem hash de conteúdo. (b) O build gera uma folha global de 1,37 MB.
- **Evidência.** Resposta real da fonte: `cache-control: public, max-age=3600`, sem `etag` nem `last-modified`. No código: `'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache'`. No build: `1.367,6 KB  dist/client/assets/index-DeUgBMA7.css`, contra 76,3 KB do segundo maior.
- **Impacto.** Todo visitante que volte após uma hora rebaixa os ~2 MB inteiros, e sem validador nem `304` é possível. O CSS único bloqueia a renderização em **todas** as páginas, não só na inicial.
- **Solução.** (a) `'public, max-age=31536000, immutable'` para `/assets/` (seguro: o hash está no nome) e `ETag`/`Last-Modified` com resposta `304` para os demais. (b) Investigar o CSS: conferir o `content` do Tailwind 4, procurar CSS morto, e dividir por rota — o build já produz `ParkingWorkspace-*.css` e `PilotDashboard-*.css` separados, então a divisão é possível; o que está no bundle global precisa ser auditado folha a folha.
- **Critério de validação.** A resposta de um asset com hash traz `max-age=31536000, immutable`; uma segunda visita no navegador mostra os assets servidos do cache sem requisição de rede; a folha global fica abaixo de 300 KB antes da compressão.

---

#### P1-8 · Sem HTTP/2, com 34 requisições e 23 fontes em preload

- **Causa.** O `listen` do Nginx está sem `http2`. E a aplicação emite cabeçalho `Link` com preload de **23** arquivos `woff2`.
- **Evidência.** `ALPN: curl offers h2,http/1.1` → `ALPN: server accepted http/1.1`. Cabeçalho `link:` da resposta real contendo 23 entradas `rel=preload; as=font` (Instrument Sans, Bricolage Grotesque, IBM Plex Mono). Página inicial: **34 arquivos** CSS+JS, 181 KB de fontes.
- **Impacto.** Em HTTP/1.1 o navegador fica preso a ~6 conexões paralelas por origem; 57 recursos entram em fila. Os 23 preloads pioram: promovem todas as fontes a prioridade alta, competindo com o CSS e o JS críticos exatamente na janela do LCP.
- **Solução.** (a) `listen 443 ssl; http2 on;` (sintaxe do Nginx ≥ 1.25). (b) Reduzir o preload a 2–4 arquivos efetivamente usados acima da dobra, deixando o resto com `font-display: swap`; a geração está em `build/font-asset-urls.ts`. (c) Avaliar reduzir de três famílias para duas.
- **Critério de validação.** `curl -I --http2 https://vinkulo.tech/` responde `HTTP/2 200`; o cabeçalho `link` traz no máximo 4 preloads de fonte; o LCP medido no Lighthouse móvel melhora em relação à linha de base.

---

#### P1-9 · Imagem de produção com devDependencies, incluindo `vite` com falha crítica

- **Causa.** O `Dockerfile` roda `npm run install:ci` (que faz `npm ci` **completo**) e não remove nada depois. Não há multi-stage. Resultado: `vite`, `wrangler`, `eslint`, `@cloudflare/vite-plugin` e todo o ferramental de build vão para a imagem que roda em produção.
- **Evidência.** `npm audit` na árvore completa: **1 vulnerabilidade crítica** — `vite` 8.3.5, faixa afetada `>=8.3.0 <8.3.7`, [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7), *"Vite: Network-exposed development server permits remote code execution"*; correção em **8.4.6**, `isSemVerMajor: false`. Com `--omit=dev`: **0 vulnerabilidades**. O `Dockerfile` não tem `--omit=dev` nem `npm prune`. E `vite.config.ts` define `server.host: "0.0.0.0"`.
- **Impacto.** O runtime de produção (`production.mjs`) não inicia o servidor de desenvolvimento, então **não é explorável como está** — registro isso com clareza. Mas a imagem carrega o binário vulnerável, e `vite.config.ts` já está configurado para escutar em todas as interfaces: basta alguém executar `npm run dev` na VPS para abrir um RCE acessível pela rede. Somado a isso, ~1 GB de ferramental desnecessário por imagem (P1-4) e superfície de ataque ampliada em caso de execução de comando no contêiner.
- **Solução.** Atualizar `vite` para ≥ 8.4.6 (atualização menor) **e** converter o `Dockerfile` para multi-stage, instalando apenas dependências de produção no estágio final. **Leia P1-10 antes de fazer isso** — remover as devDependencies, do jeito que está hoje, derruba a produção.
- **Critério de validação.** `npm audit` na árvore completa não acusa severidade alta ou crítica; `docker run --rm <imagem> npm ls vite` não encontra `vite`; o tamanho da imagem cai de forma mensurável; a aplicação sobe e `/__health` responde `ok`.

---

#### P1-10 · `sharp` não é dependência declarada — e a produção depende dela na partida

- **Causa.** `deploy/hostinger/production.mjs` faz `const sharp = (await import('sharp')).default;` no caminho de inicialização. Mas `sharp` **não** está em `dependencies` nem em `devDependencies` — aparece apenas em `overrides` (fixando a versão 0.35.5). Ela só existe no `node_modules` como dependência **transitiva**, e uma das cadeias passa por uma **devDependency**.
- **Evidência.**
  ```
  deps: false | devDeps: false | overrides: 0.35.5
  resolve ok: 0.35.5
  adote-gestao@0.1.0
  +-- @cloudflare/vite-plugin@1.72.1     <-- devDependency
  |  `-- miniflare@5.20261201.0-beta
  |     `-- sharp@0.35.5 deduped
  +-- next@16.5.1
  |  `-- sharp@0.35.5 overridden
  `-- vinext@0.0.50 overridden
     `-- @vercel/og@1.0.3 overridden
  ```
- **Impacto.** É uma armadilha de sequência. A correção óbvia de P1-9 — trocar `npm ci` por `npm ci --omit=dev` — **remove uma das cadeias que trazem `sharp`** e pode fazer `production.mjs` falhar logo no `import`, derrubando a produção no deploy seguinte. Mesmo sem mexer em nada, qualquer atualização de `next` ou `vinext` que deixe de depender de `sharp` produz o mesmo efeito, sem nenhum aviso em tempo de build.
- **Solução.** Declarar `"sharp": "0.35.5"` em `dependencies` **antes** de qualquer mudança no `Dockerfile`, mantendo o `override`. Acrescentar ao pipeline uma verificação de partida que importe `sharp` e falhe explicitamente se ausente.
- **Critério de validação.** `npm ls sharp --omit=dev` resolve a partir de `dependencies`; uma imagem construída com `--omit=dev` sobe e responde `ok` em `/__health`; um teste cobre `import('sharp')`.

---

#### P1-11 · CSP com `script-src 'unsafe-inline'`

- **Causa.** A política em `worker/index.ts:withSecurityHeaders` inclui `'unsafe-inline'` em `script-src`, provavelmente por causa dos scripts inline que o framework injeta para hidratação RSC.
- **Evidência.** Cabeçalho real: `script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'`.
- **Impacto.** `'unsafe-inline'` anula a principal função da CSP: contra XSS refletido ou armazenado, o navegador deixa de bloquear a execução do script injetado. As demais diretivas continuam úteis (`object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `connect-src 'self'`), e não encontrei XSS no código, mas esta é a camada que protegeria contra o XSS que ninguém achou ainda.
- **Solução.** Migrar para CSP com nonce: gerar um nonce por requisição, aplicá-lo nos scripts inline do framework e usar `script-src 'self' 'nonce-<valor>' 'strict-dynamic'`. Exige verificar o suporte do `vinext` à injeção de nonce; se não houver, abrir questão no projeto upstream e, enquanto isso, manter `style-src 'unsafe-inline'` (risco bem menor) e priorizar a remoção em `script-src`.
- **Critério de validação.** O cabeçalho de resposta não contém `'unsafe-inline'` em `script-src`; a aplicação carrega e hidrata sem violações de CSP no console; os testes passam.

---

#### P1-12 · O link de redefinição de senha é entregue à liderança da comunidade

- **Causa.** Sem canal de e-mail (P0-3), a recuperação foi desenhada como repasse humano: o link com o token vai para `PASTOR` e `ADMIN_COMUNIDADE` da comunidade do solicitante, para que o encaminhem.
- **Evidência.** `esqueci-senha/route.ts` monta `resetPath = '/redefinir-senha?token=' + encodeURIComponent(token)` e chama `notifyUser(db, { userId: manager.id, ..., destination: resetPath })` para cada gestor. `local-auth.ts:consumeResetToken(token, password)` valida **apenas** o token (formato, não usado, não expirado) e define a nova senha — não pede senha atual, nem e-mail, nem confirmação do titular.
- **Impacto.** Quem tiver papel `PASTOR` ou `ADMIN_COMUNIDADE` pode solicitar a redefinição em nome de qualquer membro da sua comunidade (basta conhecer e-mail ou CPF, que a liderança normalmente conhece), receber o link e **assumir a conta do membro**, inclusive alterando a senha. Não há segundo fator nem aviso ao titular. Isso contraria a expectativa criada pelo README ("Autenticação, sessões, papéis e permissões validados no servidor") e, sob a LGPD, expõe a conta de um titular ao controle de outro usuário.
- **Solução.** (a) Com e-mail disponível (P0-3b), enviar o link **ao próprio titular** e reduzir a notificação à liderança a um aviso **sem token**. (b) Enquanto isso: registrar cada emissão e cada consumo em `auditoria_piloto` com o ator, notificar o titular quando sua senha for redefinida, e **documentar explicitamente** esse comportamento nas decisões do projeto e na política de privacidade, para que deixe de ser implícito.
- **Critério de validação.** O token de redefinição não aparece em nenhuma notificação destinada a terceiro; um teste cobre que a liderança recebe aviso sem token; a auditoria registra emissão e consumo com o ator.

---

#### P1-13 · `_journal.json` dessincronizado: 36 de 102 migrações ausentes

- **Causa.** As migrações passaram a ser escritas à mão em `drizzle/` sem atualizar o journal e os snapshots do `drizzle-kit`.
- **Evidência.** 102 arquivos `.sql` em `drizzle/` contra **66** entradas em `drizzle/meta/_journal.json`, cuja última é `0094_parking_scene`. Ausentes: `0051`–`0061`, `0068`–`0086` (parcial) e **`0095_calendar_management`, `0096_parking_report_closure`, `0097_cell_report_revisions`, `0098_report_schedules`**. Nenhuma entrada do journal ficou sem arquivo. Último snapshot: `0094_snapshot.json`.
- **Impacto.** Os **dados estão corretos** — `bootstrap-fresh.mjs` e os testes aplicam `readdir('drizzle').filter(/^\d{4}_.+\.sql$/).sort()`, ignorando o journal, e `bootstrap-fresh.mjs` ainda exige `migrations.length >= 100`. Não há migração pendente em produção. O risco é de **ferramenta**: `npm run db:generate` compara o esquema contra o snapshot `0094` e vai gerar SQL que **repete ou conflita** com tudo que veio depois, silenciosamente. É uma mina para o próximo trabalho de banco — inclusive para a migração de índices de P1-6.
- **Solução.** Reconciliar antes de gerar qualquer migração nova: reconstruir `_journal.json` e os snapshots `0095`–`0098` a partir do esquema real (aplicar os 102 arquivos num banco limpo e usar `drizzle-kit` para introspectar), ou abandonar o `drizzle-kit generate` e assumir migrações manuais de forma explícita, documentando a decisão e adicionando um teste que falhe se `drizzle/*.sql` e `_journal.json` divergirem. Resolver também os três prefixos duplicados (`0053`, `0060`, `0069`), que hoje só funcionam por sorte da ordenação lexicográfica.
- **Critério de validação.** Um teste verifica que todo `drizzle/*.sql` tem entrada correspondente no journal (ou que o journal foi formalmente abandonado); `npm run db:generate` num banco já migrado não produz nenhuma alteração.

---

### P2 — Média prioridade

Formato condensado: **Causa · Evidência · Impacto · Solução · Validação.**

---

#### P2-1 · Bloqueio de conta por tentativas está morto

**Causa.** As colunas `tentativas_login` e `bloqueado_ate` existem e são lidas, mas **nenhum caminho de código as incrementa** em falha de senha. · **Evidência.** `cpf-login.ts` zera `tentativas_login=0, bloqueado_ate=NULL` no sucesso; busca por `tentativas_login` em todo `app/` não encontra nenhum `UPDATE` que incremente. · **Impacto.** A defesa contra força bruta é só o `rateLimit` (8 tentativas por janela de 900 s, por IP e por CPF). É razoável, mas o bloqueio progressivo de conta — que o esquema promete — não existe, e um atacante distribuído por muitos IPs tem 8 tentativas por IP indefinidamente. · **Solução.** Incrementar `tentativas_login` a cada falha e definir `bloqueado_ate` com recuo exponencial a partir de 5 falhas; ou remover as colunas e documentar que a proteção é só por taxa. Qualquer das duas, mas não a ambiguidade atual. · **Validação.** Teste automatizado: 5 senhas erradas seguidas ⇒ 6ª tentativa recusada mesmo com senha correta, até expirar o bloqueio.

---

#### P2-2 · PBKDF2 com 100.000 iterações

**Causa.** `PASSWORD_ITERATIONS = 100_000` com SHA-256. · **Evidência.** `app/lib/local-auth.ts:30`. · **Impacto.** A recomendação atual do OWASP para PBKDF2-HMAC-SHA256 é 600.000 iterações; 100 k foi a recomendação de 2021. Com uma base vazada, a quebra offline fica ~6× mais barata do que deveria. Não é explorável remotamente — só importa se o banco vazar, que é justamente o cenário contra o qual essa defesa existe. · **Solução.** Rehash progressivo: aumentar para 600.000 e, no login bem-sucedido, se o registro tiver iterações antigas, regravar o hash com o novo custo. **Atenção:** `usuarios` guarda apenas `senha_hash` e `senha_salt` — a contagem de iterações é a constante `PASSWORD_ITERATIONS`, **não é armazenada por registro**. Um aumento direto da constante invalida todas as senhas existentes. O rehash progressivo exige antes registrar o custo por conta: uma coluna nova, ou um prefixo no próprio campo (por exemplo `pbkdf2$600000$<hash>`) com leitura compatível com o formato atual. Melhor ainda: migrar para `scrypt`, disponível em `node:crypto` sem dependência nova, usando o mesmo campo com prefixo de algoritmo. Medir o custo de CPU antes — o processo é único e o hash é síncrono do ponto de vista do event loop. · **Validação.** Um login com senha antiga continua funcionando e regrava o hash com o novo custo; o tempo de login permanece abaixo de 500 ms.

---

#### P2-3 · Rota de auto-login de prévia presente na imagem de produção

**Causa.** `app/api/auth/preview/route.ts` autentica automaticamente como o usuário de maior privilégio, protegida apenas por `isLoopbackPreview(request)`, que inspeciona `new URL(request.url).hostname`. · **Evidência.** **Verifiquei em produção:** `GET https://vinkulo.tech/api/auth/preview` → `403 {"error":"O acesso automático existe somente na prévia local."}`. A defesa real está em `deploy/hostinger/http-server.mjs`, que sempre reconstrói `new URL(req.url, origin)` com a origem pública, mais a exigência `req.headers.host === origin.host`. · **Impacto.** **Não explorável hoje** — registro isso com todas as letras. Mas é um escalonamento de privilégio completo separado da produção por uma única linha de outro arquivo. Qualquer refatoração do servidor HTTP, ou uma execução direta de `vinext` sem o invólucro, reabre o acesso. · **Solução.** Defesa em profundidade: envolver o corpo da rota em `if (process.env.NODE_ENV === 'production') return 404`, ou excluir o arquivo do build de produção. Acrescentar um teste que falhe se a rota responder algo diferente de 404/403 com `NODE_ENV=production`. · **Validação.** Com `NODE_ENV=production`, a rota responde sem autenticar, mesmo chamada diretamente em `127.0.0.1:4175`.

---

#### P2-4 · Imagens enviadas são servidas sem autenticação

**Causa.** `app/api/pilot/uploads/[...key]/route.ts` serve qualquer objeto cuja chave passe em `isSafeUploadKey`, sem verificar sessão. · **Evidência.** A rota não chama `sessionUser` nem `requireTenantPermission`; responde `Cache-Control: public, max-age=31536000, immutable`. As chaves vêm de `crypto.randomUUID()` (122 bits de entropia). · **Impacto.** É um modelo de URL-capacidade: quem tiver o link vê a imagem, inclusive de outra comunidade. A entropia torna a adivinhação inviável, mas o link vaza por `Referer`, histórico, compartilhamento de tela ou encaminhamento, e **não expira nem é revogável**. Para fotos de membros, visitantes e células, é um dado pessoal exposto por link permanente. · **Solução.** Exigir sessão e verificar que o objeto pertence a uma comunidade do usuário (o prefixo da chave já carrega propósito e proprietário, e `upload-key-policy.mjs` já sabe validá-los). Se o acesso público for mesmo necessário em algum fluxo, restringi-lo a esse propósito específico e documentar. · **Validação.** Uma requisição sem cookie a uma chave válida responde 401; uma requisição autenticada de outra comunidade responde 403; o usuário legítimo continua vendo a imagem.

---

#### P2-5 · Rate limiting custa três escritas síncronas por tentativa

**Causa.** `rateLimit()` faz, por chamada: `INSERT ... ON CONFLICT ... RETURNING` para a chave de IP, o mesmo para a chave de identificador, e ainda um `DELETE` de limpeza das janelas vencidas. · **Evidência.** `app/lib/access-security.ts`, função `rateLimit`. Em produção isso roda sobre `DatabaseSync` com `synchronous=FULL`. · **Impacto.** Três escritas com `fsync` bloqueando o event loop a cada tentativa de login, redefinição ou solicitação de acesso. Uma rajada de tentativas — exatamente o que o mecanismo existe para conter — degrada a aplicação inteira. O controle funciona, mas é o caminho mais caro possível. · **Solução.** Mover o `DELETE` de limpeza para o otimizador periódico, em vez de executá-lo a cada chamada; avaliar manter os contadores em memória com persistência periódica (aceitando reinício como reset, já que a janela é de 15 min); ou `PRAGMA synchronous=NORMAL` com WAL, que é seguro contra queda de processo e só arrisca a última transação em queda de energia. · **Validação.** Medir tentativas/segundo sustentadas antes e depois em ambiente de teste; o TTFB das demais rotas durante uma rajada deixa de degradar.

---

#### P2-6 · Contêiner sem limites de CPU, memória e PIDs

**Causa.** `docker-compose.yml` não define `mem_limit`, `cpus` nem `pids_limit`. · **Evidência.** Leitura do arquivo; o serviço tem `read_only`, `cap_drop: [ALL]`, `no-new-privileges` e `init: true` — ou seja, foi endurecido com cuidado, mas sem cotas de recurso. · **Impacto.** Um vazamento de memória ou laço infinito consome os 8 GB e os 2 vCPU da VPS inteira, derrubando também o Nginx e o acesso SSH, o que transforma um defeito de aplicação em uma queda total sem forma de intervir remotamente. · **Solução.** `mem_limit: 2g`, `mem_reservation: 512m`, `cpus: 1.5`, `pids_limit: 256`. Os números vêm da medição: o processo usa ~1,83 GB de RSS **incluindo o sistema**, então 2 GB para o contêiner é folgado. · **Validação.** `docker stats` mostra o limite aplicado; um teste de consumo em ambiente descartável mata o contêiner sem afetar o host; a aplicação opera normalmente dentro do limite.

---

#### P2-7 · Logs do Docker sem rotação

**Causa.** Sem `logging.options.max-size`/`max-file` no Compose; o driver padrão `json-file` cresce sem limite. · **Evidência.** Ausência no arquivo; o log do projeto já contém o build inteiro de 27/12. · **Impacto.** Hoje é inofensivo — a aplicação registra quase nada (P1-5), e o único log volumoso foi o do build. Mas assim que a instrumentação de P1-5 for adicionada, isso vira crescimento ilimitado no mesmo disco já pressionado por P1-4. **Corrigir junto com P1-5, não depois.** · **Solução.** `logging: { driver: json-file, options: { max-size: "10m", max-file: "5" } }`. · **Validação.** `docker inspect` mostra as opções; o arquivo de log para de crescer além de 50 MB.

---

#### P2-8 · Trabalho de manutenção no caminho da requisição, com contadores em memória

**Causa.** `worker/index.ts` dispara sete rotinas de manutenção via `ctx.waitUntil` durante requisições, controladas por variáveis de módulo (`nextOptimizerCheckAt`, `nextPurgeAt`, etc.). Uma delas, `purgeExpiredPrivateMessagesIfDue`, roda **a cada requisição**. · **Evidência.** Leitura de `worker/index.ts`; os contadores são `let` no escopo do módulo. · **Impacto.** Três consequências. (a) Os contadores zeram a cada reinício, então um contêiner que reinicie com frequência roda manutenção em excesso. (b) Se não houver tráfego, a manutenção não acontece — ela depende de visita. (c) A requisição que calha de disparar a tarefa paga o custo, com latência imprevisível para esse usuário. Em produção existe também um `setInterval` de 5 min em `production.mjs` chamando `scheduled()`, que cobre parte disso; a duplicação de caminhos torna o comportamento difícil de prever. · **Solução.** Consolidar a manutenção no `setInterval` de `production.mjs` (ou num timer dedicado), removendo o disparo pelo caminho da requisição; persistir o instante da última execução numa tabela em vez de memória. · **Validação.** Com tráfego zero por 30 min, o log mostra as rotinas tendo executado; nenhuma requisição dispara manutenção; o p99 de latência cai.

---

#### P2-9 · `scheduled()` sem tempo limite

**Causa.** `const timer = setInterval(async () => { if (running) return; running = true; try { await scheduled(); } finally { running = false; } }, 5*60*1000);` — a guarda `running` evita sobreposição, mas nada limita a duração. · **Evidência.** `deploy/hostinger/production.mjs`. · **Impacto.** Se `scheduled()` travar (uma chamada ao Google Drive sem timeout, por exemplo), `running` nunca volta a `false` e **todas as rotinas periódicas param para sempre**, silenciosamente: push, sincronização de visitantes, relatórios agendados, fechamento de estacionamento, otimizador. Sem observabilidade (P1-5), ninguém descobre. · **Solução.** `await Promise.race([scheduled(), timeout(120_000)])`, registrando quando o limite for atingido. Adicionar um indicador de "última execução bem-sucedida" ao `/__health` ou a uma rota interna. · **Validação.** Um teste com `scheduled()` artificialmente travado mostra o timer se recuperando no ciclo seguinte e registrando o estouro.

---

#### P2-10 · Cache Storage do Service Worker sem poda

**Causa.** `public/sw.js` grava em `vinkulo-static-v11` sem limite de entradas e sem remoção das mais antigas; a limpeza só ocorre quando a **versão** do cache muda. · **Evidência.** Leitura de `public/sw.js`. · **Impacto.** Em uso prolongado o cache cresce até o navegador decidir despejar, o que pode acontecer de forma abrupta e levar junto dados de IndexedDB em alguns navegadores. Em celular com pouco armazenamento, é a diferença entre o PWA funcionar e o sistema expulsá-lo. · **Solução.** Limitar o cache estático a N entradas com política LRU, ou restringi-lo a uma lista explícita de recursos. · **Validação.** Após navegação extensa, `navigator.storage.estimate()` mostra o uso estabilizado abaixo do teto definido.

---

#### P2-11 · Nenhuma integração contínua no repositório

**Causa.** `.github/workflows/` não existe. · **Evidência.** O diretório está ausente; os 1.052 testes só rodam localmente e dentro do `docker build`. · **Impacto.** Nada impede o envio de código quebrado para `hostinger-producao`. A rede de proteção existe (os testes no `Dockerfile` falham o build antes do deploy), mas ela atua **tarde**, consumindo CPU e disco da VPS para descobrir o que um CI gratuito descobriria em 2 minutos. · **Solução.** Um workflow em `push` e `pull_request` rodando `install:ci`, `typecheck`, `lint`, `node --test tests/*.test.mjs` e `build`. GitHub Actions é **gratuito e ilimitado em repositório público** (que é o caso). Acrescentar `npm audit --audit-level=high` e a verificação de sincronia do journal (P1-13). · **Validação.** Um PR com erro de tipo é barrado pelo CI antes de qualquer deploy.

---

#### P2-12 · `robots.txt` bloqueia todos os buscadores

**Causa.** `public/robots.txt` contém `User-agent: *` / `Disallow: /`. · **Evidência.** `GET https://vinkulo.tech/robots.txt` → `200`, com esse conteúdo; e `GET /sitemap.xml` → `200`, servindo um mapa que nenhum robô vai ler. · **Impacto.** A página inicial é uma landing comercial com planos e convite a contratar; nenhum buscador pode indexá-la. Se o bloqueio foi deliberado enquanto a plataforma estava em piloto, faz sentido; **mas o sitemap contradiz a intenção**, o que sugere que um dos dois foi esquecido. · **Solução.** Decidir: ou liberar a raiz e as páginas públicas (mantendo `Disallow:` para `/painel`, `/proprietario`, `/api`), ou remover o sitemap. · **Validação.** `robots.txt` e `sitemap.xml` expressam a mesma intenção; o Search Console confirma a indexação das páginas desejadas.

---

#### P2-13 · Caminho de cookie legado aceita token não assinado

**Causa.** `local-auth.ts` reconhece `LEGACY_SESSION_COOKIE = "adote_session"` e, nesse caminho, trata o valor como token bruto, sem a verificação HMAC exigida do cookie atual. · **Evidência.** Leitura de `app/lib/local-auth.ts`. · **Impacto.** Baixo na prática: o token ainda precisa existir em `sessoes` com hash correspondente, então não é forjável. Mas é um caminho de autenticação com menos verificações que o principal, mantido por compatibilidade com uma versão que a instalação atual (criada do zero em 27/12) nunca teve. · **Solução.** Remover o cookie legado, já que a instalação é nova e não há sessões antigas a preservar. Se houver dúvida, instrumentar primeiro para contar quantas sessões chegam por ele (deve ser zero). · **Validação.** A constante e seu caminho não existem mais no código; os testes passam; nenhum usuário é desconectado.

---

#### P2-14 · Cookie de sessão de prévia sem atributo `Secure`

**Causa.** `attachPreviewSessionCookie` define `adote_preview_session` com `HttpOnly`, `SameSite` e `Path`, mas **sem** `Secure`. · **Evidência.** `app/lib/local-auth.ts`. · **Impacto.** Limitado ao cenário de prévia local, onde não há HTTPS — por isso o atributo foi omitido. Mas combinado com P2-3 (a rota de prévia está na imagem de produção), um cookie de sessão sem `Secure` em código de produção é um defeito de higiene que deveria simplesmente não existir. · **Solução.** Resolver junto com P2-3: se a rota e o cookie não forem incluídos no build de produção, a questão desaparece. · **Validação.** Nenhum `Set-Cookie` emitido por código de produção carece de `Secure`.

---

#### P2-15 · `Vary` sem `Accept-Encoding`

**Causa.** A aplicação define `Vary: Cookie, Accept` (conforme a rota) e o Nginx não acrescenta `Vary: Accept-Encoding` porque `gzip_vary` não está ativo. · **Evidência.** Cabeçalhos reais das respostas; ausência de `gzip_vary on`. · **Impacto.** Hoje inofensivo, porque quase nada é comprimido (P0-2) e não há cache intermediário. Mas **torna-se um defeito de correção no instante em que P0-2 for corrigido**: um cache compartilhado poderia servir corpo gzip a um cliente que não o aceita. Por isso `gzip_vary on` está na solução de P0-2, e não isolado aqui. · **Solução.** Ativar `gzip_vary on` junto com `gzip_types`. · **Validação.** Toda resposta comprimida traz `Vary` contendo `Accept-Encoding`.

---

#### P2-16 · ~~`client_max_body_size` do Nginx acima do contrato~~ — **improcedente**

**Resolvido em 29/12 pela leitura da configuração real.** O Nginx define `client_max_body_size` **por `location`**: `8m` em quase todos e **`21m` na linha 261**, exatamente a rota `/api/storage/copies`, cujo limite na aplicação é 20 MB + 64 KB. O corpo de 9 MB que chegou à aplicação no teste não era divergência: era a configuração correta fazendo o seu trabalho. Mantenho o item no catálogo, marcado como improcedente, para não apagar o rastro de uma conclusão que a auditoria tirou com informação incompleta.

**Causa suposta (incorreta).** O modelo gerado por `bootstrap-fresh.mjs` define `client_max_body_size 8m`, e supus que a configuração em vigor fosse outra. · **Evidência.** `POST /api/storage/copies` com corpo de 9 MB **chegou à aplicação** (resposta `401` de autenticação, não `413` do Nginx). Ou seja, o Nginx em uso não é o modelo gerado, ou foi editado depois. · **Impacto.** A aplicação tem seus próprios limites (8 MB geral, 20 MB + 64 KB para `/api/storage/copies`), então não há risco de estouro de memória — o `http-server.mjs` corta o corpo. Mas o contrato documentado no README diverge da realidade, e um corpo grande atravessa o proxy antes de ser recusado, gastando banda e tempo. · **Solução.** Alinhar: definir `client_max_body_size 21m` (acomodando a rota de cópias) ou segmentar por `location`, e atualizar o README para refletir o que está em vigor. · **Validação.** Um `POST` de 25 MB recebe `413` do Nginx; um de 20 MB em `/api/storage/copies` é aceito; a documentação corresponde ao arquivo.

---

#### P2-17 · O build de ~2 GB roda na própria VPS de produção

**Causa.** `docker-compose.yml` constrói a partir de `https://github.com/da0602766-byte/V-nkulo.git#hostinger-producao` na própria máquina. · **Evidência.** Métricas de CPU: picos de 6,7% (de 2 vCPU) em 27/12 23h e 28/12 12h e 17h, coincidindo com as tags de release; disco subindo 6,83 GB por vez. · **Impacto.** Durante o build, a aplicação em produção divide CPU, memória e **I/O de disco** com `npm ci`, `vite build` e `node --test`. A CPU observada é baixa, então hoje não há degradação perceptível — mas o I/O concorre com o SQLite síncrono, e o custo real está no disco (P1-4). · **Solução.** Construir no GitHub Actions (gratuito em repositório público), publicar a imagem no GHCR e fazer a VPS apenas puxá-la. Isso resolve P2-17, reduz P1-4 e dá o CI de P2-11 — os três com o mesmo trabalho. · **Validação.** O deploy na VPS consiste em `docker pull` + `up`, sem etapa de build; o pico de CPU durante o release desaparece.

---

#### P2-19 · Atualizações de segurança pendentes e reinício do sistema pendente

**Causa.** O sistema operacional da VPS não recebeu manutenção desde o provisionamento. · **Evidência.** Banner do primeiro login por SSH, em 29/12/2026: `15 updates can be applied immediately. 1 of these updates is a standard security update.` e `*** System restart required ***`. Em 29/12 a atualização de segurança foi identificada: **`sudo` 1.9.17p2-1ubuntu3.4** (instalado: 1.9.17p2-1ubuntu3.3). `/var/run/reboot-required` presente. Kernel `7.0.0-48-generic`, Ubuntu 26.04.1 LTS. · **Impacto.** Uma correção de segurança do sistema está disponível e não aplicada. O reinício pendente indica que uma atualização já instalada (provavelmente de kernel ou biblioteca central) **só entra em vigor após reiniciar** — ou seja, mesmo o que foi corrigido pode ainda não estar em efeito. Nenhum dos dois é explorável por si só sem saber qual é o pacote, mas é dívida de manutenção que cresce. · **Solução.** Aplicar as atualizações (`apt update && apt upgrade`) numa janela de baixo movimento, com snapshot imediatamente antes, e reiniciar. O contêiner tem `restart: unless-stopped`, então sobe sozinho; mesmo assim, confirmar `/__health` depois. Avaliar `unattended-upgrades` apenas para as de segurança, para que isso não volte a acumular. · **Validação.** `apt list --upgradable` vazio para segurança; `/var/run/reboot-required` ausente; `/__health` responde `ok` após o reinício.

---

#### P2-18 · Senha em texto claro repassada ao vínculo Supabase

**Causa.** `cpf-login.ts` chama `linkAuthAfterVerifiedLogin(user.id, user.email, senha)` com a senha **em texto claro**, para espelhar a credencial no Supabase quando a integração está ativa. · **Evidência.** Leitura de `app/lib/cpf-login.ts`; a função recebe `senha` diretamente do corpo da requisição. · **Impacto.** **Inerte na instalação atual** — a integração Supabase não está configurada em produção, então a função retorna cedo. Mas o desenho faz a senha em claro atravessar uma fronteira de rede para terceiro no momento do login, com risco de aparecer em log de erro, rastreio de exceção ou captura de rede. Se a integração for ativada, isso vira um problema sério. · **Solução.** Antes de habilitar Supabase, redesenhar o vínculo para não transportar a senha: usar fluxo de convite, OAuth, ou geração de credencial independente. Se for inevitável, exigir TLS verificado, proibir a senha em qualquer log e documentar a decisão. · **Validação.** Nenhum caminho de código passa `senha` para fora do processo; um teste garante que a credencial não aparece em log.

---

### P3 — Baixa prioridade

---

#### P3-1 · `/api/status` informa versão desatualizada

**Causa.** `version: "V4.5"` está escrito no código. · **Evidência.** `GET https://vinkulo.tech/api/status` → `{"pilot":true,"version":"V4.5",...}`, enquanto a produção roda o commit `5f0f0cc` (tag `vinkulo-prod-20261228-162612`). · **Impacto.** Diagnóstico confuso: não dá para saber pela API qual versão está no ar. · **Solução.** Injetar o SHA do commit no build (`VINKULO_BUILD_SHA`) e devolvê-lo. · **Validação.** `/api/status` devolve o SHA correspondente à tag publicada.

---

#### P3-2 · `/__health` exposto publicamente

**Causa.** O verificador de chave de proxy em `http-server.mjs` tem exceção explícita para `/__health`, de propósito, para o healthcheck do Docker. · **Evidência.** `GET https://vinkulo.tech/__health` → `200 ok`. · **Impacto.** Mínimo: devolve `ok` e nada mais, sem revelar versão, dependências ou estado interno. É também o que permite o monitoramento externo de P1-5 sem configuração adicional. Registro por completude, não como defeito. · **Solução.** Nenhuma ação necessária. Se um dia passar a expor detalhes (versão, estado da fila, última execução do `scheduled`), aí sim restringi-lo e criar uma rota pública mínima separada. · **Validação.** A resposta permanece sem informação sensível.

---

#### P3-3 · Manifesto PWA incompleto

**Causa.** `public/manifest.webmanifest` não declara ícone `maskable`, `screenshots` nem `shortcuts`. · **Evidência.** Leitura do arquivo: ícones só com `purpose: any`; sem as outras chaves; `orientation: portrait-primary`. · **Impacto.** No Android, um ícone sem variante `maskable` é recortado dentro da máscara adaptativa, podendo cortar bordas do logotipo. Sem `screenshots`, o Chrome usa o diálogo de instalação simples em vez do completo. Sem `shortcuts`, não há atalhos no menu de toque longo. · **Solução.** Acrescentar ícone 512×512 com `purpose: "maskable"` e zona de segurança de 80%, duas ou três `screenshots` com `form_factor: "narrow"`, e 2–4 `shortcuts` para Central, Escalas e Notificações. · **Validação.** O Lighthouse na categoria PWA não acusa ícone maskable ausente; o diálogo de instalação no Android mostra as capturas.

---

#### P3-4 · Sem registro CAA no DNS

**Causa.** A zona não declara `CAA`. · **Evidência.** `dns_records_list` de `vinkulo.tech`: registros A, AAAA, MX, CNAME e NS; nenhum CAA. · **Impacto.** Qualquer autoridade certificadora pode emitir certificado para o domínio. Com DNS na Hostinger e conta protegida, o risco é baixo, mas o CAA é uma linha. · **Solução.** `@ CAA 0 issue "letsencrypt.org"` e `@ CAA 0 iodef "mailto:<endereço>"`. · **Validação.** `dig CAA vinkulo.tech` retorna o registro; a renovação do certificado continua funcionando (testar com `certbot renew --dry-run` **depois** de publicar o CAA).

---

#### P3-5 · Sem Brotli

**Causa.** O Nginx não tem `ngx_brotli`. · **Evidência.** `content-encoding` nunca é `br`, mesmo com `Accept-Encoding: br` (verificado junto com P0-2). · **Impacto.** Brotli reduz ~15–20% a mais que gzip em texto. Secundário diante de P0-2, que é a diferença entre comprimir e não comprimir. · **Solução.** Instalar `libnginx-mod-http-brotli` (pacote no Ubuntu 26.04) e configurar `brotli on; brotli_types <mesma lista>;`. · **Validação.** Um cliente que anuncia `br` recebe `content-encoding: br`.

---

#### P3-6 · Prefixos de migração duplicados

**Causa.** Três pares compartilham prefixo: `0053`, `0060`, `0069`. · **Evidência.** Listagem de `drizzle/*.sql`. · **Impacto.** A ordenação lexicográfica dos nomes completos resolve de forma determinística, então funciona — mas por sorte, não por desenho. Um renomeio futuro pode inverter a ordem silenciosamente. · **Solução.** Resolver junto com P1-13: renumerar ou documentar formalmente a ordem. Não renomear isoladamente, para não invalidar o digest de migração do pipeline fora de um trabalho planejado de banco. · **Validação.** Todo arquivo em `drizzle/` tem prefixo único; o digest é recalculado e aprovado uma única vez.

---

#### P3-7 · HSTS sem `preload`

**Causa.** `Strict-Transport-Security: max-age=63072000; includeSubDomains` — sem `preload`. · **Evidência.** Cabeçalho real da resposta. · **Impacto.** A primeira visita de um navegador que nunca acessou o domínio ainda pode ser interceptada antes do redirecionamento para HTTPS. Com `max-age` de 2 anos e `includeSubDomains`, a proteção após a primeira visita já é forte. · **Solução.** Acrescentar `preload` e submeter em hstspreload.org — **mas só depois de P1-1**, porque o preload exige que todos os subdomínios sirvam HTTPS válido, e `www` hoje não serve. A inclusão é difícil de reverter. · **Validação.** O domínio aparece na lista de preload; `www` e raiz respondem HTTPS válido.

---

#### P3-8 · Sem `Cross-Origin-Embedder-Policy`

**Causa.** A resposta traz `COOP` e `CORP`, mas não `COEP`. · **Evidência.** Cabeçalhos reais. · **Impacto.** Sem COEP não há isolamento cruzado completo, o que impede `SharedArrayBuffer` e medição de alta resolução. A aplicação não usa nenhum dos dois. · **Solução.** Só vale se houver necessidade futura (WebAssembly com threads, por exemplo); ativar `COEP: require-corp` exige que todo recurso externo traga CORP, então demanda teste cuidadoso — inclusive das fontes. · **Validação.** `crossOriginIsolated === true` no console, com a aplicação funcionando por completo.

---

#### P3-9 · CSRF sem token sincronizador

**Causa.** A defesa é por cabeçalhos: `Sec-Fetch-Site` e `Origin`. · **Evidência.** Verificado em produção: `Origin: https://atacante.example` → `403`; `Sec-Fetch-Site: cross-site` → `403`; **sem nenhum dos dois** → `401` (chegou à verificação de credencial). · **Impacto.** Contra navegador, a defesa é sólida: navegadores modernos sempre enviam `Sec-Fetch-Site` e, em requisição cruzada com efeito colateral, `Origin`. O caminho sem cabeçalho só é alcançável por cliente que não seja navegador, que não carrega cookie de terceiro — logo, não é CSRF. Navegadores muito antigos sem `Sec-Fetch-*` ficariam de fora, mas eles também não suportam o cookie `__Host-` nem o resto da aplicação. · **Solução.** Nenhuma necessária. Se um dia for exigida conformidade formal, acrescentar token duplo. Registro aqui por completude da auditoria de CSRF. · **Validação.** A verificação em produção acima já serve como evidência.

---

#### P3-10 · Variáveis de pagamento declaradas e nunca injetadas

**Causa.** `db/runtime-env.ts` declara `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET`, mas a lista `required` de `production.mjs` não as inclui, e o filtro `required.filter(k => process.env[k])` **descarta silenciosamente** qualquer variável fora dela. · **Evidência.** `production.mjs`: `const required = ['AUTH_SECRET', ..., 'VAPID_SUBJECT']` — sem as de pagamento; `app/api/payments/webhook/route.ts` responde `503`. · **Impacto.** Nenhum hoje: o webhook é um stub intencional e não há cobrança ativa. Mas o filtro em allowlist é uma armadilha — definir a variável no ambiente **não a faz chegar à aplicação**, e não há aviso. Quem for ativar pagamentos vai perder tempo com isso. · **Solução.** Ao implementar pagamentos, acrescentar as variáveis à lista `required` (ou a uma lista `optional` explícita) e registrar um aviso quando uma variável conhecida estiver no ambiente mas fora da lista. · **Validação.** Uma variável definida no ambiente e declarada em `RuntimeBindings` chega a `getRuntimeEnv()`, ou a partida falha com mensagem clara.

---

#### P3-11 · Aviso de lint remanescente

**Causa.** Parâmetro não utilizado. · **Evidência.** `npm run lint` → 0 erros, 1 aviso: `tests/internal-motion.test.mjs:14:63 — 'e' is defined but never used (@typescript-eslint/no-unused-vars)`. · **Impacto.** Nenhum funcional. Mencionado para que o relatório de qualidade feche em zero. · **Solução.** Renomear para `_e` ou remover o parâmetro. · **Validação.** `npm run lint` termina com 0 erros e 0 avisos.

---

## 12. Arquivos e componentes afetados

Consolidação por arquivo, para orientar a correção. Nenhum destes foi modificado durante a auditoria.

| Arquivo / componente | Itens |
|---|---|
| Configuração do Nginx (fora do repositório, na VPS) | **P0-2**, P1-1, P1-8, P2-15, P2-16, P3-5 |
| Painel da Hostinger / DNS (fora do repositório) | **P0-1**, P1-2, P1-3, P3-4 |
| `app/api/auth/esqueci-senha/route.ts` | **P0-3**, P1-12 |
| `app/lib/local-auth.ts` | **P0-3**, P1-12, P2-2, P2-13, P2-14 |
| `deploy/hostinger/release/deploy-approved.sh` | P1-4 |
| `Dockerfile` | P1-4, P1-9, P1-10, P2-17 |
| `docker-compose.yml` | P1-4, P2-6, P2-7 |
| `deploy/hostinger/production.mjs` | P1-5, P1-10, P2-9, P3-10 |
| `deploy/hostinger/http-server.mjs` | P1-5, P2-3 |
| `drizzle/` + `drizzle/meta/_journal.json` | **P1-6**, P1-13, P3-6 |
| `app/lib/community-central-data.ts` | P1-6 (consulta de não lidas) |
| `deploy/hostinger/static-assets.mjs` | P1-7 |
| `build/font-asset-urls.ts` | P1-8 |
| `package.json` | P1-9, P1-10, P3-11 |
| `worker/index.ts` | P1-11 (CSP), P2-8 |
| `app/lib/cpf-login.ts` | P2-1, P2-18 |
| `app/lib/access-security.ts` | P2-5 |
| `app/api/auth/preview/route.ts` | P2-3, P2-14 |
| `app/api/pilot/uploads/[...key]/route.ts` | P2-4 |
| `public/sw.js` | P2-10 |
| `.github/workflows/` (inexistente) | P2-11, P2-17 |
| `public/robots.txt` / `sitemap.xml` | P2-12 |
| `public/manifest.webmanifest` | P3-3 |
| `app/api/status/route.ts` | P3-1 |
| Folha `dist/client/assets/index-*.css` (saída do build) | P1-7 |

---

## 13. Custos envolvidos

O pedido pede ferramentas gratuitas de preferência. Quase tudo cabe nisso.

### Sem custo adicional (já incluso ou plano gratuito)

| Item | Recurso | Observação |
|---|---|---|
| Backup automático da VPS | **Incluído no KVM 2** | Semanal; ativar/conferir no hPanel — a API não expõe o agendamento |
| Snapshot | **Incluído** | 1 por VPS, **expira em 24 h** e é sobrescrito; não substitui backup |
| Backup externo cifrado | Backblaze B2 (10 GB) ou Cloudflare R2 (10 GB) | A base atual cabe com folga |
| CI e build de imagem | GitHub Actions | **Ilimitado em repositório público** |
| Registro de imagens | GHCR | Gratuito para repositório público |
| Monitoramento de disponibilidade | UptimeRobot (50 monitores) | Intervalo de 5 min |
| Rastreio de erros | Sentry (5k eventos/mês) ou GlitchTip auto-hospedado | |
| Certificado TLS com `www` | Let's Encrypt | Já em uso |
| E-mail transacional | **Contas de e-mail inclusas no plano** + Mail API da Hostinger; ou Resend (3.000/mês) / Brevo (300/dia) | Resolve P0-3 e P1-12 |
| Firewall gerenciado | **Incluído na VPS** | `firewall_group_id` está nulo |
| Compressão, HTTP/2, cache, índices, limites de contêiner, CSP, rotação de logs | Configuração | Só trabalho |

### Com custo, apenas se escolhido

| Item | Faixa | Quando faz sentido |
|---|---|---|
| Upgrade de plano da VPS | KVM 4 ≈ 2× o KVM 2 | **Não recomendado agora.** CPU em 0,7%, memória em 21%. O problema é disco por falta de poda, não capacidade. Resolver P1-4 primeiro. |
| Disco adicional | conforme catálogo | Só se, depois da poda, o uso real justificar |
| Sentry pago | a partir de ~US$ 26/mês | Se o volume de eventos exceder o plano gratuito |
| Monitoramento de 1 min | ~US$ 7/mês | Se 5 min for lento demais para o negócio |
| Serviço gerenciado de PostgreSQL | varia | Só ao bater o teto de concorrência do SQLite (seção 9.1), não antes |

**Recomendação de custo:** todos os P0 e todos os P1 podem ser resolvidos **sem nenhum gasto adicional**. Não há justificativa técnica, nas medições atuais, para aumentar o plano.

---

## 14. Plano de correção por etapas

Cada etapa termina em estado consistente e verificável. **Nada aqui foi executado** — aguardo autorização.

> **Antes de qualquer etapa:** criar um snapshot da VPS e confirmar que o backup da Hostinger está ativo. É a Etapa 0 justamente porque todas as demais tocam produção.

---

### Etapa 0 — Rede de segurança (sem tocar na aplicação)

| # | Ação | Risco |
|---|---|---|
| 0.1 | Ativar o backup automático da VPS no painel | nenhum |
| 0.2 | Criar snapshot | nenhum |
| 0.3 | Configurar cópia diária cifrada para destino externo e **executar uma restauração de teste** | nenhum (só leitura da origem) |
| 0.4 | Configurar o firewall gerenciado (liberar 22, 80, 443) | **médio** — errar aqui tranca o SSH; fazer com sessão aberta e janela de reversão |
| 0.5 | Guardar a senha do proprietário em gerenciador com cópia offline; escrever e **testar** o procedimento de recuperação por SSH | nenhum |
| 0.6 | Configurar monitor externo em `/__health` + alerta de vencimento de certificado + alerta de disco >80% | nenhum |

**Resolve:** P0-1, parte de P0-3, parte de P1-5.
**Validação da etapa:** restauração de teste documentada com contagens conferidas; alerta disparando ao derrubar o serviço em teste.

---

### Etapa 1 — Nginx e TLS (reversível em segundos)

| # | Ação |
|---|---|
| 1.1 | `gzip_types` + `gzip_vary on` + `gzip_comp_level 6` + `gzip_min_length 1024` |
| 1.2 | `http2 on` |
| 1.3 | Reemitir certificado com `-d vinkulo.tech -d www.vinkulo.tech` e criar o 301 de `www` |
| 1.4 | `certbot renew --dry-run` e conferir `certbot.timer` |
| 1.5 | Alinhar `client_max_body_size` ao contrato |

**Resolve:** **P0-2**, P1-1, P1-2, P1-8a, P2-15, P2-16.
**Por que primeiro:** é a maior melhoria por unidade de esforço de toda a auditoria, e a reversão é `cp` do arquivo anterior + `nginx -s reload`.
**Validação:** `curl --compressed -D-` mostra `content-encoding: gzip` e `vary: Accept-Encoding`; `curl -I --http2` responde `HTTP/2`; `https://www.vinkulo.tech/` responde 301 sem erro de TLS; primeira visita abaixo de 700 KB.

---

### Etapa 2 — DNS e e-mail

| # | Ação |
|---|---|
| 2.1 | Decidir se o domínio terá e-mail |
| 2.2 | Publicar SPF, DKIM e DMARC (ou remover o MX e publicar `v=spf1 -all` + `p=reject`) |
| 2.3 | Publicar CAA |
| 2.4 | Se houver e-mail: criar as contas e emitir token da Mail API |

**Resolve:** P1-3, P3-4, e habilita a correção definitiva de P0-3/P1-12.
**Validação:** `dig TXT`/`dig CAA` retornam as políticas; teste de entrega bem-sucedido.

---

### Etapa 3 — Contenção de disco e pipeline

| # | Ação |
|---|---|
| 3.1 | Declarar `sharp` em `dependencies` — **antes de qualquer mudança no Dockerfile** (P1-10) |
| 3.2 | Atualizar `vite` para ≥ 8.4.6 |
| 3.3 | `Dockerfile` multi-stage com `node:24-bookworm-slim` fixado por digest e sem devDependencies |
| 3.4 | Poda de imagens e rotação de backups no `finish()` do `deploy-approved.sh` |
| 3.5 | `logging.options` + `mem_limit` + `cpus` + `pids_limit` no Compose |
| 3.6 | CI no GitHub Actions; build da imagem no CI, publicação no GHCR, VPS só com `pull` |

**Resolve:** P1-4, P1-9, P1-10, P2-6, P2-7, P2-11, P2-17.
**Cuidado:** 3.1 **precisa** preceder 3.3. Inverter a ordem derruba a produção no deploy seguinte.
**Validação:** três releases consecutivos com uso de disco estável; `npm audit` sem severidade alta; `/__health` responde `ok`; imagem sem `vite`.

---

### Etapa 4 — Banco de dados

| # | Ação |
|---|---|
| 4.1 | Reconciliar `_journal.json` e os snapshots (ou formalizar o abandono do `drizzle-kit generate`) + teste de consistência |
| 4.2 | Migração `0099` com os índices de P1-6 |
| 4.3 | Trocar `datetime(expira_em) <=` por `expira_em <=` na limpeza de sessões |
| 4.4 | Definir retenção para as demais áreas de `notificacoes_sistema` no otimizador |
| 4.5 | Avaliar `synchronous=NORMAL` sob WAL e mover a limpeza do `rateLimit` para o otimizador |

**Resolve:** P1-6, P1-13, P2-5, P3-6.
**Cuidado:** aciona a trava `MIGRATION_REVIEW_REQUIRED` — é intencional, e o digest só deve ser aprovado após revisão do SQL. Exige backup imediatamente antes (Etapa 0 já garante).
**Validação:** `EXPLAIN QUERY PLAN` passa a `SEARCH ... USING INDEX`; `integrity_check` e `foreign_key_check` em `ok`; 1.052 testes passando; **contagem de registros idêntica antes e depois**.

---

### Etapa 5 — Autenticação e recuperação

| # | Ação |
|---|---|
| 5.1 | Envio de e-mail para redefinição de senha, ao próprio titular |
| 5.2 | Notificação à liderança **sem token**; auditoria de emissão e consumo |
| 5.3 | Corrigir a mensagem quando não houver destinatário |
| 5.4 | Incrementar `tentativas_login` com recuo exponencial (ou remover as colunas) |
| 5.5 | PBKDF2 para 600 k com rehash progressivo, ou migrar para `scrypt` |
| 5.6 | Remover o cookie legado e a rota de prévia do build de produção |

**Resolve:** **P0-3**, P1-12, P2-1, P2-2, P2-3, P2-13, P2-14.
**Depende de:** Etapa 2 (canal de e-mail).
**Validação:** recuperação ponta a ponta pelo titular; token ausente de qualquer notificação a terceiro; 5 falhas bloqueiam; login antigo continua válido após o rehash.

---

### Etapa 6 — Observabilidade

| # | Ação |
|---|---|
| 6.1 | Log estruturado por requisição (método, rota, status, duração, id), **sem dados pessoais** |
| 6.2 | Preservar `error.stack` nos `catch` de `production.mjs`, `http-server.mjs` e tarefas de fundo |
| 6.3 | Rastreador de erros (Sentry/GlitchTip) |
| 6.4 | Tempo limite em `scheduled()` + indicador de última execução |
| 6.5 | Consolidar a manutenção fora do caminho da requisição, com estado persistido |

**Resolve:** P1-5, P2-8, P2-9.
**Depende de:** Etapa 3.5 (rotação de logs antes de gerar logs).
**Validação:** erro provocado aparece com pilha e rota; manutenção executa com tráfego zero; estouro de `scheduled()` é registrado e se recupera.

---

### Etapa 7 — Performance de frontend

| # | Ação |
|---|---|
| 7.1 | `max-age=31536000, immutable` para `/assets/`; `ETag`/`Last-Modified` para o resto |
| 7.2 | Reduzir os preloads de fonte de 23 para 2–4 |
| 7.3 | Investigar e dividir a folha global de 1,37 MB |
| 7.4 | Medir Core Web Vitals (Lighthouse móvel + CrUX quando houver dados) |
| 7.5 | Poda do Cache Storage do Service Worker |

**Resolve:** P1-7, P1-8b, P2-10.
**Validação:** segunda visita servida do cache sem rede; folha global abaixo de 300 KB; LCP móvel medido e registrado.

---

### Etapa 8 — Acabamento

CSP com nonce (P1-11), `/api/status` com SHA do build (P3-1), coerência entre `robots.txt` e `sitemap.xml` (P2-12), manifesto PWA (P3-3), Brotli (P3-5), HSTS `preload` (P3-7, só após P1-1), aviso de lint (P3-11), registro de operações de tratamento para a LGPD.

---

## 15. Testes necessários

Para cada etapa, antes de considerar concluída.

### Sempre (regressão)

```
npm run install:ci && npm run typecheck && npm run lint
node --test tests/*.test.mjs        # linha de base: 1052/1052
npm run build
npm audit --omit=dev                # linha de base: 0
```

### Integridade de dados — obrigatório antes e depois de cada etapa que toque o banco

Sobre uma **cópia** do banco, nunca na origem:

```sql
PRAGMA integrity_check;        -- esperado: ok
PRAGMA foreign_key_check;      -- esperado: nenhuma linha
SELECT count(*) FROM usuarios;
SELECT count(*) FROM comunidades;
SELECT count(*) FROM usuario_comunidades;
SELECT count(*) FROM sessoes;
```

As contagens **devem** ser idênticas antes e depois. Qualquer divergência não explicada interrompe a etapa e aciona o rollback.

### Por etapa

| Etapa | Testes específicos |
|---|---|
| 0 | Restauração completa em servidor descartável, com as contagens acima conferidas contra a origem. Teste do procedimento de recuperação do proprietário. Simulação de queda disparando alerta. |
| 1 | `curl --compressed -D-` em CSS, JS, manifesto e SW. `curl -I --http2`. `curl -I https://www.vinkulo.tech/`. `certbot renew --dry-run`. `POST` de 25 MB ⇒ 413. Medição da primeira visita recurso a recurso. |
| 2 | `dig TXT vinkulo.tech`, `dig TXT _dmarc.vinkulo.tech`, `dig CAA vinkulo.tech`. Teste em mail-tester. Entrega de mensagem real. |
| 3 | Build local com `--omit=dev` + `docker run` + `/__health`. `docker run --rm <img> npm ls vite` vazio. `node -e "import('sharp')"` dentro da imagem. Três releases medindo `df -h`. CI verde em PR com erro proposital de tipo (deve falhar). |
| 4 | `EXPLAIN QUERY PLAN` das três consultas. Migração aplicada em cópia antes da produção. Teste de consistência journal↔arquivos. Medição de TTFB da Central antes e depois. |
| 5 | Recuperação ponta a ponta com a conta do proprietário. Teste de que a liderança recebe aviso sem token. 5 falhas de senha ⇒ bloqueio. Login com hash antigo ⇒ sucesso + rehash. Rota de prévia com `NODE_ENV=production` ⇒ sem autenticação. |
| 6 | Erro provocado visível no rastreador com pilha e rota. 30 min sem tráfego ⇒ manutenção executada. `scheduled()` travado ⇒ estouro registrado e recuperação no ciclo seguinte. |
| 7 | Lighthouse móvel antes e depois (LCP, INP, CLS, TBT). Segunda visita sem requisições de rede para assets. `navigator.storage.estimate()` estável. |
| 8 | Console sem violações de CSP. `/api/status` com o SHA correto. Lighthouse PWA sem ícone maskable ausente. |

### Testes funcionais que dependem de credenciais do proprietário

Não executados nesta auditoria e **necessários** antes de declarar qualquer área validada: percorrer Central, Comunidades, Ministérios, Escalas, Repertórios, Pedidos, Visitantes, Células, Feed, Estacionamento, Notificações, Calendário, exportação de PDF, Google Drive, Perfil, Configurações, Área do Proprietário e Administração — **em cada perfil de acesso** — verificando botões, formulários, estados vazios, erros silenciosos e console limpo. Mais a instalação do PWA no Android, a atualização do Service Worker e a WebView do APK em aparelho real.

---

## 16. Estratégia de rollback

### Já existente e funcionando

O pipeline (`deploy-approved.sh`) oferece, por release: imagem anterior preservada em `vinkulo:rollback-<sha>`, backup offline com `sha256sum` conferido, validação em cópia antes de tocar a produção, trava por digest de migração e sinalização `ROLLBACK_REQUIRES_OPERATOR` quando a reversão automática não é segura. É um bom alicerce — o que falta é cobertura **fora** do deploy.

### Por tipo de mudança

| Mudança | Reversão | Tempo |
|---|---|---|
| Configuração do Nginx (Etapas 1, 7.1) | `cp` do arquivo salvo + `nginx -t && nginx -s reload` | segundos |
| DNS (Etapa 2) | Restaurar os registros anteriores | minutos + TTL (300 s) |
| Certificado (1.3) | O anterior continua em disco até 27/03/2027; restaurar o caminho no Nginx | segundos |
| Imagem da aplicação (Etapa 3) | `docker tag vinkulo:rollback-<sha> vinkulo:hostinger-producao && docker compose up -d` | ~1 min |
| **Migração de banco (Etapa 4)** | **Restaurar o `data.tar` do backup** — as migrações do projeto não têm `down` | ~5–15 min, **com perda das escritas desde o backup** |
| Código de autenticação (Etapa 5) | Reverter commit + redeploy; sessões permanecem válidas | ~1 min |
| Rehash de senha (5.5) | **Não reversível por registro** — o hash antigo é sobrescrito. Só é seguro depois de o custo passar a ser gravado por conta (ver P2-2); a reversão é desligar o rehash, não desfazê-lo | — |
| Instrumentação (Etapa 6) | Reverter commit | ~1 min |

### Regras para esta correção

1. **Snapshot da VPS antes de cada etapa**, não só antes da primeira.
2. **Uma etapa por janela.** Não combinar Nginx com banco no mesmo dia: se algo quebrar, a causa precisa ser inequívoca.
3. **Etapa 4 é a única sem reversão barata.** Exige backup imediatamente anterior, aplicação prévia em cópia, e janela de baixo movimento.
4. **Ordem obrigatória:** 3.1 (`sharp`) antes de 3.3 (Dockerfile); Etapa 2 antes de 5.1 (e-mail); P1-1 antes de P3-7 (preload de HSTS); Etapa 3.5 (rotação) antes da Etapa 6 (logs).
5. **Critério de aborto:** qualquer divergência de contagem de registros, `integrity_check` diferente de `ok`, ou `/__health` fora do ar por mais de 2 minutos ⇒ reverter imediatamente e investigar com a produção já restaurada.

---

## 17. Limitações da auditoria

Declaro com precisão o que **não** foi verificado, e por quê. Nada abaixo foi inferido como aprovado.

### Sem acesso ao sistema de arquivos da VPS

Não há chave SSH cadastrada (`vps_ssh-keys_list-virtual-machine` → `[]`) e o ambiente desta sessão não alcança nem `189.12.127.160` nem `srv2310581.hstgr.cloud` (ambos recusados pelo proxy com `connect_rejected, HTTP 403`). Consequências:

- **A configuração real do Nginx não foi lida.** Tudo que afirmo sobre ela foi **inferido do comportamento HTTP observado** — o que é evidência legítima para `gzip` (medi corpo idêntico com e sem `Accept-Encoding`) e para ALPN (o servidor recusou `h2`), mas não me permite citar diretivas.
- **`production-approved.json` não foi lido.** Concluo que a instalação é do tipo `vinkulo-hostinger-fresh-v1` por inferência: `bootstrap-fresh.mjs` exige `comunidades` vazia, o `ct_create` é de 27/12 e as duas comunidades reais são posteriores. **Precisa de confirmação do proprietário.**
- **O conteúdo de `/srv/vinkulo-migracao/persistencia/producao` não foi inspecionado.** Tamanho do `db.sqlite`, contagem real de registros, presença de `objects/` — nada disso foi medido. A análise de banco foi feita sobre o **esquema reconstruído** a partir das 102 migrações, que é fiel à estrutura mas não aos dados.
- **`certbot.timer`, `fail2ban`, versão do Nginx e pacotes do sistema** não foram verificados.
- **Processos em execução:** `vps_virtual-machines_cpu-usage-process-snapshots` devolveu `[]` e `/__health` não expõe estado interno. Afirmo que não há processos desnecessários **apenas** com base na CPU de 0,7% e nos 1,83 GB de memória — consistente com um único contêiner, mas não é prova.

### Sem credenciais de aplicação

A auditoria funcional foi feita por **leitura de código e verificação de rotas públicas**. Não houve login. Portanto:

- **Nenhuma área autenticada foi exercitada.** Central, Escalas, Repertórios, Visitantes, Células, Estacionamento, Calendário, exportação de PDF, Google Drive, Área do Proprietário e Administração **não foram testadas em execução**. Os defeitos que aponto nessas áreas vêm de leitura de código, e assim estão marcados.
- **Isolamento multicomunidade:** verifiquei o código de ponta a ponta (cookie assinado, derivação de vínculos no banco, `requireTenantPermission`, a trava estática de `tenant-isolation-guard`, e uma varredura própria de 361 arquivos em busca de consultas sem `comunidade_id`, que não encontrou falha). **Mas não executei o teste decisivo**: autenticar como membro da comunidade A e tentar ler dados da comunidade B. Esse é o item que o pedido prioriza, e é o que mais falta. **Não declaro o isolamento validado** — declaro que não encontrei falha por leitura e que a verificação dinâmica continua pendente.
- **Os perfis de acesso não foram comparados em execução.** Que `ACOMPANHANTE` não veja o que `PASTOR` vê está no código; não está verificado na tela.
- **Core Web Vitals não foram medidos.** Lighthouse e RUM exigem navegador sobre as páginas reais, boa parte delas autenticada. Medi TTFB, peso por recurso, compressão e cabeçalhos de cache — que são causas de CWV ruins, não as métricas em si. **Não afirmo valores de LCP, INP ou CLS.**
- **Nenhum teste em aparelho real.** PWA, WebView do APK, teclado virtual, download, compartilhamento e uso com uma mão foram avaliados por leitura de `sw.js`, do manifesto e do código da ponte Android.

### Restrições autoimpostas pelas regras do pedido

- **Nenhum teste de carga ou destrutivo** foi executado, conforme determinado. Por isso não há número de requisições por segundo, nem ponto de saturação medido. As conclusões da seção 9.1 sobre o teto de crescimento são **analíticas** (derivadas da arquitetura: processo único, SQLite síncrono, varreduras de tabela), não empíricas.
- **Nenhum registro foi modificado.** As consultas ao banco foram feitas sobre esquema reconstruído localmente, nunca contra a produção.
- **Nada foi corrigido, publicado ou alterado em produção.**
- **Credenciais, tokens e variáveis de ambiente não foram expostos.** Onde a evidência envolvia um valor sensível — o `client_id` do Google no redirecionamento OAuth, por exemplo — registrei o comportamento sem citar o valor.

### Alterações feitas nesta sessão (declaração completa)

No repositório local desta sessão, nada foi modificado: nenhum arquivo do projeto alterado, nenhum commit, nada enviado. Foram buscadas as referências `origin/hostinger-producao` e `origin/hostinger-homologacao` e criada uma árvore de trabalho temporária no diretório de rascunho, já removida. Na produção, **nada**. Na Hostinger, **somente operações de leitura**.

### O que exigiria uma segunda fase

Para fechar as lacunas acima: chave SSH na VPS (leitura dos arquivos de configuração e do diretório de dados) e uma conta de teste por perfil em cada uma das duas comunidades (auditoria funcional e, principalmente, o teste dinâmico de isolamento). Com esses dois acessos, as lacunas desta auditoria são resolvíveis em uma passagem.

---

## 18. Registro de execução da Etapa 0

Executada em 29/12/2026, após autorização expressa. Esta seção é o registro do que foi feito, do que ficou pendente e por quê.

### Concluído

| # | Ação | Resultado |
|---|---|---|
| 0.2 | Criar snapshot da VPS | **Feito.** Ação `ct_snapshot_create` id `136592316`, `state: success` em 02:53:07 UTC. Snapshot id `539741`, `restore_time` 1800 s. Não havia snapshot anterior, então nada foi sobrescrito. |
| 0.5 | Procedimento de recuperação de senha do proprietário | **Feito e testado.** Script `deploy/hostinger/recuperar-senha.mjs` + `recuperar-senha.test.mjs` (5 testes, 5 passando). |
| 0.4a | Cadastrar chave SSH na VPS | **Feito.** Par gerado na máquina do proprietário (a privada nunca saiu de lá), pública cadastrada como `vinkulo-vps`. Impressão digital conferida contra a do `ssh-keygen`: `SHA256:sE7zWXRbY6uX/v/YY9L+iKLSaEpYrnWIYjsMQ/a/NC8`. |

**Descoberta relevante sobre o snapshot:** ele **expira em 24 horas** (`expires_at` `2026-12-30T02:53:07Z`) e é sobrescrito a cada novo snapshot. Serve como ponto de retorno para uma janela de mudança; **não é backup** e não resolve o P0-1. Isso corrige o que esta auditoria havia presumido ao listar o snapshot entre os recursos de recuperação.

### O procedimento de recuperação (0.5)

O script redefine a senha de uma conta diretamente no banco, para o caso em que o titular perde o acesso e a aplicação não tem como entregar o link (P0-3).

```bash
# dentro do contêiner, ensaio: não altera nada
docker exec -it vinkulo-producao-app-1 \
  node deploy/hostinger/recuperar-senha.mjs --email <endereco> --senha '<nova-senha>'
```

```bash
# aplicar
docker exec -it vinkulo-producao-app-1 \
  node deploy/hostinger/recuperar-senha.mjs --email <endereco> --senha '<nova-senha>' --confirmar
```

Verificado em banco descartável, com estes resultados:

| Verificação | Resultado |
|---|---|
| O hash gerado é aceito pelo `verifyPassword` da aplicação | **sim** — reproduzi o PBKDF2-SHA256/100k via WebCrypto, exatamente como `app/lib/local-auth.ts`, e conferiu |
| Senha errada é rejeitada | sim |
| `criado_em` preservado | **sim** — crítico: `isSystemOwnerAccount` exige `criado_em <= SYSTEM_OWNER_LOCKED_BEFORE`; alterá-lo tiraria do titular a condição de proprietário global |
| `perfil`, `email`, `ativo` preservados | sim |
| `tentativas_login` zerado e `bloqueado_ate` limpo | sim |
| Apenas as sessões do titular são encerradas | sim — as de outros usuários permanecem |
| `PRAGMA integrity_check` após a operação | `ok` |
| Sem `--confirmar` nada é alterado | sim |
| Senha fraca, sem número, conta ausente ou inativa | recusadas, saída 1 |

O teste inclui uma trava contra dessincronização: se `PASSWORD_ITERATIONS` mudar em `app/lib/local-auth.ts` (como o P2-2 propõe) sem que o script acompanhe, o teste falha com mensagem explícita, em vez de produzir silenciosamente uma senha que o login recusaria.

**Onde o script precisa estar.** `deploy/hostinger/` só existe na branch `hostinger-producao`; a branch de trabalho desta auditoria deriva de `main`, que não tem esse diretório. Os dois arquivos estão no caminho relativo correto, mas **precisam ser aplicados a `hostinger-producao` para entrar em vigor** — o que é uma alteração em produção e depende de nova autorização. Uma vez lá, o `Dockerfile` já executa `deploy/hostinger/*.test.mjs`, então o teste passa a rodar a cada build sem nenhuma mudança adicional.

### Pendente, com o motivo

| # | Ação | Por que não foi feita |
|---|---|---|
| 0.1 | Ativar o backup automático da VPS | **A API não permite.** Expõe apenas listar, restaurar e excluir; `enable_backups` só existe no provisionamento (`vps_virtual-machines_setup`). Precisa ser feito por você no hPanel — e é o passo que realmente resolve o P0-1. |
| 0.3 | Cópia diária cifrada para destino externo + restauração de teste | Exige SSH na VPS, que esta sessão não tem (sem chave cadastrada e sem alcance de rede ao servidor). |
| 0.4 | Firewall gerenciado | **Rebaixado, não pendente por bloqueio.** A leitura mostrou o `ufw` ativo e correto (22, 80, 443 e nada mais). O firewall da Hostinger seria defesa em profundidade; o ganho real restante é desativar o login por senha. |
| 0.6 | Monitoramento externo | Exige criar conta em serviço de terceiro em seu nome, o que não me cabe fazer. |

### Chave SSH e firewall: a ordem correta (0.4)

Situação em 29/12: a chave foi cadastrada (passo 1 da tabela abaixo) e sua impressão digital confere com a gerada na máquina do proprietário. **Os passos 2 a 4 continuam pendentes**, e a ordem entre eles é o que impede de trancar o servidor do lado de fora. Até o passo 4, o login por senha de root segue ativo.

**Por que o par de chaves não pode ser gerado nesta sessão.** A chave privada precisa viver em uma máquina sua, durável. Este contêiner é efêmero — some ao fim da sessão — e o repositório é público. Uma chave privada gerada aqui seria perdida e, no caminho, teria passado por um ambiente descartável. O par se gera no seu computador; **só a chave pública** sai de lá.

```bash
ssh-keygen -t ed25519 -C "vinkulo-vps" -f ~/.ssh/vinkulo_vps
```

```bash
cat ~/.ssh/vinkulo_vps.pub
```

A segunda linha imprime a chave pública — é ela que se cadastra, via `vps_ssh-keys_add-virtual-machine`. Guarde `~/.ssh/vinkulo_vps` (a privada, sem `.pub`) no gerenciador de senhas, junto com a senha do proprietário (0.5).

**Ordem obrigatória**, porque cada passo depende do anterior ter sido comprovado:

| # | Passo | Comprovação antes de seguir |
|---|---|---|
| 1 | Cadastrar a chave pública na VPS | **feito** — listada como `vinkulo-vps`, impressão digital conferida |
| 2 | **Testar o login por chave**, com a sessão de senha ainda aberta | **feito** — pediu a senha da chave e abriu `root@srv2310581:~#` |
| 3 | Configurar o firewall gerenciado (22, 80, 443) | o SSH da etapa 2 continua respondendo **depois** da regra |
| 4 | Só então desativar a autenticação por senha (`PasswordAuthentication no`) | o login por chave segue funcionando após `systemctl reload ssh` |

Pular a etapa 2 é o erro que tranca o servidor: se a chave não estiver funcionando e a regra de firewall ou o `sshd_config` cortar a senha, não há via de retorno remota. O console de recuperação da Hostinger existe no painel, mas é um recurso a não depender.

**O que a chave não resolve.** Ela dá acesso administrativo a **você**, e é pré-requisito dos itens 0.3 e 0.4. Não dá acesso a esta sessão: a rede deste ambiente recusa o servidor (`189.12.127.160` e `srv2310581.hstgr.cloud` foram negados com `connect_rejected, HTTP 403`), e a política de rede trata de HTTPS via proxy, não de SSH. Portanto 0.3, a cópia externa, continua sendo trabalho a fazer **no servidor**, com a chave na mão — não algo que eu execute daqui.

### Leitura de dentro do servidor (29/12)

Com o acesso por chave, executei um lote **somente de leitura**. Fecha a maior parte do que a seção 17 declarava como limitação.

| Pergunta em aberto | Resposta medida |
|---|---|
| A compressão está mesmo desligada? | **Sim.** Única diretiva em todo o `nginx -T`: `46: gzip on;`. Sem `gzip_types`, `gzip_vary` ou `brotli`. P0-2 confirmado na fonte. |
| HTTP/2 está configurado? | **Não.** Nenhuma diretiva `http2` no arquivo; só `listen 443 ssl`. P1-8 confirmado. |
| `client_max_body_size` diverge do contrato? | **Não.** `8m` por padrão e `21m` na linha 261, a rota de cópias. P2-16 era improcedente. |
| A instalação é a `fresh-v1`? | **Sim.** `production-approved.json` traz `"format": "vinkulo-hostinger-fresh-v1"`. Inferência confirmada. |
| A renovação do certificado está agendada? | **Sim.** `certbot.timer` ativo, próxima execução 29/12 07:34 UTC. P1-2 resolvido. |
| Qual o tamanho real dos dados? | **4,0 MB** em `persistencia/`; `db.sqlite` com 1,6 MB, mais WAL de 356 KB. |
| Quantos registros reais existem? | 3 usuários, 2 comunidades, 3 vínculos, 3 sessões, 0 notificações, 21 registros de auditoria. |
| Qual é a atualização de segurança? | **`sudo`** 1.9.17p2-1ubuntu3.4, e `/var/run/reboot-required` presente. |
| Quanto as imagens ocupam? | **12 imagens de ~3,58 GB cada**, 7,5 GB em disco com as camadas compartilhadas. 3 backups de release somam 2,4 GB. |
| O firewall está ligado? | `ufw` com `Status: active` e 124 regras em `iptables`. **As regras não foram lidas** — o comando truncou a lista. |

**O que isso muda na leitura da auditoria.** Três itens melhoraram e um piorou.

Melhoraram: P1-2 está resolvido, P2-16 era improcedente, e **P1-6 perde urgência corrente** — com 21 registros de auditoria e nenhuma notificação, a falta de índice não custa nada hoje. Continua válido como risco de crescimento, mas a redação anterior sugeria um problema em curso, e não é.

A dimensão dos dados também muda o P0-1 para melhor: **4 MB** cabem em qualquer destino gratuito, com retenção longa e custo zero. O backup externo é, tecnicamente, trivial — o que faltava era acesso, e agora existe.

Piorou um ponto: `systemctl list-timers` **não lista nenhuma unidade `vinkulo`**. O controlador de release (`vinkulo-release.timer`) descrito em `deploy/hostinger/release/` **não está instalado ou não está ativo** neste servidor. Os quatro deploys com tag aconteceram — a cadeia de commits comprova — mas por execução manual do script, não pelo agendador. A auditoria havia concluído que o controlador estava "instalado e funcionando"; isso vale para o script, não para o timer.

**Os ~24 GB foram localizados.** Segunda leitura, no mesmo dia: o `docker system df` mostra **20,52 GB de cache de build com zero entradas ativas** e 7,78 GB de imagens recuperáveis; `/var/lib` responde por 30 GB dos 34 GB usados. Cerca de **14 GB saem de imediato** com `docker system prune -f` e `docker builder prune`, e perto de 27 GB descartando o cache inteiro. O P1-4 muda de leitura: o crescimento não vem de guardar imagens de rollback, que têm função, mas de nunca descartar o cache de build — efeito direto de construir na própria VPS.

**Limpeza executada em 29/12, com autorização.** `docker builder prune -af` e `docker image prune -f`:

| | Antes | Depois |
|---|---|---|
| Disco usado | 34 GB (36%) | **19 GB (20%)** |
| Cache de build | 20,52 GB em 54 entradas | **0 B, 0 entradas** |
| Imagens | 15,6 GB | 15,6 GB (inalterado) |

**15 GB recuperados**, com a aplicação no ar o tempo todo. As imagens `release-*` e `rollback-*` foram preservadas de propósito: o `-a` foi usado apenas no cache de build, nunca no `image prune`, porque descartá-las eliminaria a capacidade de reverter um deploy. Os 7,78 GB que o Docker ainda marca como recuperáveis em imagens são exatamente essa rede de segurança.

Isso **não encerra o P1-4**: a limpeza é pontual e o cache volta a crescer a cada build. A correção permanente continua sendo `docker builder prune -f` ao fim do `finish()` em `deploy-approved.sh`, rotação das tags de rollback e, idealmente, mover o build para fora da VPS. Mas o prazo mudou: com 77 GB livres em vez de 62 GB, e o maior consumidor identificado, deixou de ser um risco de curto prazo.

**E o firewall estava certo.** `ufw` ativo, com 22, 80 e 443 abertas em IPv4 e IPv6, e o resto recusado por padrão. A auditoria externa só via `firewall_group_id: null` e tratou a proteção como incógnita; ela existe e está correta. O passo 3 da tabela acima deixa de ser urgente: o firewall gerenciado da Hostinger seria defesa em profundidade, não uma camada ausente. Isso também torna o passo 4, desativar o login por senha, o item de maior ganho restante nessa frente — a porta 22 está aberta para a internet, e hoje aceita senha.

### Backup: decisão e ferramentas (29/12)

**Decisão do proprietário:** usar o **backup semanal da Hostinger**, incluído no plano.

O que isso cobre e o que não cobre, sem suavizar:

| | Backup semanal da Hostinger | Script diário local |
|---|---|---|
| Fica fora do servidor | **sim** | não |
| Protege contra perda da VPS | **sim** | não |
| Frequência | semanal — até 7 dias de perda | diária |
| Granularidade | VM inteira, tudo ou nada | banco, objetos e ambiente em separado |
| Verificação de integridade | não exposta | `integrity_check` + `foreign_key_check` antes de empacotar |
| Custo | incluído | nenhum |

Os dois são complementares, e **só o primeiro fecha o P0-1**: uma cópia no mesmo disco não protege contra falha de disco, exclusão acidental ou perda da máquina. O script diário resolve outro problema — voltar atrás num erro pontual sem restaurar a VM inteira.

**Ativação:** a API da Hostinger **não expõe** o agendamento de backup (só listar, restaurar e excluir; `enable_backups` existe apenas no provisionamento). Precisa ser feito no hPanel, em *VPS → Backups*. Depois de a primeira execução ocorrer, `vps_backups_list` passa a listá-la, e é assim que se confirma.

**Ferramentas escritas e validadas nesta sessão:**

- `deploy/hostinger/backup-externo.sh` — cópia consistente com `VACUUM INTO` a partir de conexão somente leitura (não para a aplicação, não escreve na origem), verificação de integridade **da cópia** antes de empacotar, cifragem AES-256 com PBKDF2 a 600 000 iterações, conferência de hash, teste de abertura do pacote cifrado e retenção. Inclui o arquivo de ambiente de propósito: sem `AUTH_SECRET` a restauração devolve dados que ninguém consegue acessar, porque é ele que chaveia o hash de CPF do login. Por isso a cifragem não é opcional. Sem `VINKULO_BACKUP_REMOTE` definido, o script **avisa em toda execução** que a cópia não saiu do servidor.
- `deploy/hostinger/vinkulo-backup.service` e `.timer` — execução diária às 04:17 UTC, com `Persistent=true` para recuperar execuções perdidas e `IOSchedulingClass=idle` para não disputar disco com a aplicação.

Validado em banco descartável: `VACUUM INTO` funciona a partir de conexão somente leitura com WAL ativo e captura o que já foi confirmado; o ciclo cifrar → conferir hash → abrir → restaurar devolve o banco com `integrity_check` `ok` e a contagem de registros idêntica; o `AUTH_SECRET` não aparece em claro no pacote; e chave errada é recusada.

**Observação sobre o painel.** O hPanel mostrava 34 GB de disco depois da limpeza, enquanto o `df` no servidor mostrava 19 GB. A métrica do painel é amostrada periodicamente e fica defasada; a medida do sistema é a correta.

### Alterações feitas nesta etapa

Na infraestrutura: **um snapshot criado**, nada mais. Nenhuma alteração na aplicação, no banco, no DNS, no Nginx ou no contêiner. No repositório: dois arquivos novos na branch de trabalho, nada enviado a `hostinger-producao`.

**Ressalva de verificação:** o `node_modules` desta sessão vivia na árvore de trabalho temporária de `hostinger-producao`, removida ao fim da auditoria, então `npm run lint` e a suíte completa de 1.052 testes **não foram reexecutados** após a criação dos dois arquivos. Os arquivos são autônomos — nada no projeto os importa — e os 5 testes próprios passam. Reexecutar a suíte completa exigiria reinstalar as dependências.

---

## 19. Conclusão

O Vínkulo está no ar, estável e com uma base de engenharia melhor do que o comum em projetos deste porte: isolamento multicomunidade cuidadoso e testado estaticamente, 1.052 testes passando, pipeline de release com trava de migração e rollback por imagem, contêiner endurecido, cabeçalhos de segurança completos, zero vulnerabilidades em dependências de produção e nenhuma injeção de SQL em todo o código.

O que falta não é qualidade de código — é **operação**. Os três problemas críticos são, nesta ordem: **não existe cópia dos dados fora do servidor**, **a compressão está desligada para 1,89 MB de CSS e JavaScript por visita**, e **o proprietário não consegue recuperar a própria senha**. Nenhum dos três é difícil. O segundo é uma linha de configuração do Nginx; o primeiro é um recurso já incluído no plano, esperando ser ativado.

Há ainda um ponto que pede atenção especial por ser uma armadilha de sequência: **`sharp` não é dependência declarada** e a produção a importa na partida. A correção óbvia de remover as devDependencies da imagem, feita isoladamente, derruba a aplicação no deploy seguinte. As duas mudanças precisam andar juntas, nessa ordem.

Não encontrei nenhuma falha que permita a um usuário acessar informações de outra comunidade ou de outro perfil — que era a prioridade declarada do pedido. Mas registro com clareza que essa conclusão vem de leitura exaustiva do código, e **não** do teste dinâmico com contas reais, que permanece pendente por falta de credenciais. É a lacuna mais relevante desta auditoria.

O plano das seções 14 a 16 resolve todos os P0 e todos os P1 **sem custo adicional** e sem aumento de plano — as medições não sustentam essa necessidade. A Etapa 1, sozinha, entrega a maior parte do ganho perceptível pelos usuários, e é reversível em segundos.

**Estado atual:** a Etapa 0 foi autorizada e parcialmente executada (seção 18) — um snapshot de 24 h foi criado e o procedimento de recuperação de senha foi escrito e testado. O passo que de fato resolve o P0-1, ativar o backup automático no hPanel, **depende de você**: a API da Hostinger não o expõe. As demais etapas aguardam autorização.
