# Karaoke Star — Studio 2.8

Painel de karaokê em português para organizar repertório, cantores e rodadas. A fundação usa Vue 3, TypeScript, Pinia, Vite e funções Netlify. O microfone convencional permanece conectado ao equipamento de som; o navegador pode monitorar uma entrada de áudio sem devolver a voz para a saída.

## Evolução e Harness Engineering

Consulte [documentação viva e roadmap](docs/README.md) e [Harness Engineering](docs/harness/README.md) antes de implementar novas features. O próximo item recomendado é MOB-01 (2.8.1), robustez de sincronização mobile.

## Desenvolvimento

Requisitos: Node.js >= 22.12 e npm.

```sh
npm ci
npm run dev
npm run harness:check
npm run validate
npx playwright install chromium --only-shell
npm run test:e2e
```

Para testar o catálogo via função local, use Netlify CLI (por exemplo, `netlify dev`) com as variáveis do arquivo `.env.example`. O Vite isolado não executa a função; durante a homologação pode utilizar a configuração anterior, além do cadastro manual de vídeos autorizados.

## Configuração do Netlify (após homologação)

O `netlify.toml` define o build (`npm run build`), publicação em `dist` e funções em `netlify/functions`.

Configure no ambiente de runtime das funções:

- `YOUTUBE_API_KEY`: chave nova, com acesso restrito à YouTube Data API e restrições compatíveis com a execução server-side. Não enviar ao frontend nem incluir no Git.
- `YOUTUBE_PLAYLIST_ID`: playlist autorizada para o evento.

Por solicitação do proprietário, a publicação de homologação mantém temporariamente a chave e a playlist públicas originais no index.html. A função Netlify continua sendo preferida; quando não configurada, o frontend consulta apenas metadados pela configuração pública anterior (inclusive fontes adicionais e busca explícita). A chave permanece exposta até a rotação. Depois de homologar: rotacione/revogue a chave no Google Cloud, configure as variáveis da função, remova as duas meta tags de compatibilidade do index.html e a alternativa legada de src/services/catalog.ts, e retire www.googleapis.com do connect-src do CSP. Nenhuma credencial foi rotacionada ou alterada nas contas externas.

## Funcionalidades

- Modo mobile 2.8: controle remoto pelo cantor ou anfitrião, prontidão de ambos, contagem regressiva, áudio mestre Bluetooth e espelhamento silencioso da letra. Consulte [sincronização mobile](docs/fase-9-sincronizacao-mobile.md).

- Modo mobile 2.7: anfitrião com caixa Bluetooth, aprovação de participantes via QR Code, fila alternada, avaliação em cinco critérios, vídeo silencioso sincronizado aproximadamente no celular do cantor e ranking compartilhado. Consulte [modo mobile](docs/fase-8-mobile.md).

- Estúdio responsivo em PT-BR, fila editável e reordenável, catálogo pesquisável, player oficial e histórico local.
- Uma apresentação ativa por vez; quem não tem música pode entrar na fila e escolher depois.
- Notas manual, do público, técnica, híbrida e interativa (modo livre Smart TV), explicitamente identificadas; no modo TV sem avaliação, 75 pontos recreativos de participação, separados da nota vocal e dos critérios competitivos.
- Arena: modo livre ou competição com regras fixadas, classificação por modalidade, mínimo de votos, pesos técnicos, empates e conquistas reais; integração ao telão e histórico.
- Telão em janela independente no mesmo navegador e modo Smart TV em `/tv`, pareado pelo celular via QR Code de uso único. Player exclusivo no telão, identidade do evento e pódio com empates. PWA instalável com cache limitado ao shell.
- Salas interativas com QR Code visível na TV durante a votação, pedidos moderados, fila compartilhada, reações e votação de 1 a 5 estrelas; resultado interativo com celebração visual e classificação.
- Biblioteca híbrida: várias playlists, favoritos, gêneros, listas locais, músicas mais cantadas, pesquisa local e busca explícita no YouTube, vídeos por link, deduplicação e validação de disponibilidade. A sala compartilha uma seleção e recebe sugestões moderadas. A função só retorna metadados.
- O microfone convencional pode ser monitorado, sem gravar, transmitir ou reproduzir a voz pelo navegador.
- Persistência local versionada, com migração conservadora do histórico e da fila antigos. Nenhuma nota aleatória anterior é importada como válida.

## Escopo

A versão 2.2 implementou salas remotas, votação por QR Code, telão independente no mesmo computador e PWA instalável. A versão 2.2.1 acrescentou avaliação vocal local com Pitchy e referências MIDI/JSON autorizadas. A versão 2.3 acrescenta a [Arena e gamificação](docs/fase-4-arena.md). A versão 2.4 acrescenta o [modo Smart TV por QR Code](docs/fase-5-smart-tv.md), sem PC e sem espelhamento. A correção 2.4.1 adapta a reprodução ao viewport da TV, com controles locais apenas quando necessários e retorno ao palco ao término. A versão 2.5 oferece captação opcional do ambiente pelo microfone do celular, estimativa acústica auxiliar quando há referência e sincronização, reações, apuração interativa e celebração visual. A versão 2.5.1 aprimora o [painel lateral e a finalização audiovisual da Smart TV](docs/fase-6.1-experiencia-tv.md), com QR durante a apuração, contagem da nota real e efeitos locais opcionais. A versão 2.5.2 garante [pontuação de participação e celebração sonora por CDN](docs/fase-6.2-pontuacao-celebracao.md) no modo Smart TV. A versão 2.6 acrescenta a [biblioteca musical híbrida](docs/fase-7-biblioteca.md) sem alterar o player oficial nem o modo TV. Não transmite o microfone, não faz isolamento profissional da voz, duetos ou Google Cast. Consulte [modo evento Smart TV 2.5](docs/fase-6-evento-tv.md). Veja [motor vocal e homologação](docs/fase-2.2.1-vocal.md). O fluxo antigo de votação local não é exposto no build. As mídias e imagens legadas permanecem no histórico/repositorio, mas não são publicadas pelo build novo. O aplicativo não baixa, separa nem transforma áudio de vídeos; utilize somente conteúdos que você esteja autorizado a reproduzir.

Veja [telão e PWA](docs/fase-3-tela.md), [salas interativas e homologação](docs/fase-2-salas.md), [arquitetura e operação](docs/fundacao-2.0.md) e [checklist de validação](docs/validacao.md).
