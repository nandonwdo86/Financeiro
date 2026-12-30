# Revisão — fluxo de colaboração e cópia sanitizada

- Autor: Claude
- Data: 2026-12-29
- Revisado: commit `7c34b0b` — COLABORACAO.md, CLAUDE.md, README.md, docs/, .github/, revisoes/, appsscript.json, Code.gs inteiro; Index.html e IndexMobile.html só por busca, nos pontos ligados aos achados

## Parecer
**Precisa corrigir.** O fluxo (branch, revisão, aprovação, teste em cópia) é bom. Mas o passo de publicação pode apagar código da versão vigente, o repositório tem dados reais contra a própria regra 2, e o backend aceita escritas que corrompem saldo ou fatura — precisa resolver antes de qualquer lançamento automático por agente.

Análise por leitura de código (mais `node -c` no Code.gs). Nada foi executado contra planilha.

## Correções propostas

### No que o JF montou
1. [crítica] COLABORACAO.md, passo 8, manda publicar com `clasp push` — cenário: o push substitui o projeto inteiro pelos arquivos locais; `Manutencao.gs`, `setup()`, seeds e o que mais só existe na versão vigente somem, e o README avisa justamente para não fazer isso — sugestão: publicar levando só o diff aprovado para o código vigente (partindo de um `clasp pull` em pasta separada), nunca empurrando a cópia sanitizada.
2. [alta] CLAUDE.md contém dados reais (nomes de cartões/bancos, valor e identificador de um pagamento de fatura, total de gasto de um mês), contra a regra 2 — cenário: qualquer pessoa ou agente com acesso ao repo lê; continua no histórico mesmo se apagado num commit novo — sugestão: sanitizar e reescrever o histórico agora, enquanto há um commit só.
3. [média] `appsscript.json` é o manifesto padrão, com acesso `MYSELF` — cenário: se for publicado por cima, pode tirar o acesso da Pamela ou mudar como o web app roda — sugestão: conferir com o manifesto vigente e documentar que este não se publica.
4. [baixa] Dois fluxos de revisão paralelos (issue/PR + prompt, e arquivos em `revisoes/`), e o prompt não cita `revisoes/` — cenário: parecer e resposta ficam em lugares diferentes — sugestão: escolher `revisoes/` como registro e apontar o prompt e o PR para lá.

### No backend (já existia; vale para o endpoint)
5. [crítica] `validateTransaction_` aceita valor não numérico (`Number('12,50')` é `NaN`, e `NaN<=0` é falso) — cenário: agente envia valor com vírgula e status Pago; o saldo bancário vira `NaN` — sugestão: exigir `Number.isFinite(v) && v>0`, e validar data, status, categoria, cartão existente e número de parcelas antes de qualquer escrita.
6. [alta] Escrita não é tudo-ou-nada: `registerTransaction_` grava a linha antes de `createInstallments_`, e `updateTransaction` apaga as parcelas antes de recriar — cenário: nome de cartão errado gera erro depois de gravar; fica compra sem parcela (ou perde as parcelas) e a repetição duplica — sugestão: validar o cartão e montar as parcelas antes de gravar; no endpoint, chave de idempotência.
7. [alta] `updateTransaction` sempre recria as parcelas, mesmo em compra travada — cenário: fechamento/vencimento do cartão mudou depois; editar só a descrição de uma compra já paga move as parcelas para outra data e o pagamento fica órfão da fatura — sugestão: se cartão, valor, parcelas e data não mudaram, não recriar (só atualizar descrição nas parcelas).
8. [alta] Compra de cartão "Cancelado" continua na fatura — cenário: cancelar pela edição ou por `markTransactionStatus`; os gráficos ignoram, mas as parcelas seguem cobrando no saldo projetado — sugestão: não gerar/remover parcelas de cancelado (respeitando a trava de fatura paga).
9. [média] Conta fixa vencida e ainda não lançada some do "Livre para gastar", dos compromissos e do saldo projetado (`d>now`), mas aparece "Vencida" no painel — cenário: esqueceu de gerar as contas do mês; o sistema mostra mais dinheiro livre do que há — sugestão: incluir as não lançadas do mês corrente com dia já passado.
10. [média] Recorrente com Forma = Cartão (se existir na planilha; a tela não cria) gera lançamento sem cartão e sem parcelas — cenário: marcado como pago, não afeta saldo nem fatura — sugestão: conferir a aba Recorrentes; bloquear ou gerar as parcelas.

### Testes que faltam (em cópia)
- Valor com vírgula, vazio ou texto; cartão inexistente; parcelas não numéricas.
- Editar descrição de compra paga depois de mudar a data do cartão.
- Cancelar compra parcelada e conferir a fatura.
- Conta fixa atrasada sem lançamento × "Livre para gastar".
- Mesmo pedido enviado duas vezes.

## Resposta do outro
<pendente — JF>

## Decisão do Nando
<pendente>
