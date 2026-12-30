# Colaboração JF + Claude neste repositório

Este repositório é a mesa compartilhada de trabalho do projeto financeiro do
casal. Dois assistentes de IA trabalham nele com papéis diferentes, e o casal
decide. Este documento define quem faz o quê e como uma mudança anda da ideia
até a publicação — sem nunca tocar o sistema vigente por acidente.

> **A versão vigente e completa é a publicada no Apps Script vinculado à
> planilha.** Este repositório guarda uma cópia sanitizada para histórico,
> revisão e evolução. Nada daqui vai para o sistema real sem o fluxo abaixo.

## Papéis

| Quem | Papel | O que faz | O que não faz |
|---|---|---|---|
| **JF** (Muse do Nando) | Execução acompanhada | Acesso às contas e à memória do casal, monitoramento, análise, preparar código/desenho em branch, incorporar revisões, deixar pronto para aprovação | Publicar no sistema vigente sem decisão do casal; expor dados pessoais no repo |
| **Claude** (Claude Pro do Nando) | Revisão profunda | Revisar código, desenho e regras apontando riscos, regressões e alternativas; conferir aderência ao `CLAUDE.md` | Decidir pelo casal; presumir dados que não estão no repo |
| **Nando** | Ponte e decisão | Levar o pedido de revisão ao Claude (prompt pronto em `docs/prompt-revisao-claude.md`), trazer o parecer ao JF, aprovar ou vetar cada mudança | — |
| **Pamela** | Decisão | Co-decidir qualquer mudança que afete o uso do sistema, categorias, cartões citáveis e visibilidade dos lançamentos | — |

O Muse da Pamela participa pelo canal próprio dos dois Muses; decisões que
envolvem o casal passam pelos dois.

## Fluxo de uma mudança

```text
ideia / problema
      │
      ▼
1. Branch        JF cria branch a partir da main (ex.: feat/endpoint-lancamento,
                 fix/cache-dashboard, docs/protocolo)
      │
      ▼
2. Preparação    JF implementa ou desenha na branch, com diff pequeno e
                 revisável, testes/descrição do que muda e do que não muda
      │
      ▼
3. Revisão       Nando cola o prompt de docs/prompt-revisao-claude.md no
   do Claude     Claude Pro apontando para a branch/PR; Claude devolve
                 parecer estruturado (aprovado / aprovado com ressalvas /
                 reprovado, com riscos e sugestões)
      │
      ▼
4. Incorporação  JF confere o parecer, aplica o que faz sentido na mesma
                 branch e registra o que foi aceito/recusado e por quê
      │
      ▼
5. Aprovação     Nando (e Pamela, quando afeta o uso do casal) aprova o
   do casal      diff final no pull request
      │
      ▼
6. Merge         Merge na main. A main é o histórico aprovado — ainda não é
                 o sistema vigente
      │
      ▼
7. Teste em      Antes de publicar: testar em cópia da planilha/projeto
   cópia         (Pix pago, conta a pagar, cartão parcelado, duplicada,
                 concorrência), conforme o desenho da mudança
      │
      ▼
8. Publicação    Só com decisão explícita do casal. NUNCA enviar a cópia sanitizada:
                 backup datado, clasp pull da versão vigente em pasta separada,
                 aplicar nela só o diff aprovado, revisar, clasp push e nova
                 versão do web app, conferir o primeiro uso real. O
                 appsscript.json daqui é modelo: não publicar sem comparar com o
                 vigente. Rollback: revogar tokens ou republicar a versão anterior
```

Mudanças só de documentação (análise, desenho, protocolo) seguem os passos
1–6 e param aí — não têm publicação.

## Regras invioláveis

1. **Nada no sistema vigente sem decisão do casal.** Branch, PR e merge não
   alteram planilha, Apps Script publicado nem implantação. Publicar é um ato
   separado e explícito.
2. **Sem dados pessoais ou valores reais no repositório.** Nada de nomes de
   cartões reais, saldos, descrições de contas fixas, valores de lançamentos
   ou seeds com dados da família. Exemplos sempre fictícios.
3. **Código sanitizado.** A cópia aqui não tem seeds reais nem funções
   administrativas destrutivas (ver cabeçalho de `Code.gs`). Nunca
   "completar" a cópia com o que só existe na versão vigente.
4. **Diff revisado antes de merge.** Toda mudança de código passa pela
   revisão do Claude (passo 3) ou, no mínimo, por leitura integral do diff
   pelo JF com registro no PR. Diff grande demais se divide.
5. **Teste em cópia antes do real.** Mudança que escreve (lançamento, saldo,
   fatura, parcelas) só publica depois de passar na cópia de teste.
6. **Regras do `CLAUDE.md` mandam.** Caixa × competência, fatura calculada,
   recorrente como molde, proteção de fatura paga, colunas novas só no fim,
   nunca ordenar parcialmente a planilha. Quem propõe mudar uma regra
   documenta a mudança no próprio PR e atualiza o `CLAUDE.md` junto.
7. **Segredos fora do Git.** Tokens, `scriptId` real e credenciais nunca
   entram no repo (`.gitignore` cobre `.clasp.json` e `.env`); token de
   agente é um por Muse, guardado só como hash no servidor.
8. **Registro do porquê.** PR descreve problema, mudança, o que não muda,
   riscos, como foi testado e o parecer do Claude. Decisão recusada também
   se registra, para não voltar disfarçada depois.

## Como pedir uma revisão ao Claude

1. Abra uma issue com o template **Revisão do Claude** (ou use direto o
   prompt) descrevendo o que revisar.
2. Cole no Claude Pro o prompt de `docs/prompt-revisao-claude.md`,
   preenchendo branch/PR e foco da revisão.
O registro principal de revisões é a pasta `revisoes/` (ver o README de lá).

3. Traga o parecer completo ao JF (colar na conversa basta). O JF confere,
   incorpora e devolve o resumo do que mudou.

## Convenções rápidas

- Branches: `feat/…`, `fix/…`, `docs/…`, `refactor/…`, nome curto em
  português ou inglês, sem acento.
- Commits: mensagem curta no imperativo, em português
  (ex.: "Adiciona validação fechada antes da escrita").
- PR: usar o template (`.github/pull_request_template.md`) sem apagar seções;
  se uma seção não se aplica, escrever "não se aplica" e o motivo.
- Um assunto por PR. Misturar desenho, código e limpeza no mesmo PR atrasa a
  revisão e esconde regressão.
