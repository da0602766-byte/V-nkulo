# Vínkulo — candidato de produção na VPS

**Não publicar ainda.** Este é um candidato isolado baseado em GitHub main
75f0e73. Ele não usa `vite preview`. O Worker compilado usa uma ponte HTTP
Node, adaptadores locais SQLite e arquivos, e rotinas agendadas. O Docker
Manager deve executar deploys manuais; não há workflow de publicação automática.
O Sites e a branch main não precisam ser alterados para esta preparação.

## Bloqueios e etapas de liberação

1. Receber do provedor uma exportação consistente do D1 (SQL integral ou
   SQLite autônomo) e uma lista completa de objetos R2 com chaves, tamanhos,
   hashes e metadados. Confirmar as contagens e versão diretamente com a
   origem. Não usar o reset/recuperação parcial do Vínkulo.
2. Transferir os dados e segredos existentes por canal privado autorizado.
   Não colocar nenhum dump, senha, token, arquivo de chave, ou manifestos
   privados neste repositório público. Manter backups criptografados e externos.
3. Restaurar em uma cópia separada restrita. Caso o formato seja SQL,
   normalizar somente a exportação de procedência verificada, em um banco novo,
   preservando o dump original. Não fazer ajustes de dados silenciosos.
   `node deploy/hostinger/verify-backup.mjs /caminho/backup.sqlite`
   inspeciona uma cópia SQLite autônoma em leitura e reporta contagens,
   hash de esquema, índices, gatilhos e restrições. Integridade local não
   comprova completude: comparar independentemente com a origem. Não rodar
   em uma base ativa/WAL. Não registra valores pessoais.
4. A restauração de R2 depende do formato real do inventário. O importador
   offline `import-r2.mjs` valida um manifesto normalizado com formato
   `vinkulo-r2-export-v1`, `objectCount` e `objects` (cada item: `key`, `file`,
   `size`, `sha256`, `httpMetadata`, `customMetadata`). A normalização da
   exportação real deve ser feita somente após identificar seu formato.
   O operador fornece a contagem esperada e o hash SHA-256 do manifesto
   obtidos de origem confiável. O importador recusa sobrescrita, valida
   bytes e metadados, deixa marcador de não aprovação e não acessa serviços
   ativos. Uso: `node deploy/hostinger/import-r2.mjs MANIFESTO SHA256 CONTAGEM DIRETORIO_NOVO`.
   A camada FileR2 espera
   um catálogo SQLite privado existente com tabela:
   `objects(object_key TEXT PRIMARY KEY, object_id TEXT NOT NULL UNIQUE, size INTEGER NOT NULL, http_metadata TEXT NOT NULL, custom_metadata TEXT NOT NULL)`.
   Objetos são arquivos com identificadores UUID, metadados JSON e
   permissões restritas. Comparar cada chave e checksum com a origem,
   incluindo arquivos vazios, nomes especiais e metadados. A recuperação
   de objetos órfãos após interrupções e as políticas de retenção devem
   ser verificadas antes de produção.
5. Conferir a equivalência entre main do GitHub e o commit publicado no
   Sites; são históricos/versões distintas. Executar build, suíte completa
   do projeto, isolamento de comunidades, autenticação, imagens, Drive,
   sessões, notificações, tarefas, agendamentos, R2 e testes de concorrência
   na VPS com dados descartáveis, e depois com cópia real autorizada
   sem chamadas reais para integrações. Evitar envio de notificações,
   alteração de arquivos Drive ou rotinas duplicadas durante homologação.
6. Antes do corte, garantir uma captura final/delta consistentes sem
   perda de gravações. O horário de corte e eventual pausa de escrita
   precisam de autorização; não desligar a origem nesta preparação.
   O Sites não deve continuar aceitando gravações reais ou executando
   integrações compartilhadas após o corte. A evolução pode ser feita
   em ambiente publicado separado com dados isolados.

## Contrato do runtime candidato

