# Karaoke Star — Plano de evolução 2027

**Baseline:** Studio 2.8.0, revisão da main `edea0861f719b76362f0b61ff0ad9dc239141056`, em 26/12/2026. Proposta técnica, não compromisso de prazo. As versões sugeridas podem ser ajustadas pelo proprietário.

## 1. O produto que existe

O Karaoke Star deixou de ser uma fila de karaokê para PC. É um sistema de eventos recreativos com três formas de operação: Estúdio (local), Smart TV (tela pareada e controle remoto) e Mobile (anfitrião com Bluetooth e cantor com espelho silencioso). Há catálogo híbrido de metadados, listas, favoritos, moderação, alternância de cantores, avaliação coletiva, avaliação técnica com referência autorizada no Estúdio, reações e finalização audiovisual. O QR Code reduz a fricção de entrada. O microfone convencional continua independente do aplicativo.

| Dimensão | Evidência da 2.8 | Próxima lacuna |
|---|---|---|
| Operação | PWA, TV e celulares independentes | Assistente pré-evento, teste de som e retomada |
| Reprodução | Host mestre, contagem e comandos compartilhados | Perda de prontidão, heartbeat e falhas do provedor |
| Sessão | Blobs, credenciais por navegador, CAS e moderação | Contrato comum, reconexão e delegação segura |
| Pontuação | Cinco critérios Mobile, fontes distintas no Estúdio/TV | Política uniforme, origem, cobertura e divisão recreativa/competitiva |
| Biblioteca | Importação de playlists, busca e cache local | Experiência de descoberta e persistência entre dispositivos |
| Dados | Histórico local e resultados remotos com expiração lógica | Exportação, retenção, exclusão e histórico de eventos |
| Engenharia | CI, 67 testes unitários e 13 E2E observados na 2.8 | Cenários de falha, limites arquiteturais, telemetria e critérios mensuráveis |

Não existe transmissão do microfone, isolamento vocal profissional, biblioteca de áudio própria, Google Cast, conta permanente, sincronização musical rígida, ranking global, pagamento ou app nativo. Não declarar como disponível.

## 2. Visão

**Uma sala de karaokê, vários dispositivos, um único palco e uma única fonte de verdade.** Um anfitrião abre evento, seleciona a saída de reprodução (celular/caixa, TV pareada ou computador) e compartilha um QR Code da sala. Participantes ingressam por aprovação, solicitam músicas, acompanham sua vez, avaliam, reagem e veem resultados. Na vez de cantar, o aparelho assume a visão do cantor. O anfitrião tem controle soberano da sessão e pode delegar comandos definidos, sem permitir que vários players emitam música simultaneamente.

Perfis lógicos: anfitrião, coanfitrião revogável (futuro), cantor ativo, convidado aprovado, tela receptora e convite pendente. A tela não é uma pessoa votante. Uma única sala admite múltiplas visualizações; não é necessário substituir o player oficial nem recriar o YouTube.

## 3. Prioridades e sequência de entrega

| Release sugerida | Entrega / ID | Resultado verificável | Depende de |
|---|---|---|---|
| 2.8.1 | MOB-01 — robustez da sincronização | Fail-safe em perda de rede, recarga, buffering, bloqueio de autoplay, troca de cantor e comandos duplicados | 2.8 |
| 2.8.2 | SEC-01 — segurança e operação | Rotação autorizada, revogação de credenciais da sala, limites e observabilidade sem dados sensíveis | 2.8.1; rotação requer proprietário |
| 2.9 | UX-01 — evento pronto para uso | Assistente de configuração, QR estável, preview da fila, estados de conexão e acessibilidade | MOB-01 |
| 2.9.x | SCL-01 — escala mensurável | Polling adaptativo, catálogo separado do snapshot frequente, teste de carga e orçamento de operações | MOB-01 |
| 3.0 | SES-01 — sessão unificada | Mesmo ID e regras por sala para TV/mobile; troca controlada de saída, votação/ranking consistentes | SEC-01, UX-01, SCL-01 |
| 3.1 | EVA-01 — avaliação e show | Política por evento, nota com origem e confiança, rubrica dos cinco critérios, celebração consistente e resultados comparáveis | SES-01 |
| 3.2 | LIB-01 — repertório e memória do evento | Favoritos/listas, sugestões moderadas, gêneros, importação de metadados e exportação de histórico | SES-01 |
| 3.3 | EVT-01 — operação de eventos | Coanfitrião autorizado, convidados revogáveis, relatórios, retomada, acessibilidade e configuração por evento | SES-01, EVA-01, LIB-01 |
| 4.0 (exploração) | NAT-01 — integração profissional | Prova de conceito nativa/recepção TV e mídia licenciada com avaliação técnica autorizada; decisão de continuar ou não | Dados de uso; licenças; EVT-01 |

