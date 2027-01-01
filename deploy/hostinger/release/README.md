# Publicação aprovada — Hostinger VPS

O controlador é instalado uma vez, como uma cópia revisada e fixa na VPS.
Ele não executa scripts obtidos remotamente como root a cada ciclo, não usa
chave SSH de CI, API key Hostinger ou credencial do GitHub. A origem pública
é consultada a cada cinco minutos. O repositório e suas tags precisam estar
sob controle do proprietário; restrinja criação de tags de produção a pessoas
autorizadas. Não execute o Docker Manager manualmente durante um deploy.

## Aprovação

1. Desenvolva e teste no Sites/GitHub, integrando alterações à branch
   `hostinger-producao` sem substituir as adaptações de produção.
2. Revise o commit e aprove publicando uma tag no GitHub no formato
   `vinkulo-prod-AAAAMMDD-HHMMSS` (horário UTC, valores crescentes), apontando
   precisamente para o commit no HEAD da branch de produção. É possível
   criar uma Release no GitHub usando essa tag. Não reutilize nem mova tags.
3. Após a aprovação, o timer detecta a tag mais recente. Uma versão aprovada
   antiga não promove um commit mais recente ainda não aprovado.
4. O build remoto é fixado pelo SHA exato e executa a suíte do Dockerfile.
   Qualquer falha bloqueia o deploy. O controlador compara toda a pasta de
   migrations das imagens antiga e nova.
5. Faz uma parada breve do aplicativo, não da VPS, para gerar um backup
   consistente, completo do diretório persistente (exceto backups antigos)
   e uma cópia privada da configuração. Reinicia a versão antiga e verifica
   saúde e HTTPS. Confere checksums e integridade SQLite em uma cópia privada.
6. Testa o candidato em contêiner isolado, sem rede externa, com cópia dos
   dados. Só então recria o serviço do projeto Docker Manager, preservando
   seu arquivo Compose e o bind mount original. Confere o ID da imagem,
   saúde local e página HTTPS.
7. Se a troca falhar, tenta voltar à imagem anterior sem restaurar a base,
   para não perder gravações reais. Se falhar antes da troca, mantém a versão
   anterior. Uma falha requer nova aprovação; não repete deploys automaticamente.

## Migrações de banco

Se qualquer migration ou metadado de migration mudou, o controlador bloqueia
antes de parar o aplicativo. Não aplica SQL arbitrário sobre dados reais.
A mudança de schema deve passar por revisão separada, teste em snapshot,
validação de integridade, plano de manutenção e rollback compatível com
novos registros; só então pode ser usada uma migração controlada e uma
nova aprovação de schema. Nunca elimine o marcador nem desative as verificações.
Não restaure automaticamente snapshots de um banco que recebeu novas gravações.

## Ativação (apenas uma vez)

Com acesso root à VPS, obtenha a versão revisada deste diretório pelo Git.
Instale o script com modo 0750 em `/usr/local/sbin/vinkulo-deploy-approved`
e as duas unidades com modo 0644 em `/etc/systemd/system/`.
Execute primeiro:

```sh
/usr/local/sbin/vinkulo-deploy-approved --check
/usr/local/sbin/vinkulo-deploy-approved --initialize
systemctl daemon-reload
systemctl enable --now vinkulo-release.timer
systemctl list-timers vinkulo-release.timer
```

A inicialização registra as tags preexistentes como ignoradas — não faz
build, backup, troca de versão ou alteração do banco. Não repita a inicialização.
A ativação não publica nada sem uma tag nova aprovada.

## Operação e segurança

- Status: `cat /srv/vinkulo-migracao/deploy-state/status` (só após primeira tentativa).
- Logs: `journalctl -u vinkulo-release.service -n 100 --no-pager`; não compartilhe logs que possam conter dados privados.
- Pausar novas verificações: `systemctl disable --now vinkulo-release.timer`.
  Não interrompa um serviço de deploy em execução durante a troca.
- Backups: `/srv/vinkulo-migracao/backups/releases/`, mantidos sem exclusão
  automática; configure uma retenção e cópia externa revisada depois.
- Limpeza: depois de cada publicação bem-sucedida, o controlador apaga as imagens
  `vinkulo:release-*` e `vinkulo:rollback-*` antigas e as sobras de montagem do
  Docker. Guarda sempre a versão no ar e as duas anteriores. Não apaga dados,
  backups, a imagem de homologação nem outras imagens. Uma falha na limpeza não
  desfaz a publicação, e uma publicação que falhou não apaga nada.
  Limpeza manual, com as mesmas regras: `/usr/local/sbin/vinkulo-deploy-approved --clean`.
- Um deploy usa armazenamento para o backup e a cópia de validação. Bloqueia
  se espaço insuficiente. Há duas interrupções planejadas curtas (backup
  consistente e troca); a duração depende do tamanho dos dados.
- O script conserva a configuração original, não abre portas e não instala
  tokens. Teste de login por usuário real e QA de todas as áreas continuam
  necessários após mudança de funcionalidade.
- O teste shell simula Docker/Git e valida fluxo de aprovação, bloqueio,
  backup, sucesso e rollback; não é prova de implantação real. A primeira
  ativação requer conferência em modo --check e um deploy real aprovado.
