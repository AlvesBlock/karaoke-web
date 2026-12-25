# Studio 2.1 — Salas interativas

## Operação

1. No estúdio, acesse Sala interativa e crie uma sala.
2. Compartilhe o QR Code/link. Convidados informam nome e consentimento; não precisam instalar app ou criar senha.
3. O participante solicita músicas do catálogo compartilhado. O anfitrião aprova ou recusa. A aprovação importa o pedido uma única vez para a fila existente.
4. Prepare uma apresentação. Abra a votação no estúdio; cada credencial participante pode votar uma vez, escolhendo 1–5 estrelas. O solicitante da apresentação não pode votar nela. A nota parcial não é exibida.
5. Encerre a votação e registre a média (estrelas × 20, arredondada a uma casa decimal) ou use nota manual. Sem votos, a nota fica vazia. O histórico local registra a origem da avaliação e a quantidade de votos.
6. Encerre a sala para bloquear novas operações. A fila e o histórico permanecem no navegador anfitrião.

O microfone convencional segue conectado ao equipamento de som. A sala não transmite áudio, voz ou vídeo aos convidados.

## Arquitetura e limites

- API POST /.netlify/functions/rooms em Node.js, com ações create, join, get, request, decide, sync, openVote, vote, closeVote e closeRoom.
- Netlify Blobs: um documento por sala, leitura consistente e escrita condicional por ETag (compare-and-swap com retry limitado). Deploy Preview usa armazenamento isolado por deploy; produção usa armazenamento do site. Não há novo banco externo nem chave nova no código.
- Link leva somente o UUID da sala. Credenciais aleatórias de 256 bits são geradas no cliente e mantidas no armazenamento local; o servidor armazena apenas hashes. Autorização de papéis e validação de entradas no servidor. A API não inclui tokens, hashes nem votos individuais em respostas (exceto o próprio voto ao participante).
- Atualização por polling a cada 5 s durante votação, 10 s em repouso, 30 s em aba oculta; não é WebSocket. O estúdio continua utilizável offline, mas as ações interativas precisam de internet.
- Limites: 50 credenciais participantes, 150 pedidos por sala, 5 por participante, 500 músicas, 200 entradas de fila, 12 horas de duração. Após expiração, a API bloqueia a sala; isto não apaga automaticamente o blob. A política de expurgo deve ser definida antes de uso em escala (inclusive para dados pessoais).
- O link pode ser repassado. Não há login, identidade verificada, bloqueio por dispositivo ou proteção contra múltiplos navegadores/perfis. O voto único vale por credencial, não por pessoa; não é adequado a concursos com premiação sem controles adicionais. Não há limitação global de criação de salas nesta fase; monitorar consumo/quotas do Netlify e definir rate limits antes de divulgação ampla.
- O navegador anfitrião é a fonte da fila, histórico e credencial; não operar simultaneamente em várias abas/dispositivos. Limpar o armazenamento local perde o acesso ao anfitrião. Se uma prévia for republicada, recriar a sala.
- Chaves legadas permanecem sem alteração conforme orientação do proprietário.

## Homologação

- npm run validate (testes de domínio, catálogo e serviço de salas, typecheck e build).
- npm run test:e2e (fluxo local e integração host/convidados em navegadores independentes com API e player simulados; nenhuma música real reproduzida).
- Na prévia Netlify, criar sala e confirmar que um celular pela rede móvel consegue acessar o mesmo convite, solicitar e votar. Verificar aprovação, atualização de fila, nota real, restauração após F5 e encerramento.
- Avaliar rede instável, lotação, franquia de funções/Blobs, política de retenção e privacidade antes de escalar.
