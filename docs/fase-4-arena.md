# Karaoke Star 2.3 — Arena e gamificação

## Operação

1. Abra a **Arena** no menu antes de preparar o primeiro cantor da rodada.
2. Escolha **Modo livre** (comportamento anterior, todas as formas de avaliação permitidas) ou **Modo competição**. Na competição, escolha uma modalidade: manual, público, técnica ou híbrida. Para público/híbrida, configure o mínimo de votos por apresentação (1–50). Para técnica/híbrida, os pesos atuais de afinação, ritmo e notas são copiados como critério da rodada.
3. Salve as regras. A primeira preparação bloqueia os critérios, inclusive após devolver o cantor à fila ou atualizar a página. A regra não muda durante a rodada. Se os pesos do motor vocal divergirem, aplique os pesos da rodada pela Arena antes de avaliar.
4. Conduza a apresentação como antes: microfone convencional e nota manual, votos reais encerrados ou avaliação técnica válida com referência autorizada. A nota válida de outra modalidade, abaixo do mínimo de votos ou com pesos técnicos divergentes continua registrada, mas fica fora da classificação. A ausência de nota continua sendo ausência de nota; não se cria zero ou nota fictícia. Zero manual é válido.
5. A Arena exibe posições, média, maior nota, conquistas e motivo de exclusão. Em modo livre é possível filtrar a classificação por modalidade; a visualização de todas é recreativa e mistura critérios distintos, sem equivalência competitiva. A classificação é por apresentação, não por identidade do cantor.
6. Com o telão aberto e nenhuma apresentação ativa, envie a classificação a partir da Arena; também pode exibir o pódio do estúdio. O telão distingue placar parcial de resultado final. Ao arquivar a rodada, o telão recebe o resultado final. Consulte as regras e resultados arquivados pelo seletor de rodadas na Arena ou pelo histórico.
7. Uma nova rodada herda os critérios da anterior, desbloqueados para edição antes da primeira apresentação.

## Regras determinísticas

- Ordem decrescente da nota de 0 a 100 efetivamente registrada. Empates compartilham posições (1, 1, 3); nenhum desempate aleatório, pelo nome ou quantidade de votos.
- Conquistas cumulativas de fontes válidas: **Nota máxima** (100), **Estrela 90+** (90–99,9) e **Afinação 95+** (indicador técnico >=95%, apenas técnico/híbrido). Não são pontos extras, e não alteram o ranking. As conquistas são calculadas somente para as apresentações classificadas.
- A nota técnica exige as condições da 2.2.1 (referência autorizada, cobertura, voz detectada etc.). Híbrida continua sendo a média 50/50 da técnica e do público. Não há reconstrução de material melódico ou download de música.
- Os pesos devem coincidir exatamente com os da competição técnica/híbrida. Isso uniformiza a fórmula, não garante dificuldade equivalente entre músicas ou condições acústicas.
- Classificação e conquistas são derivadas das avaliações e regras armazenadas, não são gravadas como notas adicionais. O módulo src/domain/arena.ts concentra a validação e projeção.
- Persistimos as regras e o bloqueio no mesmo schema local karaoke-star:v2, preservando fila, histórico e metadados técnicos. Dados anteriores sem regra são migrados para modo livre. Notas legadas não verificadas permanecem excluídas.
- O placar do telão usa projeção mínima pelo BroadcastChannel existente; apenas nomes, notas, posições, origem, votos agregados e conquistas. A classificação e histórico continuam locais no navegador do anfitrião; não há novo backend, credenciais, dependências ou transmissão de dados de microfone. O convidado continua com a fila e a votação existentes; não recebe um ranking remoto nesta fase.

## Limites e homologação

As notas são recreativas. O modo competição não é certificação de identidade, auditoria antifraude ou garantia de justiça para premiação. O voto é único por credencial, não por pessoa. O anfitrião controla a nota manual, a escolha de referências e a sessão local. A qualidade da captura e a dificuldade da música afetam a avaliação. Não há identificação de cantores pelo nome ou ranking global de pessoas.

Verificar:

- Configurar cada modalidade, iniciar/devolver à fila e testar bloqueio após F5.
- Registrar nota sem votos suficientes, nota de outra modalidade, zero e sem nota; confirmar que são preservadas e corretamente classificadas/excluídas.
- Simular empate e conquistas; arquivar, abrir histórico e confirmar resultado no telão.
- Utilizar sala real e microfone convencional, referências próprias/autorizadas, no ambiente físico habitual. Confirmar PWA e responsividade móvel.
- Executar npm run validate e npm run test:e2e. Os testes usam dados fictícios e player simulado; nenhum áudio protegido é reproduzido.
- Nenhuma chave existente foi modificada. Publicação da 2.3 na main somente após homologação.
