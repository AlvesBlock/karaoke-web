# MOB-01 — Sincronização mobile resiliente (2.8.1)

**Estado:** ready para implementação quando o proprietário solicitar. **Dependências:** 2.8.0, baseline e regressões preservadas. Os riscos foram observados em revisão do código e não significam falhas reproduzidas em todos os dispositivos.

## Objetivo

Uma música começa, pausa, reinicia e termina de forma coerente mesmo com rede lenta, player não pronto, refresh, buffering ou bloqueio de autoplay. O anfitrião continua mestre; cantor controla sua vez e nunca gera áudio independente. Não mudar fórmula de nota, fila, catálogo, Smart TV ou dependências de mídia nessa feature.

## Cenários de aceite (obrigatórios)

1. Dois players carregados e confirmação explícita → qualquer controlador autorizado solicita play, countdown único, host confirma estado real; espelho só roda depois da confirmação. Host-cantor confirma apenas uma vez.
2. Segundo aparelho sem prontidão, abandonou sala ou recarregou → prontidão expira/invalida, não iniciar até reconfirmar; UI identifica qual aparelho falta. Decidir modo de continuidade sem cantor só com ação explícita do host e teste de segurança.
3. Pause/restart duplicados, ordem invertida, comando atrasado ou player de apresentação anterior → ignorar/rejeitar com idempotência; jamais ressuscitar apresentação ou confirmar play antes do prazo.
4. Autoplay bloqueado no host → estado recuperável e botão local; cantor aguarda confirmação. Autoplay bloqueado no cantor → orientar toque local, sem liberar áudio. Buffering não deve ser confundido automaticamente com término; espelho pausa quando relógio obsoleto. Não ocultar controles do provedor de forma proibida.
5. Perda de rede e refresh host/cantor → parar de reproduzir quando lease/clock expirarem; reconexão reconcilia estado, reaplica offset autorizado, retoma por ação válida única. Dois clientes com mesma credencial não podem concorrer como mestre.
6. Final natural, fim manual ou skip concorrentes → resultado único, voto já aceito preservado; skip não inventa nota; somente atores autorizados executam comandos. Público não controla transporte.
7. Votos, reações e ranking funcionam durante falhas de player; TV/Estúdio/filas permanecem inalterados.

## Implementação sugerida por fatias

- Criar teste de relógio injetado e tabela de transições/contrato; versionar estado de transporte com revisão monotônica, ID de instância (epoch) e lease de prontidão de cada controlador. Definir tempos inicial e expiração conservadores, documentar e não depender do relógio do cliente para decidir permissão.
- Separar estado desejado/observado (countdown, buffering, blocked, playing, paused) no servidor; idempotência de comando e CAS. Preservar compatibilidade com sessão 2.8 e transição segura para paused após migração.
- Extrair lógica de sincronização do MobileApp em composable testável, sem reescrever UI; usar estado do player oficial, pausar espelho quando autoridade inválida e oferecer correção/feedback. Validar API de mute quando aplicável, manter volume zero. Não forçar autoplay nem sincronizar anúncios.
- Escrever unitários de transição negativa, CAS concorrente, lease/epoch, clock obsoleto, migração e fim idempotente. Estender mock E2E com buffer, autoplay bloqueado, avanço independente e falhas de rede; avaliar relógio no laboratório. Acoplar métricas sem PII: desvios de posição, tempo de espera, reconexões e erros, inicialmente no harness/testes sem serviço externo.
- Executar matriz integral, homologar fisicamente e registrar tolerâncias observadas; sem afirmar precisão musical.

**Meta de laboratório:** nenhum play antes de confirmação e nenhum player não autorizado com áudio; P95 de desvio de posição inferior a 1s após estabilização sem anúncios (meta, não garantia). **Rollback:** reverter PR; schema aditivo, preservar sessão/resultados. Se cliente antigo não entender nova versão, modo de segurança pausa e exige nova confirmação; testar antes de publicar.