A raiz exclusiva de dados deve conter `db.sqlite`, `r2.sqlite`,
`objects/` e `production-approved.json`. O último será preparado somente
após verificação real dos inventários e autorização de ativação; a aplicação
não o gera. Ele identifica o formato vinkulo-hostinger-v1, autorização
explícita e os hashes SHA-256 do esquema aprovado e snapshot de origem.
Nunca use um marcador fictício para forçar inicialização.

A configuração privada fora do Git deve fornecer os valores originais de
AUTH_SECRET, GOOGLE_CREDENTIALS_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
SYSTEM_OWNER_EMAIL, SYSTEM_OWNER_LOCKED_BEFORE, VAPID_PRIVATE_KEY,
VAPID_PUBLIC_KEY, VAPID_SUBJECT, além do domínio HTTPS definitivo via
VINKULO_PUBLIC_ORIGIN e uma nova chave aleatória exclusiva VINKULO_PROXY_KEY.
Outras configurações existentes devem ser inventariadas e preservadas
conforme exportação. Não imprimir variáveis ou copiar valores para o Git.
A configuração de origem e as chaves existentes não são recriadas.

A VPS deve fornecer os arquivos privados nos caminhos definidos no Compose,
com usuário de serviço sem privilégios e permissões de leitura/escrita
apropriadas. A porta 4175 é publicada apenas no loopback. O Nginx de produção
deverá sobrescrever, e nunca confiar em valores do visitante,
X-Vinkulo-Proxy-Key (segredo privado), X-Vinkulo-Client-IP (IP real do proxy
confiável), Host (domínio canônico) e X-Forwarded-Proto (HTTPS).
Gerar e validar a configuração privada e instalar HTTPS somente após
confirmar domínio e autorização. Não inserir a chave em código ou logs.
O acesso direto sem a chave é recusado; a saúde local não expõe dados.

## Evidências e limites

Testes unitários dos adaptadores: `node --test deploy/hostinger/*.test.mjs`.
O verificador de snapshot não cria tabelas nem altera credenciais.
A prova de integração local usou o artefato já publicado disponível em
cópia autorizada e banco descartável: página inicial, login de proprietário,
cookie de sessão e arquivo estático. Não prova compatibilidade integral
com main nem com dados reais. O Dockerfile, a imagem, os adaptadores,
as rotinas, o desempenho e a configuração Nginx de produção ainda precisam
de teste na VPS; não declarar o candidato pronto. Em caso de falha não
promover nem apontar DNS. Backups e rollback precisam abranger dados,
não apenas código: nunca restaurar uma base anterior após novas gravações
sem reconciliar as mudanças.

## Instalação independente e limpa (alternativa à migração integral)

Esta opção não restaura dados, credenciais nem objetos do ChatGPT Sites. A instância original permanece intacta. O proprietário é recriado com o mesmo e-mail/CPF informado privadamente pelo responsável e uma nova senha. As chaves são novas; integrações externas precisam ser reconfiguradas. Não há importação de usuários, comunidades ou sessões antigas.

Na VPS, depois de confirmar que a pasta de persistência existe e que o destino `producao` é novo:

```sh
docker build -t vinkulo:hostinger-producao-candidato "https://github.com/da0602766-byte/V-nkulo.git#hostinger-producao"
docker run --rm -it --network none --user 0:0 -v /srv/vinkulo-migracao/persistencia:/bootstrap --entrypoint node vinkulo:hostinger-producao-candidato deploy/hostinger/bootstrap-fresh.mjs --fresh /bootstrap
```

O provisionador solicita confirmação explícita, nome, e-mail, domínio e, de forma oculta, CPF e senha. Não repita o procedimento sobre um destino existente. Não apague diretórios em caso de erro. Não compartilhe `producao.env`, o arquivo de configuração do proxy, banco de dados ou outros arquivos privados. A instalação aplica migrations, remove exclusivamente as amostras presentes no banco recém-criado, verifica a integridade e insere o proprietário. Os parâmetros do proxy são gerados localmente; somente após validação da aplicação deve ser configurada a publicação HTTPS, com DNS do domínio escolhido. O Compose permanece restrito ao loopback para permitir validação segura antes de exposição pública. Após iniciar a aplicação, use atualizações manuais do Docker Manager mantendo o volume persistente; nunca execute o provisionador novamente durante um deploy.