**Recomendação imediata:** 2.8.1, não lançar novas animações/duetos/login antes de validar o relógio mestre no ambiente físico. Em paralelo, preparar a rotação da chave existente; não expor novas credenciais. A rotação e remoção do fallback dependem da configuração de produção, não de uma mudança silenciosa.

## 4. Por que a sessão única é a inflexão da 3.0

Hoje `room-service.mjs` guarda votação/pedidos, `remote-stage.mjs` cuida do pareamento e transporte Smart TV e `mobile-session.mjs` mantém sua própria fila, participantes, votos e transporte. Estúdio usa store local. Mesclar diretamente cria risco de migração, corrida e regressão. Primeiro definir um contrato versionado comum com `sessionId`, `performanceId`, IDs de atores, papéis, sequência de comandos, revisão do estado, origem da nota e invariantes; depois extrair regras puras e adaptar modos por fatias. Não migrar automaticamente resultados antigos nem substituir armazenamento sem decisão registrada.

Arquitetura-alvo: UI por projeção de papel → cliente de sessão/transport → comandos e domínio de evento → adaptador de armazenamento. Reutilizar Vue/TypeScript e Netlify enquanto as medidas sustentarem a escolha. Estado de apresentação é compartilhado; preferências individuais ficam locais. Histórico remoto persistente só com política de retenção, exclusão, autorização e consentimento. Sem contas obrigatórias para participar.

## 5. Produto e métricas a medir

Metas iniciais propostas (não medidas hoje):
- Time to first song: menos de 90 s para anfitrião familiarizado com repertório e equipamento já pareado.
- Zero reprodução audível fora do mestre em cenário controlado; atraso observado separadamente para rede, buffer, anúncio e saída Bluetooth. Para laboratório sem anúncios, buscar P95 de desvio de posição inferior a 1 s após estabilização; não prometer latência acústica exata.
- Sessão preservada após refresh; nenhum voto duplicado, perdido ou aceito sem autorização em testes de concorrência.
- P95 de resposta abaixo de 500 ms em cenário de carga acordado (começar por 10/25/50 convidados); medir contagem de chamadas, bytes e custo antes de definir infraestrutura.
- Sucesso de início, bloqueios de reprodução, reconexão, erros de catálogo e finalizações concluídas; métricas agregadas, sem tokens, nomes, áudio ou letras.

## 6. Decisões de produto

- Nota 75 de participação é incentivo, não afinação. Separar classificação competitiva e recreativa; não gerar nota aleatória. Voto popular em cinco quesitos também não é uma medição acústica.
- Avaliação técnica exige referência autorizada, voz suficientemente isolada, alinhamento e cobertura; captar som da caixa e microfone ambiente não torna a nota precisa. Mostrar indisponível quando faltar evidência.
- A letra permanece no vídeo incorporado, em legendas permitidas ou em material fornecido/licenciado. Não extrair faixas, contornar anúncios ou restrições de incorporação. O navegador não comanda o Bluetooth diretamente.
- App nativo/Cast, duetos remotos, catálogo licenciado e monetização são hipóteses, não escopo imediato. Validar demanda, custo, direitos e latência antes de prometer.
- Não adicionar microsserviços, banco, autenticação externa ou dependências por antecipação. Medir gargalos e registrar decisão.
- Preservar a experiência de karaoke familiar: operação rápida, letra legível, ranking, participação sem cadastro e feedback positivo.

Consulte o [backlog operacional](harness/backlog.json), a [especificação MOB-01](harness/specs/MOB-01.md) e os [gates](harness/quality-gates.md).
