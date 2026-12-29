# Financeiro

Sistema pessoal de controle financeiro do casal, em Google Sheets + Apps Script,
com interfaces web desktop e mobile. Repositório privado de versionamento do código.

> A versão vigente e completa é a publicada no Apps Script vinculado à planilha.
> Este repositório guarda uma cópia sanitizada (sem dados pessoais, seeds reais
> nem funções administrativas destrutivas) para histórico, revisão e evolução.
> Não publique por cima da versão vigente sem revisar as diferenças — veja o
> cabeçalho de `Code.gs`.

## Arquivos

| Arquivo | O que é |
|---|---|
| `Code.gs` | Backend Apps Script (versão sanitizada): regras de caixa, competência, faturas, parcelamento, recorrentes, projeções e conciliação |
| `Index.html` | Interface desktop |
| `IndexMobile.html` | Interface mobile |
| `CLAUDE.md` | Memória do projeto: decisões, regras de negócio, armadilhas e incidentes. **Leia antes de alterar qualquer regra** |
| `appsscript.json` | Manifesto padrão do projeto Apps Script (web app) |
| `.clasp.json.example` | Modelo de configuração do clasp, sem o ID real do script |

## Como funciona

- **Fonte de dados:** planilha Google Sheets com oito abas (Lançamentos, Parcelas,
  Cartões, Recorrentes, Categorias, Configuração, FaturaPagamentos, Conciliações).
- **Backend:** `Code.gs`, chamado pelo front via `google.script.run`. Escritas são
  serializadas com `LockService`; leituras usam cache por requisição.
- **Fatura** não é gravada: é calculada agrupando parcelas por cartão e vencimento,
  somando os pagamentos registrados.
- **Competência:** compra parcelada entra nos relatórios parcela a parcela, no mês
  da fatura de cada parcela; pagamento de fatura é saída de caixa, não gasto novo.

## Desenvolvimento com clasp

Pré-requisitos: Node.js, `npm install -g @google/clasp` e a Apps Script API
habilitada na conta Google.

1. Copie `.clasp.json.example` para `.clasp.json` e preencha o `scriptId` real
   (o arquivo real fica fora do Git — está no `.gitignore`).
2. `clasp pull` baixa o código vigente do Apps Script; `clasp push` envia o local.
3. Editar código não atualiza a implantação: publique uma nova versão do web app
   no editor do Apps Script após o push.

⚠️ Antes de qualquer `clasp push`, compare com a versão vigente: esta cópia é
sanitizada de propósito e não deve sobrescrever seeds/funções que só existem lá.

## Regras de ouro

- Nunca ordenar parcialmente a planilha nem inserir colunas no meio das abas.
- Colunas novas só no fim.
- Compra em fatura que já recebeu pagamento não muda cartão, parcelas, valor ou data.
- Backup datado antes de manutenção em massa; restauração testada.
