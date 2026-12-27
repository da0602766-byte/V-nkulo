# Google Drive no Vínkulo da Hostinger

Guia de manutenção da versão candidata de 27/12/2026. A publicação requer aprovação explícita. Um commit, uma imagem de teste ou um APK de homologação não indicam ativação.

## Arquitetura e pré-requisitos

- O Nginx termina TLS em **https://vinkulo.tech** e encaminha para o serviço Docker em loopback, porta 4175. Preserve o redirecionamento HTTP para HTTPS, HSTS, Host oficial e a substituição dos cabeçalhos privados de proxy e de IP. Nunca aceite esses valores diretamente do navegador.
- Node 24, vinext, Worker, SQLite e armazenamento de objetos local. O volume persistente em `/data` inclui `db.sqlite`, catálogo `r2.sqlite`, `objects/` e o marcador de instalação aprovado. Não criar volume vazio, redefinir o marcador ou substituir o banco por uma cópia do ambiente antigo.
- O Compose lê `producao.env` fora do Git e do contexto de build. Restringir o arquivo ao administrador (0600) e os diretórios de backup a 0700. Preservar as variáveis existentes de proprietário, VAPID, sessão e armazenamento. Não imprimir a configuração expandida. Usar `docker compose config --quiet`.
- O Docker deve usar usuário sem privilégios, sistema de arquivos somente leitura, /tmp temporário, volume existente e reinício automático salvo parada explícita. Recriar o contêiner com a imagem aprovada para ler alterações de ambiente. Um simples reinício conserva as variáveis antigas.

| Variável | Função |
| --- | --- |
| VINKULO_PUBLIC_ORIGIN | Origem HTTPS oficial, sem caminho. O servidor deriva dela o callback. |
| VINKULO_PROXY_KEY | Segredo compartilhado entre Nginx e servidor. Manter ambos sincronizados. |
| VINKULO_DATA_DIR | Volume persistente da aplicação. |
| GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET | Par do mesmo cliente OAuth Web. Exclusivo do servidor. |
| GOOGLE_CREDENTIALS_SECRET | Chave estável para dados do Google e assinaturas. Deve ser distinta da chave de sessão. |
| AUTH_SECRET | Autenticação da aplicação. Manter estável. |
| NODE_ENV | production no serviço publicado. |

Não trocar chaves sem inventário, backup e migração testada. A perda da chave pode impedir o uso de tokens e referências já gravados. Nunca transportar o arquivo de ambiente no APK, no frontend, em artefatos de CI ou em relatórios.

## Google Cloud e retorno

Reutilizar o projeto original com a Drive API habilitada e cliente de aplicativo Web. Conferir em Google Auth Platform a marca, público, acesso a dados e cliente. Na revisão o aplicativo estava externo, publicado e com marca verificada. Preservar os retornos anteriores enquanto existirem instalações dependentes. A URI exata desta instalação é

```text
https://vinkulo.tech/api/auth/google/callback
```

O fluxo usa código trocado pelo servidor. Não exige uma nova origem JavaScript. O login pede apenas `openid email profile`. Conectar o Drive acrescenta `https://www.googleapis.com/auth/drive.file`, consentimento e acesso offline. O aplicativo trabalha com arquivos criados ou autorizados para ele. A função opcional de planilhas de visitantes pede permissões adicionais e exige validação própria. Não ampliar o escopo padrão para cobri-la.

