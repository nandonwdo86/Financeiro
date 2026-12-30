# Decisão — branches fix/escrita-segura e docs/publicacao-e-sanitizacao

- Data: 2026-12-29
- Decisão do Nando: aprovados os dois branches, com as ressalvas do JF como ajuste antes do merge do fix.

## Ajustes pedidos no fix/escrita-segura
1. Categoria vazia não passa na validação.
2. Cartão inativo não é aceito (conferir active, além de existência).
3. Teto de parcelas para agente menor que 360 (desenho do endpoint propunha 24; confirmar no endpoint, sem quebrar uso manual legítimo).
4. Parcelas de lançamento cancelado não podem ser contadas por projeções que leem rawInstallments_ direto.

## Próximos passos
- Claude ajusta o fix, JF confere, merge dos dois branches na main.
- Depois: teste em cópia da planilha.
- Publicação no sistema oficial continua ato separado, com decisão do casal.
