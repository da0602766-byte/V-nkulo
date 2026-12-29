# Runbook — redefinição de senha por e-mail e compressão do Nginx

Documento de execução para quem for aplicar as mudanças no VPS da Hostinger.
Escrito em 29/12/2026. Produção roda `hostinger-producao` no commit `5f0f0cc`.

> **O código já está escrito, testado e publicado no GitHub.** Nada aqui pede
> para reimplementar nada. O que falta é operação: criar a conta de e-mail,
> ajustar DNS, pôr a chave no servidor, levar o commit para a branch de
> produção e publicar.

---

## Antes de começar — três avisos

**1. Não existe backup fora do servidor até 02/01.** O agendamento semanal da
Hostinger está ativo, mas o primeiro backup só será criado em 02/01/2027. O
snapshot manual criado em 29/12 expira em 30/12 02:53 UTC. **Crie um snapshot
novo pelo hPanel antes da etapa 4** (VPS → Snapshots → Criar snapshot). Ele
cobre só 24 h, então crie no mesmo dia em que for publicar.

**2. Nenhuma chave de API deve ser colada em conversa de chat.** A chave do
provedor de e-mail vai direto do painel do provedor para o arquivo
`/srv/vinkulo-migracao/persistencia/producao.env`, por SSH.

**3. A ordem importa.** Se a etapa 4 for feita antes da etapa 3, a recuperação
de senha fica indisponível: o código novo só emite token quando há provedor
configurado. Fazendo na ordem, o sistema passa direto do fluxo antigo para o
novo, sem janela sem recuperação.

---

## Etapa 1 — Compressão do Nginx (independente, pode ser feita já)

Não toca em banco nem em autenticação. Hoje cada visita baixa cerca de 1,89 MB
de CSS e JavaScript sem compressão, porque o Nginx tem `gzip on` mas nenhum
`gzip_types` — então só `text/html` é comprimido.

```bash
curl -fsSL https://raw.githubusercontent.com/da0602766-byte/V-nkulo/claude/jolly-darwin-3wdkcg/deploy/hostinger/nginx-gzip.conf \
  -o /etc/nginx/conf.d/vinkulo-gzip.conf && nginx -t && systemctl reload nginx && echo APLICADO
```

**Verificação** (de qualquer máquina):

```bash
curl -sS -o /dev/null -D- --compressed https://vinkulo.tech/ | grep -i content-encoding
```

Deve responder `content-encoding: gzip`. Para medir o ganho, pegue o endereço
do CSS no HTML da página e compare `curl -o /dev/null -w '%{size_download}'`
com e sem `--compressed`. Antes da mudança o arquivo tinha 1.400.450 bytes sem
compressão.

**Reversão:**

```bash
rm /etc/nginx/conf.d/vinkulo-gzip.conf && nginx -t && systemctl reload nginx
```

---

## Etapa 2 — Conta no provedor de e-mail

A conta Hostinger **não tem serviço de e-mail** (`mail_orders_list` retorna
zero). O domínio tem `MX 10 vinkulo.tech`, apontando para o próprio VPS, que
não roda servidor de e-mail — e não há SPF, DKIM nem DMARC.

Recomendado: **Resend** (3.000 e-mails/mês, teto de 100/dia, sem rodapé de
propaganda). Alternativa: **Brevo** (300/dia, com rodapé "Sent with Brevo" no
plano gratuito). O código aceita os dois; trocar é mudar uma variável.

1. Criar conta e adicionar o domínio `vinkulo.tech`.
2. O provedor mostra os registros DNS de verificação — normalmente um TXT de
   SPF, um registro de DKIM e, às vezes, um MX de retorno.
3. Incluir esses registros no hPanel, em **Domínios → vinkulo.tech → DNS**.
   **Não remova o `MX 10 vinkulo.tech` existente sem avaliar**: ele está errado
   (aponta para um servidor sem serviço de e-mail), mas removê-lo é decisão à
   parte desta mudança.
4. Aguardar o provedor marcar o domínio como verificado.
5. Gerar uma chave de API com permissão apenas de envio.

**Aproveite para incluir o DMARC**, que hoje não existe:

