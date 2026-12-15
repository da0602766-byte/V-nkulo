# Preparação para verificação OAuth do Google — VÍNKULO

Este guia descreve o fluxo implementado e as verificações administrativas no
Google Cloud Console. Os dados legais que dependem do responsável continuam
identificados nas páginas públicas.

## Estado observado em 30/10/2026

O registro de 30/10/2026, baseado em capturas do proprietário, indica:

- Google Drive API ativada.
- Cliente OAuth Web existente, chamado Vinkulo.
- Público externo e status **Em produção**.
- Nome, e-mail de suporte e logo preenchidos em Branding.
- Central de verificação: marca não verificada; revisão de acesso aos dados não
  necessária para os escopos configurados naquele momento.

O Google registra a publicação do app e a aprovação da marca em campos
distintos. Confira a verificação da marca, os escopos, a propriedade do domínio
e as URLs salvas diretamente no Console.

## 1. Nome do aplicativo

**VÍNKULO** — gestão para igrejas e comunidades.

## 2. Domínio utilizado

`vinkulo.da0602766.chatgpt.site` é o endereço atual usado pela plataforma e
pelo candidato Android 1.24.1. Confira no Console quais endereços aparecem nos
clientes, na marca e nas URLs de retorno. Se o endereço mudar, atualize esses
campos para a origem usada no login.

## 3. URLs necessárias

| URL | Uso |
| --- | --- |
| `https://vinkulo.da0602766.chatgpt.site` | Homepage / Origem JavaScript autorizada |
| `https://vinkulo.da0602766.chatgpt.site/privacidade` | Política de Privacidade |
| `https://vinkulo.da0602766.chatgpt.site/termos` | Termos de Uso |
| `https://vinkulo.da0602766.chatgpt.site/exclusao-de-dados` | Instruções de exclusão de conta e dados |
| `https://vinkulo.da0602766.chatgpt.site/contato` | Contato/suporte |
| `https://vinkulo.da0602766.chatgpt.site/api/auth/google/callback` | Redirect URI (login e Drive usam o mesmo endpoint) |

## 4. Homepage

`https://vinkulo.da0602766.chatgpt.site/` — página pública, sem
login, com apresentação da plataforma e links de rodapé para Privacidade,
Termos, Exclusão de dados e Contato.

## 5. Política de Privacidade

