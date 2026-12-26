# Quality gates e matriz de regressão

Nenhum gate automático equivale a validar caixa física, provedor ou Smart TV real.

| Gate | Comando / procedimento | Critério |
|---|---|---|
| Harness | `npm run harness:check` | Links/registro, fronteiras, inclusão de testes e ratchets corretos |
| Domínio/API | `npm run validate` | Suite Vitest, typecheck e build verdes, sem regressões |
| E2E | `npm run test:e2e` | Chromium com mocks, fluxos em contextos separados e sem chamada a mídia protegida |
| Segurança | revisar diff e contratos | Escopo de papel, token/segredo ausente do diff, CAS, replay, limites, dados mínimos |
| UI | testes manuais responsivos + Playwright | 390px retrato, 844px paisagem, 1440px desktop e 16:9 TV; legibilidade, teclado/foco e sem overflow |
| Física | roteiro abaixo e evidências | Confirmar comportamento no equipamento, ou registrar pendente |
| Release | preview/CI, merge autorizado, site | Confirmar SHA, build publicado, rota da função e comportamento básico sem escrever dados reais |

## Matriz mínima

| Feature tocada | Regressões obrigatórias e cenários novos |
|---|---|
| Transport/player | Estúdio play/pause, tela independente, TV pareamento/autoplay/fim natural, Mobile pronto/início/pausa/reinício, relógio obsoleto; em E2E não há dupla saída audível simulada |
| Fila/sala | Aprovação negada, reordenação, idempotência, alternância com 1/2/3 cantores, remoção sem nota, votação concorrente, expiração, refresh |
| Nota | Zero válido, sem nota, participação discreta, origem, reação sem voto, critérios, mínimo de votos competitivo, empate, fechamento idempotente, sem autovoto |
| Biblioteca | IDs e títulos deduplicados, limite, importação, busca explícita, indisponíveis, autorização, sem arquivos de mídia e sem novas chaves |
| PWA | instalação, atualização, shell offline, sessão online sem simular funcionamento offline de APIs |
| UI | QR legível sem rolagem indevida, contraste, letra sem obstrução, mensagens de erro recuperáveis, teclado e alvo de toque |
| Segurança e escala | Escopo de papel, comando antigo, token inválido, isolamento preview, concorrência CAS, erro/retry sem duplicação; carga em fixture/sandbox, nunca produção sem autorização |

## Homologação física (cada mudança de transporte)

- Celular Android anfitrião, outro Android/iOS quando disponível; TV em navegador real; caixa Bluetooth e microfone convencional conectados conforme fabricante.
- Abrir sala com dois ou mais participantes, aprovar, escolher músicas, testar alternância e comandos por ambos os papéis. Verificar única saída de música e ajuste de letra.
- Forçar bloqueio de autoplay, buffering, pausa nativa, rede intermitente e refresh de cada dispositivo, inclusive troca de cantor. Retomar ou finalizar sem duplicar nota. Testar áudio da celebração conforme preferência.
- Registrar dispositivo, navegador, versão, contexto de rede, passos, esperado/observado e resultado. Não guardar nomes, QR/token, áudio, letras ou dados pessoais no relatório. Distinguir falha de anúncio/provedor de falha do aplicativo.

Baseline histórica 2.8: 67 unitários + 13 E2E e build aprovados; física pendente na confirmação anterior. Números podem crescer. Não reduzir cobertura para obter verde.