| Tipo | Nome | Valor |
|---|---|---|
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:<um e-mail que você leia>` |

`p=none` só observa, não rejeita nada — é o começo correto.

---

## Etapa 3 — Chave no servidor

```bash
ssh -o ServerAliveInterval=30 root@189.12.127.160
```

O arquivo de ambiente fica em `/srv/vinkulo-migracao/persistencia/producao.env`.
Faça cópia antes de editar:

```bash
cp -a /srv/vinkulo-migracao/persistencia/producao.env{,.bak-$(date -u +%Y%m%dT%H%M%SZ)}
```

Acrescente ao fim do arquivo (substituindo o valor da chave):

```
EMAIL_PROVIDER=resend
EMAIL_API_KEY=COLE_A_CHAVE_AQUI
EMAIL_FROM=acesso@vinkulo.tech
EMAIL_FROM_NAME=Vínkulo
```

`VINKULO_PUBLIC_ORIGIN` **já existe** nesse arquivo e não precisa ser
adicionado — a correção da etapa 4 é que o faz chegar à aplicação.

Confira as permissões: o arquivo deve seguir restrito.

```bash
chmod 600 /srv/vinkulo-migracao/persistencia/producao.env
ls -l /srv/vinkulo-migracao/persistencia/producao.env
```

---

## Etapa 4 — Levar o código para a branch de produção

O commit está em `df102eb`, na branch `claude/jolly-darwin-3wdkcg`. Ele foi
verificado: aplica sem conflito em `hostinger-producao`, typecheck limpo, lint
sem erros e **1065/1065 testes passando** (é preciso rodar `npm run build`
antes da suíte; vários testes conferem artefatos construídos).

Num clone do repositório, **não no servidor**:

```bash
git fetch origin && git checkout hostinger-producao && git pull --ff-only
```

```bash
git cherry-pick df102eb
```

O commit traz o arquivo `deploy/hostinger/production-env-allowlist.patch`, que
corrige a montagem do ambiente. Sem ele as variáveis `EMAIL_*` **não chegam à
aplicação**: o `production.mjs` filtra por uma lista de obrigatórias e descarta
em silêncio tudo que está fora dela. Aplique e confirme:

```bash
git apply deploy/hostinger/production-env-allowlist.patch && node --check deploy/hostinger/production.mjs && git commit -am "deploy: repassar variaveis opcionais ao ambiente da aplicacao"
```

Verifique antes de enviar:

```bash
npm run install:ci && npm run typecheck && npm run build && node --test tests/*.test.mjs
```

Esperado: typecheck sem saída, build concluído, **1065 testes, 0 falhas**. Se o
número de falhas for alto, confirme que o `npm run build` rodou — sem ele cerca
de 180 testes falham por falta dos artefatos.

```bash
git push origin hostinger-producao
```

---

## Etapa 5 — Publicar

**Crie um snapshot pelo hPanel antes desta etapa.** Veja o aviso 1.

No servidor, verifique se o controlador de release está instalado:

```bash
ls -l /srv/vinkulo-migracao/bin/deploy-approved.sh 2>/dev/null || echo "nao instalado"
```

**Se estiver instalado**, use-o — ele faz backup, valida migrações, confere
saúde e sabe reverter a imagem:

```bash
/srv/vinkulo-migracao/bin/deploy-approved.sh --check
```

```bash
/srv/vinkulo-migracao/bin/deploy-approved.sh --run
```

**Se não estiver**, as publicações anteriores foram manuais. Descubra o
diretório do projeto e reconstrua:

```bash
docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' vinkulo-producao-app-1
```

```bash
cd <diretorio_acima> && docker compose build --pull app && docker compose up -d app
```

O `Dockerfile` roda a suíte de testes durante o build: se algum teste falhar, a
imagem não é gerada e a versão no ar continua intacta.

Depois da publicação, libere o espaço do build, que cresce rápido:

```bash
docker builder prune -af
```

---

## Etapa 6 — Verificação

**O serviço respondeu:**

```bash
curl -sS -o /dev/null -w "%{http_code}\n" https://vinkulo.tech/__health
```

**A rota mudou de comportamento** — com um CPF inexistente, nada é criado:

```bash
curl -sS -X POST https://vinkulo.tech/api/auth/esqueci-senha \
  -H 'content-type: application/json' -H 'origin: https://vinkulo.tech' \
  -H 'sec-fetch-site: same-origin' --data '{"cpf":"00000000000"}'
```

| Resposta contém | Significa |
|---|---|
| `enviamos um link de redefinição para o e-mail cadastrado` | correto — provedor configurado e ativo |
| `não está disponível no momento` | o código subiu, mas as variáveis `EMAIL_*` não chegaram — reveja as etapas 3 e 4 |
| `a liderança responsável receberá um link` | a versão antiga ainda está no ar — a publicação não entrou |

**O fluxo real funciona.** Peça a redefinição com um CPF verdadeiro, confirme
que o e-mail chega ao titular, abra o link e troque a senha. Confirme também
que **nenhuma notificação chegou a pastores ou administradores** — esse é o
ponto da mudança.

---

## Reversão

Se a publicação precisar voltar atrás:

```bash
/srv/vinkulo-migracao/bin/deploy-approved.sh --check   # o script guarda a imagem anterior
```

Sem o script, as imagens antigas continuam no servidor (`docker images | grep vinkulo`).
Suba a anterior alterando a tag no compose e rodando `docker compose up -d app`.
As migrações desta mudança são **nenhuma** — nada no banco foi alterado, então
voltar a versão anterior é seguro.

---

## O que esta mudança corrige

**Tomada de conta na recuperação de senha.** O pedido gerava um token e o
entregava como notificação a todos os PASTOR e ADMIN_COMUNIDADE da comunidade
do solicitante, para encaminharem. Qualquer um deles podia abrir o link em vez
de repassar e assumir a conta. Agora o link vai por e-mail ao titular, e
nenhuma liderança recebe token em hipótese alguma. Quando o envio falha, a
liderança é avisada do problema **sem** o link.

**Variáveis de ambiente descartadas em silêncio.** O `production.mjs` filtrava
por uma lista de obrigatórias, o que já mantinha a integração de pagamento sem
credenciais sem nenhum aviso.

**Proteções mantidas ou acrescentadas:** resposta idêntica para conta existente
e inexistente (impede descobrir quais CPFs estão cadastrados); URL do link vinda
de `VINKULO_PUBLIC_ORIGIN` e não do cabeçalho `Host`, que permitiria forjar um
link para outro domínio e fazer o sistema enviá-lo à vítima; nome do usuário
escapado no corpo em HTML; limite de 2 minutos entre pedidos; token de 32 bytes
guardado como SHA-256, válido 30 minutos e de uso único.
