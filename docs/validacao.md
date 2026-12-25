# Checklist de validação

## Automatização
- `npm run validate`: Vitest (domínio e função de catálogo), verificação TypeScript e build Vite.
- `npm run test:e2e`: Playwright sobre o build, usando catálogo e player fictícios, sem efetuar chamadas reais a vídeos.
- CI executa esses gates em pushes na main e PRs.

## Homologação manual da main
- [ ] Após homologação, configurar nova chave da Data API e playlist autorizada no ambiente de funções do Netlify.
- [ ] Revogar/rotacionar chave antiga exposta e confirmar restrições/cota.
- [ ] Verificar um repertório com mais de 50 itens, vídeos indisponíveis, busca e reordenação.
- [ ] Testar com mídia de teste própria/autorizada: iniciar, pausar, parar, reiniciar, modo tela cheia, concluir e simular perda de rede.
- [ ] Conectar microfone convencional à mesa/caixa; verificar o áudio independente do app.
- [ ] Testar entrada opcional do computador, negação de permissão, desconexão e encerramento da captura, sem loopback.
- [ ] Verificar resolução desktop, celular, navegação por teclado e legibilidade.
- [ ] Verificar a migração da fila/rodadas anteriores, reload, nota manual ou sem nota e histórico.
- [ ] Após rotação, remover fallback temporário e confirmar ausência de chave no artefato dist. As mídias legadas continuam fora do build.
- [ ] Homologar a versão publicada na main.

## Dados
Não utilizar nota fictícia como avaliação; não enviar voz a terceiros nem reproduzir música protegida em testes.

## Evidência da validação local da fundação (pré-fallback) — 25/12/2026
- 13 testes Vitest aprovados; 2 arquivos de testes.
- TypeScript e build Vite aprovados.
- 3 cenários Playwright aprovados no Chromium (o CDN padrão retornou 403; navegador alternativo local via binário do pacote @sparticuz/chromium, não adicionado às dependências do produto).
- Verificação visual desktop 1440 px e mobile 390 px, sem rolagem horizontal.
- Nenhum arquivo de áudio legado ou chave de API detectados no artefato de build.
- Testes de equipamento físico, catálogo real e reprodução real não foram realizados. Dependem da configuração e homologação manual.

## Evidência do ajuste de homologação
- 16 testes Vitest aprovados (incluindo preferência pela função protegida, paginação alternativa e tratamento de erro).
- TypeScript e build Vite aprovados.
- 4 cenários Playwright aprovados no Chromium, com chamadas de catálogo e player simuladas, incluindo fallback da função não configurada.
- O proprietário solicitou que a credencial pública existente permanecesse no index.html até rotacionamento. A chave não foi alterada; a configuração protegida continua preferencial.
