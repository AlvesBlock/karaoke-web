# Mapa de arquitetura — estado real 2.8

## Entrada e dependências

`src/main.ts` escolhe o aplicativo pela URL: `/` Estúdio, `/?sala=…` convidado, `/tv` ou `?tv`/ `?tela` tela, `/?mobile=host` ou `?mobile=<id>` sessão mobile. Vue 3 + Pinia + Vite; backend Node ESM em funções Netlify, Netlify Blobs com consistência forte e compare-and-swap (CAS). Sem autenticação externa nem DB relacional. O PWA gera cache apenas do shell em `vite.config.ts` e `scripts/sw.template.js`; endpoints e mídia externa ficam fora.

| Responsabilidade | Arquivos para começar | Testes existentes |
|---|---|---|
| Fila local/rodadas | `src/domain/session.ts`, `src/stores/session.ts`, `src/App.vue` | `session.test.ts`, `e2e/studio.spec.ts` |
| Salas tradicionais/convite | `server/room-service.mjs`, `src/services/rooms.ts`, `src/stores/room.ts`, `src/GuestApp.vue`, `RoomHost.vue` | `rooms.test.js`, `e2e/rooms.spec.js` |
| TV e telão | `server/remote-stage.mjs`, `src/services/remote-stage.ts`, `stage.ts`, `src/ScreenApp.vue`, `RemotePlayer.vue`, `TvStageRail.vue` | `remote-stage.test.js`, `stage.test.ts`, `e2e/remote-stage.spec.js`, `e2e/stage.spec.ts` |
| Sessão mobile | `server/mobile-session.mjs`, `src/services/mobile.ts`, `src/MobileApp.vue`, `MobileLyricsPlayer.vue`, `StagePlayer.vue` | `mobile-session.test.js`, `e2e/mobile.spec.ts` |
| Catálogo/biblioteca | `netlify/functions/catalog.mjs`, `src/services/catalog.ts`, `src/domain/library.ts`, `src/stores/library.ts`, `LibraryPanel.vue` | `catalog.test.js`, `library.test.ts`, `e2e/library.spec.ts` |
| Pontuação/Arena | `src/domain/arena.ts`, `experience.ts`, `vocal.ts`, `ambient.ts`, `src/services/vocal.ts`, `ArenaPanel.vue`, `VocalPanel.vue`, `MicMonitor.vue`; mobile no servidor | `arena.test.ts`, `experience.test.ts`, `vocal.test.ts`, `ambient.test.ts`, `e2e/arena.spec.ts` |
| Resultado/feedback | `src/domain/celebration.ts`, `TvCelebration.vue`, `src/services/celebration-audio.ts`, `public/audio/CREDITS.md` | `celebration.test.ts`, E2E TV/mobile |
| Player | `src/services/youtube.ts`, `StagePlayer.vue`, `RemotePlayer.vue`, `MobileLyricsPlayer.vue` | E2E com mock oficial da interface |
| PWA | `src/services/pwa.ts`, `vite.config.ts`, `scripts/sw.template.js`, `InstallPanel.vue` | `e2e/stage.spec.ts` |

Componentes de UI ficam em `src/components`. Testes unitários em `tests/`, E2E em `tests/e2e/`, memória simulada CAS em `tests/fixtures/memory-store.js`. Adaptadores finos `netlify/functions/{rooms,remote-stage,mobile-session}.mjs` isolam previews com deploy store. Catálogo consulta metadados; nunca recebe áudio.

## Contratos que não podem regredir

- Identidade de apresentação estável, uma apresentação ativa, fila justa como default e intervenção manual explícita. Não encerrar com nota caso sessão foi pulada/cancelada.
- Atores são identificados por credencial; servidor valida papéis e pertencimento à sala; nunca confiar no cliente para nota, escopo ou identidade. Autovoto bloqueado. Atuais tokens de navegador não certificam pessoas únicas.
- Mobile: estado `preparing → countdown → playing → paused` (retomada passa por countdown), encerramento → `judging` → resultado. `transport.seq` protege comandos, `revision` protege snapshots, `clock.at` é timestamp do host registrado no servidor. Só host confirma clock; cantor pode solicitar comandos e encerrar sua vez. Prontidão bilateral precede início. Jogar comandos antigos fora.
- `mobile-session`: POST com Bearer, `roomId`, `action`; operações de fila, aprovação, `ready`, `transport`, `clock`, `vote`, `react`, `end`, `finish`, `skip`, `close`. Escopo aprovado; CAS; limite 50 convidados / 500 músicas / 200 apresentações / 12 horas. Não é histórico permanente. View atual é snapshot completo.
- Preservar formas de avaliação e origens. Mobile usa média dos cinco critérios (cada um 20%), 90% votos + 10% reações quando ambos, reação se não houver voto, participação 75 sem entradas. TV usa política interativa distinta. Ranking mobile atual usa melhor apresentação e empate; Arena permite regra competitiva fixa.
- Preview não pode alterar produção; migrar dados compatíveis e testar cliente antigo/novo antes de mudanças de contrato. Local storage e Blobs separados. Nenhuma chave nos logs.
- O browser/iframe é fornecedor não confiável para tempos e disponibilidade; capturar somente com permissão explícita. Proibir áudio simultâneo por design; controles nativos do iframe ainda podem existir. Respeitar licenças e autoplay.

## Dívida observada (não corrigida nesta entrega)

| Risco | Evidência no código | Ação |
|---|---|---|
| Alto: prontidão obsoleta | Mobile tem booleans de readiness sem heartbeat individual com lease. `clock` ignora seq antiga, mas não possui identidade de instância/sessão de player | MOB-01: lease, epoch e revisão, falhas simuladas |
| Alto: exposição de chave autorizada temporariamente | fallback em `catalog.ts` e configuração antiga mencionada em README | SEC-01: rotação externa, retirar fallback, verificar bundle |
| Alto: fontes de verdade separadas | Três serviços remotos e estado local com modelos próprios | SES-01: contrato e adaptadores incrementais |
| Médio: custo e tráfego | `MobileApp.vue` consulta snapshot 500ms para host/cantor e 1600ms para público durante música; catálogo vai junto | SCL-01: medir, separar payload, backoff/jitter. A 50 convidados, só público ~31 consultas/s teóricas antes de latência (não é medição) |
| Médio: classificação | Mobile mistura fontes; participação pode superar nota baixa medida; Arena tem modelo diferente | EVA-01: rankings separados e política de evento versionada |
| Médio: retenção | Expiração lógica nas rotas, sem job de limpeza evidenciado no repositório | SEC-01 / LIB-01: política e teste de remoção |
| Médio: manutenção de UI | App.vue 1917 linhas, MobileApp.vue 1193, style.css 4070; lógica de rede na UI mobile | Extrair composables e CSS por módulo em alterações pequenas; ratchet |
| Médio: fronteiras | `domain/library.ts` depende de `services/catalog.ts`; `domain/ambient.ts` depende de tipo de `services/stage.ts`; ciclo sessão/arena | Registrar exceções, impedir novas e remover incrementalmente |
| Médio: observabilidade | Sem suíte de carga real, rastreamento de falhas ou métricas operacionais estruturadas evidenciadas | SCL-01; métricas agregadas e amostra de latência |
| Médio: física | E2E simulado, sem testes Bluetooth/TV real, volume zero por API mas controles nativos do player | MOB-01: validar mute explícito e fallback, matriz física |

As análises são do código e documentação da baseline; não são auditoria de segurança completa nem benchmark. Não foi concedida autorização para rotacionar chaves ou migrar infraestrutura.
