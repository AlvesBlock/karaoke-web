# Karaoke Star — instruções de contribuição

- Trabalhar incrementalmente, preservar funcionalidades já verificadas e não fazer merge/deploy sem autorização.
- Ler README.md e docs/fundacao-2.0.md antes de alterar regras de rodada, reprodução ou entrada de áudio.
- Manter lógica de sessão no domínio e sincronização do estado na store; manter componentes de UI independentes da API de catálogo.
- Não gerar notas aleatórias nem fingir medição de afinação. Votos reais exigem persistência e validação por sala.
- Não adicionar novas chaves ao Git, ao bundle ou aos logs. A única exceção temporária autorizada pelo proprietário é a configuração pública anterior no index.html; removê-la após rotacionamento. O catálogo utiliza apenas metadados e prefere as variáveis de ambiente da função.
- Não baixar, extrair ou modificar áudio de vídeos. Testes utilizam mocks e mídia própria/autorizada.
- Microfone convencional é o padrão; não ativar entrada, câmera ou retorno de áudio automaticamente.
- Executar npm run validate e npm run test:e2e após mudanças. Documentar bloqueios, decisões e passos de homologação.

## Harness de evolução

- Para novas features, começar por [docs/README.md](docs/README.md), [mapa da arquitetura](docs/harness/arquitetura.md) e [backlog](docs/harness/backlog.json).
- Usar especificação identificada, testes de aceite e registro de decisões em `docs/harness/`; atualizar docs e evidência junto com a mudança. Não avançar fases não solicitadas.
- Executar `npm run harness:check`, `npm run validate` e `npm run test:e2e`. Manter fronteiras, exceções e limites do harness; não enfraquecer gates sem decisão explícita.
- Confirmar aprovação de merge/deploy e distinguir validação automatizada de uso físico real. Ver [quality gates](docs/harness/quality-gates.md).