1. Na web e na PWA, iniciar por `GET /api/auth/google/start?purpose=drive` com sessão válida. Guardar o destino interno validado. O estado assinado expira em dez minutos e a web recebe cookie Secure, HttpOnly, SameSite=Lax.
2. Em `/api/auth/google/callback` conferir estado, vínculo com a sessão e identidade por assinatura RS256, chaves públicas do Google, emissor, destinatário, validade e nonce via jose. Recusar consentimento incompleto e mudança indevida de conta. Retornar à tela de origem ou à conta.
3. No Android 1.24.2 usar navegador externo por Custom Tabs e a origem oficial. O app inicia por POST JSON na rota de início com canal Android. O segredo de pareamento fica na sessão do aplicativo e segue no corpo. O servidor vincula o hash à solicitação. O retorno ao pacote e a retomada acionam `POST /api/auth/google/native/complete` de uso único. 202 indica autorização pendente. Não transferir tokens pelo link de retorno.
4. Persistir o token de atualização cifrado com AES-GCM. Solicitar acesso sob demanda. Diante de `invalid_grant`, desativar somente a conexão correspondente, manter os arquivos e oferecer reconexão à mesma conta. Não tratar falhas transitórias como revogação. A desconexão informa quando o Google não confirmou a revogação remota. Nesse caso revisar os aplicativos conectados na conta Google.

