# Studio 2.5 · Evento Smart TV sem PC

**Atualização 2.5.2:** [nota de participação e efeitos sonoros por CDN](fase-6.2-pontuacao-celebracao.md) para conclusões no modo TV sem outras fontes.

**Atualização 2.5.1:** [painel lateral permanente, QR nos últimos votos e encerramento audiovisual](fase-6.1-experiencia-tv.md). As regras de pontuação abaixo continuam inalteradas.

## Operação

1. Abra `/tv` na TV, inicie o modo e pareie o celular.
2. No celular, selecione **Ativar votação na TV**. A sala é criada com a identidade do evento, fila e repertório atuais. Não há cadastro de conta; convidados entram via QR e aceitam compartilhar o nome.
3. Prepare uma apresentação. Com a sala ativa, o modo TV tenta abrir a votação automaticamente; se necessário, use **Abrir votação**. A TV mantém vídeo em tela cheia sem votação; quando aberta, reserva coluna lateral com QR Code, votos e reações, sem cobrir as letras. QR de votação é separado do QR de pareamento.
4. Convidados podem votar uma vez (1–5 estrelas) ou reagir com 👍 😄 👏 ❤️ 🔥. As reações aceitas aparecem no telão em alguns segundos, sem exibir o nome do convidado. Limite de seis reações por participante por apresentação, mínimo de dois segundos entre envios, idempotência, autenticação e proteção contra voto/reação na própria apresentação solicitada pela sala. Registros fechados não são alteráveis.
5. Opcionalmente, ative **Microfone do celular** em Análise do ambiente. Calibre em silêncio com a TV e microfone amplificado pausados, posicione o celular próximo do cantor e não junto à caixa. É possível ver intensidade, frequência predominante e clareza, mesmo sem referência.
6. Se houver MIDI/JSON monofônico autorizado vinculado, o motor calcula uma estimativa de correspondência acústica. A referência deve corresponder à versão exata e ao tempo do vídeo. Ajuste o perfil de latência ambiente separado do local. Sem referência ou amostras válidas, não há pontuação acústica.
7. Ao término natural, no modo livre, abre-se a avaliação e inicia-se a janela de 15 s para votos/reações finais. O anfitrião pode aguardar mais votos, concluir imediatamente ou escolher nota manual. Ao concluir, a votação é fechada antes da apuração; se falhar, não é inventada uma nota.
8. O telão exibe a nota, modalidade, posição quando classificada, componentes e até três primeiros classificados. Depois de 15 s retorna ao palco; o anfitrião pode preparar outra música ou abrir o pódio antes disso.

## Regras de pontuação recreativa

Modalidade **Interativa**, disponível em rodadas livres na TV. Os pesos-base são:

| Entrada real | Peso |
| --- | ---: |
| Nota do público (média de estrelas × 20) | 55 |
| Estimativa acústica (se válida) | 35 |
| Reações agregadas | 10 |

A nota é a soma ponderada dividida pela soma somente dos pesos disponíveis, arredondada a uma casa decimal. Exemplo: 80 público, 70 ambiente e 90 reações = 77,5. Só reações = 100% do indicador de reações; só votos = 100% do voto; nenhuma entrada = sem nota. A pontuação de reação é incentivo à participação, não qualidade vocal: 👍 75, 😄 82, 👏 90, ❤️ 95, 🔥 100. Primeiro calculamos a média por convidado e depois a média dos convidados que reagiram, para que um convidado com seis reações não tenha seis vezes o peso de outro. Sem reações não há componente. O mapa é uma decisão de produto, não uma medida científica. A apuração é persistida com componentes/pesos e a estimativa auxiliar (se válida), sem guardar áudio. Competições com critérios fixos continuam em suas modalidades; interativa não é modalidade de competição técnica.

Celebrações: 95+ confetes dourados, 80–94,9 estrelas/confetes, 60–79,9 aplauso visual, abaixo de 60 incentivo; sem nota mostra agradecimento e não inventa pontuação. Classificação usa apenas notas reais, incluindo empates e critérios da Arena. Respeita preferência por movimento reduzido. Não usa som adicional.

## Privacidade e sincronização

- Microfone convencional continua na caixa/mesa. O microfone do celular capta o ambiente somente após permissão; não envia, grava nem reproduz a voz. Desliga ao concluir/cancelar, sair do estúdio, perder conexão ou ocultar a página. Nenhum áudio entra nos endpoints.
- Pitchy detecta o tom predominante do sinal recebido; NÃO separa a voz do acompanhamento e pode medir instrumentos, aplausos e ruído. O resultado é explicitamente recreativo/auxiliar, não prova de afinação do cantor. A nota técnica e híbrida com voz isolada seguem restritas ao modo local.
- A TV informa idade da amostra e RTT observado, sem assumir relógios sincronizados. O servidor informa a idade acumulada da amostra, o celular estima o instante local com RTT/2. Amostras obsoletas, RTT elevado (>350 ms por lado), salto/pausa e comandos não confirmados são rejeitados. Observações são comparadas somente entre duas âncoras contínuas, sem extrapolação. Network polling não garante exatidão; sampleamento atrasado e latência Bluetooth podem impedir o resultado. Mantido limiar de cobertura de 80% e amostras mínimas.
- Polling de sala do anfitrião durante votação passa a ~2 s; telão mantém ~1,5 s. Reações podem aparecer com atraso. Cotas/custo e limitação de criação das sessões devem ser analisados antes de operação comercial. As credenciais existentes não foram alteradas.

## Validação

Testes unitários de timing/interpolação, apuração e restauração, rejeição de dados inválidos, reações autenticadas e limites; Playwright com TV/celular/convidado separados, player fictício e tom de teste isolado; regressões de salas, Arena, PWA, telão local e avaliação vocal isolada. Não há uso de música protegida nos testes. Homologação em TV e microfone reais necessária, especialmente ruído/latência do Bluetooth e leitura do QR à distância.
