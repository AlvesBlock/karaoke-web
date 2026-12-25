# Studio 2.2 — Telão e identidade do evento

## Passo a passo

1. No estúdio, antes de preparar o cantor, clique em **Abrir telão**. Permita o popup se necessário.
2. No mesmo computador e perfil de navegador, mova a janela para a TV/projetor (modo estender tela do sistema operacional). Clique em Tela cheia na janela.
3. O palco mostra a próxima apresentação, fila, QR da sala interativa (quando aberta), tema e nome do evento. Ao preparar o cantor, apenas o telão instancia o player oficial. O anfitrião mantém os controles de música e voto.
4. Se o navegador bloquear reprodução iniciada em outra janela, clique uma vez em Reproduzir no próprio telão. A fonte de áudio é a janela do telão; configure a saída do computador para a caixa/mesa. O microfone convencional permanece diretamente conectado ao equipamento.
5. Termine a apresentação, registre nota manual ou do público. Use Exibir pódio; quando a rodada é arquivada o resultado aparece automaticamente no telão. Também é possível exibir resultados de rodadas não legadas pelo histórico. Empates compartilham posição, sem desempate artificial. Só são exibidas apresentações com nota real.
6. Em Configurações altere o nome e o tema (violeta, oceano ou dourado). A PWA pode ser instalada por menu do navegador e, quando disponível, botão de instalação.

## Arquitetura

- BroadcastChannel por UUID aleatório, mensagem endereçada a uma única instância. Não carrega credenciais de sala ou dados privados da administração. A tela recebe projeção mínima (nome, próxima fila, resultados, QR) e comandos da sessão ativa. Heartbeat e lease de aproximadamente 5,5 s; sem conexão, o telão remove o player e o anfitrião sinaliza a perda.
- Não abrir/fechar o telão durante uma apresentação; devolva-a à fila antes de trocar o modo. Ao fechar ou atualizar o anfitrião, não há reprodução automática; reabra o telão.
- Telão separado na mesma máquina e navegador, não uma Smart TV independente pela internet. HDMI/monitor estendido é recomendado, inclusive para evitar uma segunda saída de som. O app não remove restrições de reprodução do provedor.
- Manifesto instalável com ícones 192/512 e service worker gerado por build. Cache versionado só de shell estático, nunca de APIs de sala, votos, credenciais de sala, vídeos, áudio ou respostas de catálogo. Navegação prefere rede, fallback para a interface cacheada. Fila/histórico continuam no armazenamento local. Cache local não substitui backup. Nova versão do worker ativa quando as abas antigas são fechadas.
- O catálogo, participação remota e mídia requerem acesso à rede; não há downloads de música. O comportamento de instalação e de autoplay depende do navegador. Sem mudanças nas chaves autorizadas.

## Homologação

- Testar tela estendida com TV/projetor físico e caixa de som no equipamento habitual; conferir volume, reproduzir/pausar, encerramento, QR e pódio.
- Testar fechamento da janela, bloqueio de popup e F5 do anfitrião. Se perder vínculo, devolver a apresentação e voltar ao modo local ou abrir novo telão.
- Instalar no Chrome/Edge/Android/iOS quando suportado, fechar todas as abas e voltar à versão atual em caso de atualização. Testar modo avião após primeiro acesso; apenas interface e estado local devem funcionar.
- Testes automatizados usam exclusivamente player fictício e servidor de salas simulado.