Tokens podem deixar de valer por revogação, inatividade, políticas da organização ou limites do Google. Em modo externo de teste, autorizações para Drive podem expirar em sete dias. Consultar a documentação de [OAuth de servidor](https://developers.google.com/identity/protocols/oauth2/web-server), [escopos da Drive API](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) e [expiração](https://developers.google.com/identity/protocols/oauth2#expiration).

## Arquivos e permissões

- `/api/storage/preferences` distingue identidade vinculada de Drive conectado. A autorização para configurar armazenamento da comunidade é separada da escolha pessoal.
- `/api/storage/copies` recebe multipart por PUT para evitar o limite de 1 MiB de Server Actions. POST continua disponível para clientes antigos. O arquivo tem limite de 20 MiB, com até 64 KiB adicionais para o formulário. No Nginx aplicar 21m apenas nesta rota. Manter os limites das demais rotas. Conferir a cópia por SHA-256. GET filtra por usuário, conta Google e registro concluído.
- `/api/pilot/uploads` e `/api/storage/migrate` emitem referências com escopo. Em `/api/storage/media/[token]`, GET e HEAD verificam assinatura e autorização. Para mídia comunitária exigir contexto ativo, comunidade e proprietário do armazenamento correspondentes. Cadastro exige o remetente autorizado ou permissão de visualizar pessoas. Fotos de perfil de terceiros exigem vínculo ativo e referência atual. A exceção pública cobre identidade visual da plataforma.
- Referências antigas ambíguas passam pela consulta de metadados privados do aplicativo. Sem evidência suficiente, negar e revisar o cadastro original. Preservar IDs, metadados e chaves. Não conceder acesso público no Google para resolver falhas. As permissões externas concedidas manualmente pelo dono no Drive são independentes das permissões do Vínkulo.
- Manter respostas privadas sem cache e impedir que logs de acesso, erros, telemetria e cabeçalhos de referência registrem consultas OAuth, URLs de mídia, corpos, cookies ou credenciais. Usar eventos de auditoria com resultado e contexto mínimos. Evitar capturas completas de requisições.

## Validação de cada candidato

Usar um checkout limpo em Linux com Node 24, sem segredos e sem o volume real. O Dockerfile executa o build e os testes críticos. A suíte completa e o ensaio do controlador podem ser executados assim

```sh
npm run install:ci
npm run typecheck
npm run build
node --test --test-concurrency=4 tests/*.test.mjs
node --test --test-concurrency=2 deploy/hostinger/*.test.mjs
bash deploy/hostinger/release/deploy-approved.test.sh
```

- `tests/hostinger-drive.test.mjs` exercita rotas compiladas com banco isolado e Google simulado, incluindo 20 MiB, retorno, concessão parcial, leitura de mídia nova e antiga, isolamento e reconexão. Esse teste não concede acesso a uma conta real.
- Validar Nginx e Compose candidatos sem recarregar o serviço. Montar apenas uma cópia privada verificada dos dados em um contêiner sem rede externa. Executar `node deploy/hostinger/drive-health.mjs` dentro dele. Esperar `DRIVE_START_OK` após iniciar, reiniciar e recriar. O teste verifica página, saúde, início de login, cookie e callback sem seguir para o Google.
- Conferir em desktop e celular o destino após consentimento, cancelamento, expiração, progresso, confirmação, abertura e download. Testar PWA instalada e APK assinado em aparelho, inclusive alternância com navegador. No Android, conferir assinatura de atualização, origem do pacote e SHA-256 do APK contra o manifesto de download. O fonte nativo da versão 1.24.2 está em [ramo separado](https://github.com/da0602766-byte/V-nkulo/tree/d572020376e9a7e2e51e88f85aabeb124d350028).
- Para aceite real usar a conta autorizada pelo responsável, documento permitido e comunidades de teste em prévia. Não criar dados fictícios em produção. Validar acesso de proprietário, administrador, membro, usuário sem permissão e pessoa externa. Comparar tamanho e hash do download. Confirmar reconexão e disponibilidade do vínculo original. Não revogar o acesso de uma conta real compartilhada para simular erro.

## Backup, implantação e reversão

1. Identificar a imagem em execução pelo ID imutável e confirmar que uma imagem de retorno utilizável está disponível localmente. Registrar commit, versão do proxy, Compose e hashes. A etiqueta local pode apontar para outra imagem.
2. Fazer cópia privada das configurações, chaves, marcador e objetos. Para SQLite em uso, empregar a API de backup online nos dois bancos, validar estabilidade durante a cópia e repetir sob pausa de escritas se houver alterações. Conferir `integrity_check`, `foreign_key_check`, inventário dos objetos e hashes. Exportar o contêiner não inclui os volumes. Validar a restauração em diretório separado. Uma cópia na mesma VPS não protege contra perda do servidor.
3. **Primeira ativação controlada**. A versão encontrada na VPS pode recusar o esquema após a criação automática de duas tabelas de enquetes. Não reiniciar a versão antiga às cegas. A correção em `approved-schema.mjs` reconhece apenas o par exato e exige o hash aprovado no restante. Não afrouxar essa verificação. Usar a imagem de recuperação já ensaiada se a original não for reiniciável.
4. Só após aprovação explícita, confirmar o commit, atualizar a cópia de segurança, promover a imagem ensaiada sem reconstrução implícita, instalar as configurações revisadas de Compose e Nginx e conferir saúde, HTTPS, login e callback. Manter o volume persistente. Validar o consentimento real com o titular. Não ativar um agendador durante essa transição.
5. Para publicações posteriores, instalar no servidor uma cópia revisada do controlador `deploy/hostinger/release/deploy-approved.sh`. Conferir com `--check` e inicializar o estado com `--initialize` antes de agendar. Proteger no GitHub a criação de tags `vinkulo-prod-AAAAMMDD-HHMMSS`. A tag é um ato explícito de aprovação para o commit exato de `hostinger-producao`. O controlador exige backup, imagem de retorno, prévia e saúde após a troca. Não reutilizar uma tag que falhou.
6. Em falha, suspender novas publicações, preservar também o estado posterior e voltar para a imagem compatível com a configuração anterior. Conferir saúde, contagens, permissões e integridade. Restaurar bancos e objetos como conjunto somente se necessário, com escritas suspensas e após reconciliar dados criados desde o backup. Não sobrescrever alterações recentes automaticamente.

## Diagnóstico rápido

| Sintoma | Verificação |
| --- | --- |
| Início retorna ao login com erro de configuração | Verificar presença do par OAuth no processo em execução e origem HTTPS. |
| Google recusa o retorno | Comparar protocolo, host, caminho e barra final com o cliente Web correto. |
| Conexão expirada | Conferir conta, consentimento, relógio e disponibilidade da chave. Reconectar sem apagar vínculos. |
| 413 ou falha acima de 1 MiB | Conferir PUT, limite da rota no proxy, servidor e Worker. |
| 404 de mídia privada | Conferir comunidade ativa, vínculo, permissão, proprietário e metadados legados. |
| Saúde falha após recriação | Interromper promoção e conferir esquema, volume, ambiente, proxy e imagem de retorno. |
