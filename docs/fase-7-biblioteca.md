# 2.6 — Biblioteca musical híbrida

## Operação

No **Repertório**, a playlist original continua disponível. Em **Gerenciar repertório**:

- Adicione até oito playlists públicas ou não listadas por nome, URL/ID e categoria. Cada fonte importa até 500 vídeos; divida fontes maiores. Sincronize uma fonte ou todas com Atualizar.
- Os vídeos são deduplicados pelo ID. Privados, removidos e vídeos sem autorização de incorporação informada pela API não aparecem. A disponibilidade pode mudar e a API não garante reprodução no dispositivo, região ou conta.
- Pesquise localmente por título, canal e gênero, inclusive sem acentos. A consulta externa **Buscar no YouTube** é explícita, restrita a resultados de karaokê e a vídeos incorporáveis; salve apenas vídeos autorizados. Não se reproduz resultado automaticamente.
- Favorite, classifique gêneros, crie até 24 listas e vincule músicas a elas. Até 500 vídeos podem ser salvos individualmente; os favoritos e listas mantêm a referência independentemente da fonte. **Mais cantadas** conta apresentações concluídas no histórico deste navegador.
- O anfitrião pode salvar um vídeo por URL/ID após confirmação de autorização e verificação de metadados. O cadastro manual de fila continua disponível.
- Escolha a seleção publicada para convidados: repertório, favoritos, uma fonte ou uma lista. A sala recebe até 500 músicas (prioriza favoritos e mais cantadas), sem expor todas as listas privadas do anfitrião. A seleção é atualizada quando o anfitrião altera sua biblioteca; se houver erro ou operação concorrente, o próximo ciclo de sincronização tenta novamente.
- Convidados podem sugerir links fora do repertório compartilhado. Sugestões são pedidos pendentes identificados como tal; o anfitrião deve conferir autorização e reprodução antes de aprovar. O limite vigente de cinco pedidos por convidado permanece. Aprovação insere somente na fila, não na biblioteca.

## Dados e arquitetura

O YouTube segue como fonte de vídeo e o player IFrame existente continua responsável pela reprodução, inclusive no modo Smart TV. Nenhum áudio/vídeo é baixado, processado ou armazenado. A biblioteca versionada é local ao navegador anfitrião, separada das rodadas e salas. Não há login Google, edição no YouTube ou sincronização entre aparelhos do proprietário. A sala compartilha somente IDs e títulos escolhidos.

As fontes e os vídeos salvos são revalidados ao iniciar/retomar o app e periodicamente, com intervalo mínimo de seis horas (atualização manual disponível). O cache de metadados da biblioteca expira em sete dias e é descartado ao retomar o app. Se a rede falhar, os dados ainda válidos permanecem. IDs e anotações pessoais são preservados para futura revalidação.

A função `catalog` admite GET sem parâmetros (fonte original), `playlistId`, `videoIds` (até 50) ou `q` (3–120 caracteres), mutuamente exclusivos. Consulta `playlistItems.list`, `search.list` mediante ação explícita e `videos.list` para verificar metadados e incorporação. O caminho protegido possui orçamento conservador por dia e janela por cliente em Netlify Blobs, com operações condicionais. O orçamento é um limite interno de proteção, não uma medição do saldo real de cota do projeto Google. A configuração pública legada, preservada por autorização, consulta metadados diretamente no navegador e não recebe a proteção do orçamento serverless. A rotação das credenciais e configuração server-side são necessárias para remover essa exceção.

## Homologação

- Importar duas fontes com IDs repetidos, conferir quantidade e exclusão de vídeos indisponíveis.
- Favoritar, filtrar, criar listas, classificar gêneros, recarregar o app e incluir música na fila.
- Salvar vídeo autorizado por link e buscar no YouTube apenas ao acionar o botão.
- Criar sala com seleção de favoritos. Enviar um pedido e uma sugestão externa por outro dispositivo, conferir e moderar.
- Parear Smart TV e confirmar reprodução, votos, reações e celebrações de pontuação já existentes.
- `npm run validate` e `npm run test:e2e` com mocks de metadados e eventos do player.
