# Registro de decisões (ADR leve)

## ADR-001 — Incremental, não reescrita (proposta de evolução, 26/12/2026)

Manter Vue/TypeScript/Netlify e modos atuais enquanto as métricas sustentarem. Sessão unificada será introduzida por adaptadores de compatibilidade. Alternativas: reescrever em plataforma nativa ou substituir storage agora; rejeitadas por custo e risco antes de comprovar gargalo. Reavaliar na fase SES-01.

## ADR-002 — Um áudio mestre (vigente na 2.8)

Host confirma relógio real; cantor envia comandos e espelha letra silenciada. QRs, votos e controle são dados, não streaming de mídia. Bluetooth é gerenciado pelo SO. Não garantir sincronismo acústico por causa de latência e anúncios. Reavaliar com medições e mídia autorizada.

## ADR-003 — Nota com origem (vigente; evolução proposta)

Participação fixa é recreativa; não equivale a avaliação vocal. Não inventar score técnico. Preservar resultados históricos e política de cada evento. EVA-01 deve especificar comparabilidade e migração.

## ADR-004 — Chave legada (exceção temporária existente)

Proprietário determinou preservar a configuração pública até rotacionamento. Não replicar valor, não introduzir outros segredos; remover fallback somente em SEC-01 com configuração protegida verificada. Não alterar chave nesta entrega documental.

## ADR-005 — Harness leve (26/12/2026)

Documentação navegável, registro estruturado e script de guardrails sem rede, executado na CI. Ratchets tratam dívida existente como exceção, não permitem crescimento silencioso. Nenhuma mudança de runtime, versão ou dependência. Novos limites/regras precisam de justificativa no PR.
