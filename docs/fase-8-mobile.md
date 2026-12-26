# Studio 2.7 — modo mobile

## Operação

No menu principal, **Modo mobile**, encerre previamente qualquer apresentação do estúdio/telão. Conecte a caixa Bluetooth ao telefone anfitrião usando o sistema operacional; o app não controla o emparelhamento, não roteia o áudio via Web Bluetooth nem transmite o microfone. O microfone convencional continua diretamente na caixa/mesa. O host reproduz o vídeo no player oficial com áudio e controla a sessão.

1. Crie a sessão, informe nome do anfitrião e compartilhe o QR Code (aba Sala). O visitante informa seu nome e solicita entrada. Somente participantes aprovados recebem catálogo, fila, ranking e permissão de votar.
2. Cada participante escolhe até dez músicas pendentes do repertório compartilhado. O servidor inclui imediatamente cada seleção na fila. A alternância round-robin prioriza cantores diferentes do atual/último e preserva a ordem das músicas de cada cantor. Se apenas um cantor tiver pedidos, pode cantar consecutivamente. O host pode mover/remover itens manualmente (modo manual explícito), restaurar alternância e também cantar.
3. O anfitrião prepara o próximo e inicia o player. No telefone do cantor da vez, **Acompanhar letra** abre o mesmo vídeo incorporado com volume zero. Os convidados que não estão cantando avaliam e escolhem as próximas músicas, sem iniciar vídeo. A visualização de palco permite tela cheia e, na horizontal, painel lateral de avaliação, reações e ranking. Em retrato o painel fica abaixo para preservar a legibilidade do vídeo.
4. A letra precisa estar no próprio vídeo de karaokê ou nas legendas disponibilizadas pelo provedor. O app não raspa, transcreve ou baixa letras/áudio. A sincronização usa posições enviadas pelo host aproximadamente a cada 1,6–2 s, busca de posição em caso de desvio, ajuste do cantor de ±5 s e pausa em caso de relógio obsoleto. Não é sincronização musical de precisão: Bluetooth, anúncios, buffers, relógios, navegador e rede podem causar atraso. Mantenha o host em primeiro plano e o celular do cantor sem som.
5. Ao terminar o vídeo, ou ao encerrar manualmente, os convidados têm dez segundos para votar. O resultado é calculado no servidor, mesmo se nenhum voto chegar. O anfitrião pode antecipar a revelação; pular não gera pontuação. Todos veem nota, critérios e ranking; a celebração sonora reutiliza os arquivos CC0 existentes apenas no telefone do host, quando o navegador libera som.

## Avaliação

Votos de 1–5 estrelas em afinação, letra, animação, interpretação e ritmo. Cada critério tem peso igual (20% da avaliação). A nota dos critérios é a média dos votos multiplicada por vinte; quando existem reações, representa 90% da nota final e a reação 10%. Sem votos, usa-se somente as reações (média da contribuição por participante, limitada a seis por apresentação). Sem entradas, são 75 pontos recreativos de participação, explicitamente identificados, não medição de afinação. Autovoto é bloqueado, cada participante vota uma vez e a classificação usa a melhor apresentação do cantor, preservando empates e modalidade da nota.

## Integração e segurança

Novo endpoint `/.netlify/functions/mobile-session`, com Netlify Blobs separado das salas antigas; previews isolados. Credenciais aleatórias por navegador, servidor valida papéis, moderação, IDs e pontuação; atualizações condicionais (CAS) evitam perder votos. Limite de 50 convidados, 500 músicas compartilhadas, 200 apresentações e sessão de 12 horas. O host pode retornar por credencial local; participantes recuperam acesso no mesmo navegador. Não existe conta permanente ou sincronização entre navegadores do histórico local; resultados ficam na sessão até sua expiração lógica. A sala tradicional, palco Smart TV e biblioteca 2.6 continuam intactos.

## Homologação

- Três celulares, com QR Code, aprovação/recusa, alternância, reordenação e votos simultâneos.
- Anfitrião conectado à caixa, convidado ativo com vídeo silencioso; teste rotação/tela cheia e ajuste de sincronismo; outros convidados não carregam player.
- Aferir Bluetooth real e variação de anúncios/rede antes de uso em evento. A aplicação web não garante sincronização exata nem controle do emparelhamento.
- Executar `npm run validate` e `npm run test:e2e` com eventos e vídeos fictícios; não se baixa ou reproduz conteúdo de terceiros nos testes.
