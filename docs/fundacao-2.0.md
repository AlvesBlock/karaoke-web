# Fundação 2.0 — decisões técnicas

## Objetivo

Transformar o protótipo original em uma base modular, interoperável e auditável, com prioridade para operação local usando microfone convencional. O proprietário autorizou o merge na main para homologação, com rotação da chave posterior.

## Módulos

- `src/domain/session.ts`: modelo de sessão, invariantes das apresentações, pontuação e arquivamento; funções puras.
- `src/stores/session.ts`: estado reativo Pinia, ações e persistência local.
- `src/services/catalog.ts`: contrato HTTP do catálogo.
- `netlify/functions/catalog.mjs`: integração de metadados da playlist autorizada; credencial no servidor quando configurada, página fixa e sem proxy arbitrário.
- `src/services/youtube.ts` / `StagePlayer.vue`: inicialização assíncrona, controles, erros e descarte do player. O player é carregado apenas quando uma apresentação é preparada.
- `MicMonitor.vue`: captura somente quando o usuário autoriza, análise RMS, encerramento das tracks e do contexto. Não há conexão ao destino de áudio.
- `App.vue`: orquestração do estúdio, repertório, histórico e configuração.
- `src/style.css`: design system próprio e navegação adaptativa.

## Operação do áudio

1. Ligue a saída de som do computador à entrada da caixa/mesa de som. Para uso ao vivo, prefira conexão cabeada quando possível.
2. Conecte o microfone convencional à mesa de som ou à entrada de microfone da caixa. A mixagem da voz e da música acontece no equipamento; não depende do app.
3. Opcionalmente, conecte uma entrada de áudio compatível ao computador e use Testar microfone. O medidor é apenas intensidade, não qualidade vocal ou nota.
4. Não é necessário conceder permissão de câmera ou microfone para usar a fila/player. O navegador não grava nem encaminha a voz.
5. Pare o monitor ao finalizar o teste. A desmontagem da página também desliga a entrada.

## Estado e invariantes

Cada apresentação possui ID único, nome, ID do vídeo (quando definido), status e nota manual opcional. Apenas uma pode estar no palco. Uma apresentação sem música não inicia. Itens ativos ou encerrados não podem ser removidos/reordenados; devolver à fila não atribui nota. A rodada só é arquivada sem itens pendentes ou ativos. O desempate automático não declara campeão. Histórico local não é um banco multiusuário.

Em refresh, o item ativo retorna à fila sem iniciar mídia automaticamente. Dados antigos são lidos em `singerQueue` e `karaoke_rounds`, sem modificar essas chaves. Títulos antigos não são associados a IDs por adivinhação; a música deve ser selecionada novamente. O histórico legado é marcado e suas notas descartadas. Dados da v2 usam `karaoke-star:v2`. Não há sincronização confiável entre abas/dispositivos; opere com uma única aba anfitriã.

## Segurança e limites

- Dados do usuário renderizados como texto pelo Vue, sem innerHTML dinâmico. Validação de nomes/IDs/notas.
- Chave e playlist devem migrar para variáveis de ambiente de funções após a homologação. Temporariamente, a configuração pública original do index.html é usada como alternativa quando a função não está configurada; a chave permanece exposta como na versão anterior. Configure quotas, restrições da chave e rate limiting do endpoint público se necessário antes de uma operação comercial.
- Cabeçalhos de proteção em Netlify, sem captura de câmera.
- Não importamos os áudios de pontuação/aplausos na versão nova. Não há reprodução nos testes.
- Player YouTube oficial, sujeito a permissões/incorporação, anúncios, disponibilidade e restrições do provedor. Não há garantia de vídeo disponível nem processamento de sua faixa de áudio.
- Nenhum segredo real, playlist real ou mídia de terceiros é incluído nos testes.

## Roadmap incremental

1. Homologação da fundação e configuração segura do catálogo.
2. Salas e solicitações/votos entre dispositivos com autorização e deduplicação.
3. Tela independente para palco e sincronização.
4. Gamificação com pontuação determinística baseada em voto real e avaliação técnica apenas com referência autorizada (2.2.1 e Arena 2.3: [critérios e classificação](fase-4-arena.md)).
5. PWA e operação offline limitada a dados permitidos.

Não adicionar serviços externos, contas ou recursos comerciais sem explicitar seus custos e requisitos.
