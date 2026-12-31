# Sincronização leve, limites, documentos e Drive — 31/12/2026

Feito em cópia isolada, com dados fictícios. Sem mudança no banco: tudo usa tabelas que já existem.

## O que foi implementado

| Pedido | Como ficou |
| --- | --- |
| Salvar no celular | O app Android 1.25.0 guarda fotos na galeria (álbum Vínkulo) e documentos em Downloads. O app já instalado passa a baixar QR Code e planilhas por um endereço temporário do Vínkulo. |
| Cor do chat | Seletor próprio, com amostra da conversa. |
| Deslizar entre fotos | Para cima e para baixo na foto ampliada, com uma animação que ensina o gesto. |
| Limites | Oração 3 por hora e 8 por dia; visita 2 e 3; outros 3 e 6. A gestão ajusta e pausa por uma hora ou até amanhã, para todos ou para uma pessoa. Outros envios do site também têm limite por pessoa (`app/lib/send-limits.ts`). |
| Documentos em Ministérios | Quem participa anexa até 20 MB; só quem enxerga o ministério baixa. |
| Entrada | A semana do mural, avisos, próximos eventos, escalas da pessoa e até três orientações fixadas. O histórico vem quando a pessoa pede. |
| Volta | `POST /api/pilot/sincronizar` devolve só o que foi criado, alterado ou removido. |
| Saída | A cópia de navegação sai do navegador ao sair da conta, trocar de comunidade ou perder acesso. Arquivos guardados pela pessoa ficam. |
| Drive | Espaço usado, aviso a partir de 90% e limpeza com escolha e confirmação. Vai para a lixeira, nunca exclusão definitiva. |

## Proteções

- A cópia do navegador só aparece depois que o servidor confirma o acesso. Mudou papel, permissão, ministério ou célula, a cópia inteira deixa de valer.
- A limpeza exige que a marca no arquivo e o registro do Vínkulo concordem, e confere de novo antes de mover. Arquivos da comunidade, compartilhados, de outra conta e listas de Visitantes ficam protegidos. Versão antiga da lista pessoal só sai se a atual abrir inteira.
- Documentos: o tipo vem do conteúdo, macros e páginas são recusadas, e o acesso é conferido a cada leitura.

## Evidências

- Mural com 6.000 publicações: a primeira visita trouxe 25 e a volta sem novidade ficou abaixo de 1,5 KB. Na prévia: 7,4 KB na primeira e 0,6 KB na volta.
- Drive simulado com 3.000 cópias, listado inteiro sem repetir.
- Testes: `sincronizacao-leve`, `limites-e-documentos` e `drive-espaco-e-limpeza`.

## Pendências

- O app 1.25.0 precisa ser gerado e assinado pelo GitHub, e testado em um celular real.
- O Drive foi testado com um Google simulado; falta conferir com uma conta real.
- A lixeira do Google continua ocupando espaço até ser esvaziada pela pessoa.
- Publicar na Hostinger depende de backup e autorização.
