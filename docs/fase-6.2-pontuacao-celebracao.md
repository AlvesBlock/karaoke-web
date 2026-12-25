# Studio 2.5.2 — finalização garantida no modo Smart TV

## Nota ao concluir

O estúdio usa a avaliação existente: resultado interativo ponderado por votos do público (55%), estimativa acústica válida (35%) e reações (10%), redistribuindo os pesos disponíveis; ou nota manual/modalidade selecionada. Quando nenhuma avaliação fornece nota a uma apresentação **concluída** no modo Smart TV, rende **75 pontos recreativos de participação** (constante, não aleatória). A pontuação é atribuída somente no fechamento; não altera notas anteriores nem converte uma nota zero válida em 75.

A fonte `participation` fica persistida no histórico, discriminada na tela final, pódio e Arena. Em modo livre, participa da classificação recreativa com etiqueta; não qualifica para competição de critérios fixos e não pode ser escolhida como sua modalidade. Não equivale à qualidade vocal, ritmo ou afinação. Apresentações puladas/canceladas e ausência de avaliação no modo local permanecem sem nota. Uma falha de rede no fechamento de votos continua exigindo recuperação/tentativa, para não descartar avaliação real.

A conclusão natural da música no modo livre mantém a janela de 15 s para últimos votos; fecha e registra a apuração automaticamente. A TV revela sempre o número persistido com rufar, impacto, aplausos, felicitações e classificação; a nota de participação mostra explicitamente ausência de medição vocal. Modo competição continua exigindo a conclusão conforme sua regra.

## Áudio

- Prévia CC0 **drumroll.wav** (adriann, Freesound ID 191718) e **Large crowd applause.wav** (Bansemer, Freesound ID 160493), fontes verificadas no CDN Freesound. São efeitos não musicais.
- Arquivos editados e redistribuídos no próprio CDN Netlify em `/audio/reveal-roll-v1.mp3` e `/audio/reveal-finale-v1.mp3` (MP3 44,1 kHz estéreo, aproximadamente 2,8 s e 4,5 s).
- Recorte e normalização com limite de pico para aumentar a presença do som sem saturação intencional. O volume dos alto-falantes/saída Bluetooth permanece sob controle da TV. Créditos e URLs originais: [public/audio/CREDITS.md](../public/audio/CREDITS.md).
- Pré-carregamento na interação local de início/ativação da TV; Web Audio decodifica os arquivos e reproduz uma única vez em cada fase. Em navegador sem Web Audio ou com falha de decodificação, tenta HTMLAudio; em falha de mídia, mantém síntese local mais forte quando Web Audio estiver disponível.
- A preferência explícita de desligar efeitos permanece. Bloqueios de autoplay são restrições do navegador; caso ocorram, é possível ativar o som na própria tela do resultado. Nenhuma nova permissão de entrada ou serviço de áudio externo em tempo de execução. O player da música não é alterado.

## Homologação

Testes de persistência e exclusão competitiva; apuração real preservada; E2E confirma 95 pontos por reação e, em uma segunda apresentação sem votos, reações ou análise, conclusão automática com 75 pontos, arquivos de áudio decodificados e dois disparos por apresentação. Verificar o volume físico e a saída Bluetooth com a Smart TV real.
