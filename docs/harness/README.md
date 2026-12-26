# Harness Engineering — fluxo permanente

O objetivo não é gerar mais documentação a cada pedido, mas reduzir retrabalho e permitir que Codex implemente features com contexto, critérios de aceite, ferramentas e feedback reproduzíveis. Referência metodológica: [Harness engineering — OpenAI](https://openai.com/index/harness-engineering/). Aplicação adaptada ao porte deste repositório: instruções curtas no AGENTS, contexto navegável, contratos, testes e gates verificáveis; sem serviço adicional.

## Ciclo por feature

1. **Contexto:** ler AGENTS, [índice](../README.md), [arquitetura](arquitetura.md), [backlog](backlog.json), fase histórica relacionada e código/testes reais. Confirmar branch e status; preservar alterações existentes. Reconciliar se não houver Git local.
2. **Especificação:** usar ID do backlog; criar `specs/<ID>.md` a partir do [modelo](spec-template.md). Declarar comportamento, invariantes, ativos afetados, casos negativos, migração, rollback e aceite. Incertezas que mudam contrato ou custo devem ser confirmadas. Status só passa a ready quando critérios forem explícitos.
3. **Implementação em fatias:** escrever teste de regressão primeiro quando possível; domínio/contrato antes de UI quando houver regra nova. Evitar refatoração colateral ou nova dependência. Teste deve falhar antes da correção quando reproduz bug.
4. **Feedback local:** `npm run harness:check`, `npm run validate`, `npm run test:e2e`. Rodar testes focados durante a implementação. Usar mocks para catálogo/player e MemoryStore para concorrência; registrar falhas reais e não mascarar.
5. **Revisão:** confrontar diff com escopo, matriz de segurança e compatibilidade, assertivas e UI. Atualizar docs, decisão e backlog no mesmo PR. Indicar evidências (comando, resultado e limitação), não fabricar aprovação física.
6. **Publicação:** PR pequeno com testes e preview isolado; merge/main e deploy somente com autorização do proprietário. Confirmar SHA de main, CI e site efetivamente publicado. Se CI/deploy não confirmado, declarar pendente. Rollback pelo revert do commit/PR, não reescrever histórico; não apagar dados.
7. **Aprendizado:** se o agente tropeçou, transformar a falha em uma regra/teste/reprodução mensurável. Atualizar contratos e eliminar exceções gradualmente. Registrar débito novo com ID, não expandir silenciosamente os limites.

## Harness executável

`npm run harness:check` roda sem rede e sem credenciais, usando Node e TypeScript já instalado. Verifica links internos de Markdown do novo índice/contexto, IDs/dependências/status e specs do backlog, inclusão dos arquivos unitários no comando de testes, fronteiras de importação do domínio/serviços/stores/backend e limites atuais de arquivos grandes. A CI também executa esse check. **Não é scanner completo de segurança, nem substitui testes.** Exceções históricas estão no script com justificativa, e limites não devem aumentar sem decisão explícita. Ao adicionar teste unitário, inclua-o no `npm test`. O check também falha caso um import relativo verificado atravesse uma fronteira proibida; não substitui análise de imports dinâmicos ou arquitetura em tempo de execução.

## Prompt padrão para próximas features

> Implemente a feature [ID] diretamente no repositório Karaoke Star. Leia AGENTS.md, docs/README.md, docs/harness/arquitetura.md, docs/harness/backlog.json e a especificação correspondente. Confirme baseline/branch, preserve os modos Estúdio, TV e Mobile. Reproduza o caso com teste, implemente em fatias, atualize os docs/decisões/backlog, execute os três gates e relate evidências e limitações. Não altere credenciais, não baixe mídia, não execute migrações destrutivas e não publique na main sem autorização. Se houver conflito de contrato ou infraestrutura, pare e explique a decisão necessária.

Para solicitação nova sem ID, primeiro criar ficha no backlog e especificação; não refazer automaticamente o roadmap. O proprietário continua aprovando ordem, UX e releases.
