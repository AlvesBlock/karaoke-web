# Fase 5 · Smart TV (Studio 2.4)

## Operação sem computador

1. Na Smart TV, abra o navegador e acesse `https://karaoke-cruz.netlify.app/tv` após o deploy de produção. Para homologação, use o mesmo domínio do Deploy Preview no celular e na TV.
2. Pressione **Iniciar modo TV** com o controle remoto. Escaneie o QR Code com a câmera do celular e abra o link no navegador em que pretende operar o evento.
3. Confirme o pareamento no Estúdio. A fila, identidade, sala do público e pódio são refletidos na TV. A TV não possui o painel administrativo.
4. Prepare uma música autorizada e pressione Reproduzir no celular. O player oficial incorporado funciona exclusivamente na TV. Se o navegador bloquear autoplay, pressione Reproduzir com o controle da televisão.
5. Ligue o microfone convencional na entrada de microfone da caixa/mesa. Encaminhe a música da TV à caixa por saída de áudio compatível (preferencialmente cabeada; Bluetooth depende da TV e pode ter atraso). O app não transmite a voz.
6. Mantenha o navegador do celular em primeiro plano, com internet e tela ativa. Encerre a apresentação, atribua nota manual ou do público e exiba o pódio. Para trocar de anfitrião, desconecte e gere novo QR Code.

## Arquitetura

- `/tv` é a tela receptora Vue, também acessível por `/?tv=1`. O modo de janela local existente (`?tela=...`, BroadcastChannel) permanece disponível.
- O serviço `remote-stage` usa Netlify Functions + Blobs, consistência forte e atualizações condicionais por ETag. Deploy Preview e produção possuem armazenamento independente. Sem dependência ou chave externa nova.
- Convite aleatório de uso único (256 bits); segredo no fragmento do URL, removido do histórico ao entrar no estúdio. Credenciais independentes do anfitrião e da TV, geradas no dispositivo, transportadas por HTTPS no cabeçalho Authorization, armazenadas apenas como hashes no servidor. Não é necessário criar conta. Não compartilhe o QR fora do evento.
- Pareamento expira em 10 minutos enquanto não utilizado; a sessão pareada tem duração máxima de 12 horas. Heartbeats de 1,5 s, lease de 12 s. Em perda de comunicação prolongada, a TV desmonta o player; após reconectar, é necessário iniciar novamente a reprodução. Dispositivo que recarrega a página precisa de novo pareamento. Temporizadores de navegador suspenso podem atrasar a detecção.
- Comandos numerados, associados à apresentação ativa, com confirmação e repetição idempotente. Mudança de apresentação elimina comandos e telemetria antigos. Cada dispositivo consulta por vez e telemetria é limitada à frequência de rede, não à amostragem de 100 ms.
- A projeção contém somente identidade, músicas/nomes necessários, fila curta, votação e pódio; não contém chave de catálogo, credenciais de sala, áudio ou referência MIDI. QR de convidados validado como link do mesmo domínio. Nenhum cache de chamadas da API.
- A fila, regras, histórico e catálogo do anfitrião continuam locais no celular. Não migra ou sincroniza o histórico do computador com outro navegador. Não trocar de navegador durante o evento.

## Pontuação da versão 2.4

**Atualização:** a versão 2.5 oferece análise acústica auxiliar e resultado interativo (ver [fase 6](fase-6-evento-tv.md)). A nota técnica isolada/híbrida oficial continua restrita ao modo local.


O relógio reportado pela TV via internet não é apropriado à avaliação vocal com a precisão necessária. O painel vocal e o uso de nota técnica/híbrida ficam indisponíveis no modo Smart TV. Competições com regra técnica/híbrida não podem iniciar via TV; operação local mantém o motor vocal da 2.2.1 plenamente disponível. Notas manuais, do público, Arena e pódio continuam funcionando.

## Compatibilidade, custo e próximos passos

- Requer navegador moderno com HTTPS, Web Crypto, JavaScript, fetch e player incorporado do YouTube. Testar navegador real da TV (Tizen, webOS, Android/Google TV variam conforme modelo/ano); não é possível garantir todas as TVs. Para TV incompatível, o telão local permanece disponível.
- Transporte por polling (controle normalmente em ~1–3 s, dependendo da rede; não é sincronização de áudio). Cada par conectado pode consumir aproximadamente 4.800 consultas/hora, além de comandos e tentativas de concorrência. Monitorar cotas/custos e implementar política de limitação de criação de sessões, retenção/limpeza física dos Blobs expirados e transporte push antes de exploração comercial. As sessões expiradas não são utilizáveis, mas não há expurgo automático dos registros nesta fase.
- Google Cast é uma etapa separada: requer receptor Web Receiver registrado no Google Cast SDK com ID próprio, origem HTTPS autorizada, dispositivos compatíveis e validação com mídia autorizada. A incorporação oficial do YouTube não garante reprodução pelo receiver nem permite controlar uma transmissão do app YouTube nativo como player do Karaoke Star. Não há botão Cast falso, espelhamento ou extração de streams nesta entrega.
- Referências oficiais: https://developers.google.com/cast/docs/web_sender ; https://developers.google.com/cast/docs/web_receiver ; https://developers.google.com/youtube/iframe_api_reference .

## Homologação

- Testes unitários: autorização, convite único, expiração, projeção validada, concorrência, comandos, telemetria, desconexão e descarte de comandos antigos.
- Playwright: dois contextos de navegador isolados simulando celular e TV, QR real gerado no cliente, catálogo/player fictícios, pareamento, fila, controles, nota manual, pódio e desconexão. Sem reprodução de música de terceiros.
- Homologar em uma TV física: carregamento da rota, leitura de QR (celular e TV conectados à internet), tela cheia e foco pelo controle remoto, autoplay, vídeo autorizado, volume, atraso perceptível, votação, pódio e saída de áudio com microfone convencional. Testar também rede interrompida e novo pareamento.


## Correção 2.4.1 · apresentação em tela inteira

- O modo Smart TV ocupa todo o viewport durante a apresentação, sem o limite anterior de 48vh. Somente o modo remoto muda; o estúdio e o telão local mantêm seus controles.
- A entrada em tela cheia nativa é solicitada com o clique em **Iniciar modo TV**, quando o navegador permite. Em navegadores sem suporte, o player preenche a área útil do navegador por CSS; a barra/sistema da TV depende do fabricante.
- O iframe oficial continua com seus controles e preserva a proporção do conteúdo (barras pretas quando necessárias). Não há zoom ou recorte. Os controles personalizados são ocultados durante a reprodução; nos estados preparado/pausado e em bloqueio de autoplay, o botão Reproduzir na TV permanece disponível.
- Ao terminar naturalmente, a interface retorna ao painel de avaliação, mantendo o player montado para um eventual reinício pelo anfitrião. A fila, o QR Code público e a votação continuam ativos; durante a música, na 2.4.1, o QR era ocultado; na 2.5 a votação aberta reserva uma coluna lateral sem sobrepor o vídeo.
- A tela de pareamento usa layout horizontal em telas paisagem e QR de maior resolução, evitando o corte dos botões em resoluções típicas de televisão.
- Homologação física: conferir tela inteira durante a reprodução e após pausa, vídeo com proporção diferente de 16:9, início manual se necessário, fim natural, retorno à fila/pódio, QR legível e ausência de rolagem. O teste automatizado utiliza player fictício; não testa suporte nativo de Fullscreen API de cada modelo.