A [Política de Privacidade](https://vinkulo.da0602766.chatgpt.site/privacidade)
explica a autorização separada do Drive, os escopos usados e a política de
dados das APIs do Google. A página também indica como solicitar exclusão.

## 6. Termos de Uso

`https://vinkulo.da0602766.chatgpt.site/termos` — já existe, agora
com uma seção curta referenciando Conta Google/Drive e a página de
exclusão.

## 7. Redirect URIs

Cadastrar no Google Cloud Console, em **APIs e serviços → Credenciais →
[seu OAuth Client] → URIs de redirecionamento autorizados**:

```
https://vinkulo.da0602766.chatgpt.site/api/auth/google/callback
```

Para desenvolvimento local (opcional, só se for testar OAuth localmente):

```
http://localhost:5188/api/auth/google/callback
```

O código monta o retorno com `origin + "/api/auth/google/callback"` e exige
HTTPS, exceto localhost. O Google exige o cadastro da URL completa de retorno
para cada origem usada no login.

## 8. Scopes solicitados

| Escopo | Quando é pedido | Classificação Google |
| --- | --- | --- |
| `openid` | Sempre (login) | Não sensível |
| `email` | Sempre (login) | Não sensível |
| `profile` | Sempre (login) | Não sensível |
| `https://www.googleapis.com/auth/drive.file` | Só quando o usuário clica em "Conectar Google Drive" | Não sensível — acesso por arquivo |

### Fluxo opcional de Planilhas

`app/lib/google-integration.ts` acrescenta `spreadsheets` (sensível) e
`drive.metadata.readonly` (restrito) quando `visitorSheets=true`. A ação
`authorize` em `app/api/pilot/visitantes/planilha/route.ts` inicia esse fluxo.
Confira a necessidade dos dois escopos e os requisitos de verificação antes de
habilitar Planilhas.

## 9. Justificativa de cada escopo

- **`openid` / `email` / `profile`** — identificar quem está entrando
  (nome, e-mail, foto) para reconhecer e vincular uma conta existente no VÍNKULO.
- **`drive.file`** — permitir que o usuário guarde, no próprio Google
  Drive dele, os arquivos que cria dentro do VÍNKULO (fotos de perfil,
  arquivos autorizados, mídia de publicação), em vez do VÍNKULO guardar uma
  cópia própria. O escopo é limitado aos arquivos que o próprio app cria
  ou que o usuário abre explicitamente pelo seletor do Google — nunca ao
  Drive inteiro. Por isso não usamos `drive` (acesso total), que exigiria
  uma auditoria de segurança (CASA) do Google antes da verificação.

## 10. APIs Google necessárias

- **Google Drive API** — para criar pastas, enviar, ler e apagar os
  arquivos que o próprio VÍNKULO gerencia dentro do Drive do usuário.
- O fluxo opcional de Planilhas também exige conferir a Google Sheets API e
  os escopos adicionais. A validação de identidade do login usa o endpoint
  `oauth2.googleapis.com/tokeninfo`.

## 11. Configurações necessárias no Google Auth Platform

No Console (`Google Auth Platform` — antigo "Tela de consentimento
OAuth"):

1. **Tipo de usuário**: Externo (qualquer Conta Google pode entrar).
2. **Nome do app**: VÍNKULO.
3. **Logo**: usar a arte oficial em `/vinkulo-symbol-v2.png`, definida em
   `app/lib/brand-identity.ts`. Ajuste apenas formato/tamanho se o Console exigir.
4. **E-mail de suporte ao usuário**: `da0602766@gmail.com` (confirmado na captura).
5. **E-mail de contato do desenvolvedor**: `da0602766@gmail.com` (confirmado na captura).
6. O registro de 30/10/2026 mostra `da0602766.chatgpt.site` em **Domínios
   autorizados**. Confira o domínio que o Google pede para verificar no Search
   Console. Caso a verificação do endereço hospedado dependa do provedor,
   use um domínio sob controle do responsável.

## 12. Configurações em Branding

- Nome do app, logo e e-mails de suporte (itens 2-5 acima).
- Link da Política de Privacidade: `/privacidade`.
- Link dos Termos de Serviço: `/termos`.

## 13. Audience

- Definir como **Externo** (não é G Suite interno).
- Confira em **Audience** se o aplicativo continua como **Externo** e **Em
  produção**, conforme o registro de 30/10/2026.
- Para um projeto separado em **Testing**, cadastre os e-mails em
  **Audience → Test users**.

## 14. Data Access

- Compare os escopos cadastrados com a seção 8. Confira os quatro de
  login/Drive básico e trate separadamente os dois do fluxo de Planilhas.
- Confirmar a resposta às perguntas de uso de dados do Drive: os dados são
  usados **somente dentro do próprio app**, não são vendidos, não
  alimentam publicidade, e não são usados para treinar modelos de IA
  generalistas.

## 15. Clients

- Um único **OAuth Client ID** do tipo **Web application**, com a origem
  JavaScript e o redirect URI da seção 3/7.
- O login no APK usa o cliente OAuth Web em uma aba do navegador do sistema.
  A Activity registra o retorno `vinkulo://google-login-complete`. A
  configuração Firebase usada nas notificações segue um fluxo separado.

## 16. Processo de verificação da marca

1. Confirmar que Política de Privacidade, Termos, Homepage e as páginas
   de exclusão/contato estão publicadas e acessíveis sem login (itens 3-6
   já cobrem isso).
2. Preencher Branding, Audience e Data Access (itens 12-14).
3. Conferir a propriedade dos domínios exigidos para a marca no
   [Google Search Console](https://search.google.com/search-console), com uma
   conta vinculada ao projeto e controle comprovável sobre o endereço.
4. A publicação em produção já foi confirmada nas capturas de 30/10/2026.
   Concluir a revisão da marca em Branding e usar a opção de envio para análise
   que o Console disponibilizar. Para escopos sensíveis ou restritos, confira
   a etapa de acesso a dados. Se houver rascunho de marca, publique a marca
   após a aprovação no Console.
5. Se o Google pedir o vídeo de demonstração, use o roteiro em
   `docs/guias/GOOGLE_OAUTH_VIDEO_VERIFICACAO.md`.

## 17. O que ainda precisa de ação manual (só você pode fazer)

- [x] E-mail de contato preenchido (`da0602766@gmail.com`), centralizado em
      `app/lib/contact-emails.ts` — as páginas `/contato` e
      `/exclusao-de-dados` leem essa lista automaticamente. Para adicionar
      mais e-mails no futuro, basta incluir a string nesse arquivo; não
      precisa editar as páginas.
- [ ] Preencher `[Razão social / responsável legal a definir]` e endereço
      em `app/contato/page.tsx`, se o Google exigir na verificação.
- [ ] Definir e preencher o prazo de exclusão em
      `app/exclusao-de-dados/page.tsx` (item 4 da página).
- [ ] Confirmar no Google Cloud Console que `GOOGLE_CLIENT_ID`,
      `GOOGLE_CLIENT_SECRET` e `GOOGLE_CREDENTIALS_SECRET` (esses são os
      nomes reais usados no código — não `GOOGLE_REDIRECT_URI` nem
      `GOOGLE_CREDENTIALS`, que não existem no projeto) estão configurados
      como segredo no gerenciador de variáveis do site de produção.
- [ ] Confirmar se `GOOGLE_CREDENTIALS_SECRET` está definida separada de
      `AUTH_SECRET` em produção — hoje o código usa `AUTH_SECRET` como
      reserva se `GOOGLE_CREDENTIALS_SECRET` não existir
      (`app/lib/google-integration.ts`, função `credentialSecret`). Isso
      funciona, mas definir as duas separadamente é mais limpo. **Não mudei
      isso no código** porque trocar a chave de criptografia sem migração
      tornaria ilegíveis os refresh tokens já salvos de quem já conectou o
      Drive.
- [ ] Verificar a propriedade do domínio no Google Search Console (item 16.3).
- [x] Status **Em produção** e público **Externo** registrados em 30/10/2026.
- [x] Manifesto Android do candidato 1.24.1 conferido na [fonte da versão](https://github.com/da0602766-byte/V-nkulo/blob/dcdd898c91d5aa251586b0eee5740ec63c2bd412/Vinkulo-Android/app/src/main/AndroidManifest.xml).
- [ ] Homologar o retorno de login e Drive em aparelho físico com o candidato atual.

## 18. Checklist antes de solicitar verificação

- [x] Login e conexão do Drive são ações separadas no fluxo (código já fazia isso).
- [x] Escopo mínimo usado (`drive.file`, não `drive`).
- [x] Client Secret nunca sai do servidor.
- [x] Refresh token criptografado no banco.
- [x] `state` assinado (CSRF) e cookie `__Host-` seguro.
- [x] Redirect URI usa HTTPS em produção.
- [x] Política de Privacidade e Termos existem e mencionam Google/Drive.
- [x] Página de exclusão de conta/dados existe.
- [x] Página de contato/suporte existe.
- [x] E-mail real de suporte preenchido, confirmado nas capturas e no código.
- [ ] Branding, Audience, Data Access e Clients configurados no Console.
- [ ] Propriedade do domínio verificada no Search Console.
- [x] App publicado (Testing → Production) no Console, conforme captura de 30/10/2026.
- [ ] Enviar a marca para análise e publicar após a aprovação.
- [ ] Escopos reais do Console comparados com login/Drive e fluxo opcional de Planilhas.

## Fontes e limites

- [Escopos do Google Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Escopos do Google Sheets](https://developers.google.com/workspace/sheets/api/scopes)
- [Verificação da marca OAuth](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)
- Registro das capturas de 30/10/2026 no [PR #17](https://github.com/da0602766-byte/V-nkulo/pull/17).
- O prazo de exclusão e o responsável legal ainda aparecem como placeholders
  nas páginas de exclusão e contato e devem ser definidos pelo responsável.
- O estado atual da marca e dos escopos deve ser confirmado pelo responsável no
  Console. A homologação do fluxo com outras contas exige verificação própria.
