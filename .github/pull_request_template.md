<!-- Fluxo completo em COLABORACAO.md. Não apague seções: se não se aplica, escreva "não se aplica" e o motivo. -->

## O que muda

<!-- Uma ou duas frases: o problema e a mudança. -->

## O que NÃO muda

<!-- Comportamentos, regras e telas que continuam iguais. Em especial: sistema vigente intacto até decisão do casal. -->

## Tipo

- [ ] Documentação / desenho (sem publicação)
- [ ] Código (exige revisão do Claude e teste em cópia antes de publicar)
- [ ] Correção de bug
- [ ] Refatoração sem mudança de comportamento

## Regras do CLAUDE.md afetadas

<!-- Caixa × competência, fatura calculada, recorrente como molde, proteção de fatura paga, colunas novas só no fim... Se alguma regra muda, explique e atualize o CLAUDE.md neste PR. Se nenhuma, escreva "nenhuma". -->

## Revisão do Claude

<!-- Cole aqui o parecer completo (aprovado / aprovado com ressalvas / reprovado) ou o link/resumo. Prompt pronto em docs/prompt-revisao-claude.md. -->

- Arquivo em `revisoes/`:
- Parecer:
- Ressalvas aceitas:
- Ressalvas recusadas e por quê:

## Como foi testado

<!-- Testes em cópia, casos cobertos (Pix pago, conta a pagar, cartão parcelado, duplicada, concorrência), resultado. Sem teste, explique por quê. -->

## Riscos e rollback

<!-- O que pode quebrar, como perceber, como voltar atrás (revogar token, republicar versão anterior, reverter commit). -->

## Checklist

- [ ] Diff lido integralmente por quem preparou
- [ ] Sem dados pessoais, valores reais, seeds reais ou segredos no diff
- [ ] Código sanitizado preservado (sem funções destrutivas de volta)
- [ ] Exemplos e testes só com dados fictícios
- [ ] Nada publicado no sistema vigente por este PR
- [ ] Decisão do casal registrada, se a mudança afeta o uso dos dois
