# Studio 2.5.1 — acabamento da experiência Smart TV

**Atualização 2.5.2:** [pontuação de participação quando não houver avaliação e novos efeitos sonoros por CDN](fase-6.2-pontuacao-celebracao.md). Este documento descreve o comportamento anterior da versão 2.5.1.

## Palco e participação

A lateral permanece presente durante a preparação, reprodução, pausa e apuração. Reúne, na mesma ordem:

- cantor atual e título da música;
- QR Code (somente se a votação estiver aberta), votos e reações recentes;
- próximo cantor e próxima música, ou fila livre;
- controle local de efeitos sonoros.

O vídeo conserva o enquadramento do player original: a lateral é reservada fora do iframe (aproximadamente 25% da largura em uma TV 16:9). Não há zoom, recorte de letras ou sobreposição. Títulos longos têm truncamento a duas linhas; os dados integrais permanecem no estado do estúdio. Na conclusão natural, o vídeo fica oculto, mas permanece montado para permitir reinício. A lateral continua com o QR Code durante a janela de últimos votos, até o encerramento pelo anfitrião.

## Finalização

Após o fechamento e registro da avaliação, a TV revela a nota real de zero até o resultado ao longo de 2,8 segundos, seguida por felicitação de acordo com a faixa:

| Nota | Mensagem | Efeito |
| --- | --- | --- |
| 95–100 | Espetacular! | Troféu, confetes dourados e aplauso intensificado |
| 80–94,9 | Mandou muito bem! | Estrela e confetes coloridos |
| 60–79,9 | Muito bom! | Aplausos e incentivo |
| 0–59,9 | É isso aí! | Incentivo positivo |
| Sem nota | Valeu pela apresentação! | Agradecimento, sem número fictício |

Após a revelação, a modalidade, os componentes válidos, a posição (quando classificada) e os três primeiros da rodada são exibidos. A sequência ainda dura 15 s no telão, contados a partir da recepção do resultado; o anfitrião pode antecipar outra apresentação ou pódio. Não alteramos a apuração ponderada nem o histórico.

## Som

Efeitos originais não musicais: rufar de percussão sintético durante a contagem e aplauso sintético no resultado. Web Audio gera o sinal localmente; não há arquivo de mídia, download, serviço externo, voz gravada, captura ou nova permissão. Amplitude limitada. A saída é a configurada pela TV (inclusive Bluetooth, se selecionado no sistema). O botão Iniciar modo TV tenta liberar o áudio a partir de um gesto local. Quando o navegador bloqueia ou suspende o contexto, o botão Ativar efeitos sonoros permite nova tentativa; em navegador sem Web Audio, todo o resultado visual continua disponível. O botão desliga/religa os efeitos, com preferência local persistida. Mudança de apresentação, encerramento da sessão e desmontagem cancelam o som; snapshots repetidos não o repetem. Preferência de redução de movimento abre a nota de imediato.

## Homologação

Testes unitários para valores reais, mensagens e limites dos efeitos; regressão de navegador TV/celular/convidado com painel e QR em 960×540, 1280×720, 1920×1080 e 3840×2160, QR mantido no encerramento, revelação e efeitos iniciados uma vez. Confirmar legibilidade, scan por câmera real, som na caixa e volume adequado no modelo físico de TV; a compatibilidade audiovisual de cada navegador Smart TV não pode ser garantida por Chromium.
