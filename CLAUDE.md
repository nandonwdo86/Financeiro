# Sistema Financeiro Pessoal — contexto do projeto

Controle financeiro pessoal de um casal, rodando inteiramente em **Google Apps Script**
vinculado a uma planilha do Google Sheets. Sem framework, sem build step — três arquivos
são o projeto inteiro.

## Arquivos

- `Code.gs` — todo o backend. `doGet` serve a interface (`Index` ou `IndexMobile`,
  conforme `?view=mobile`) com `addMetaTag('viewport', ...)` (ver Armadilhas #7 e #8); o
  resto são funções chamadas via `google.script.run`. Não existe `doPost` (WhatsApp removido).
- `Index.html` — interface desktop. Identidade visual "papel/tinta": fundo `--paper`
  (#f7f4ee), `--ink` (#1a2e35), acento `--teal` (#2d6a6e), `--brass`, `--rose`. Tipografia
  Space Grotesk (números/títulos) + Inter (corpo).
- `IndexMobile.html` — interface mobile, servida quando a URL tem `?view=mobile`
  (o `Index.html` detecta mobile e redireciona sozinho no carregamento). Identidade
  visual diferente da desktop, de propósito: azul de app bancário (`--pri:#123F6D`,
  `--pri2:#2267B5`), gradiente no cartão de saldo, sombras, cartões flutuantes. **Isso é
  intencional** — o usuário viu as duas lado a lado e escolheu essa para o mobile
  especificamente, mantendo a desktop como está.

Não há testes automatizados nem CI. Validação de sintaxe é manual: copiar `Code.gs` para
`.js` e rodar `node -c`, e extrair o conteúdo de `<script>` de cada HTML pra validar como
JS puro.

## Planilha (abas e por que cada uma existe)

| Aba | Papel |
|---|---|
| Lançamentos | toda transação real. Colunas por posição (índice 0-based): `0 ID, 1 Data, 2 Tipo, 3 Descrição, 4 Categoria, 5 Forma, 6 Cartão, 7 Parcelas, 8 Valor, 9 Status, 10 Data Pagamento, 11 Observações, 12 Criado em, 13 Atualizado em, 14 Tag, 15 RecorrenteID` |
| Parcelas | uma linha por parcela de compra no cartão. A fatura só "existe" como agrupamento calculado (`buildInvoiceLedger_`), não é uma entidade armazenada |
| Cartões | `ID, Cartão, Vencimento, Fechamento, Ativo` — **não tem limite nem últimos dígitos** (decidido não implementar) |
| Categorias, Recorrentes, Configuração, FaturaPagamentos, Conciliações | auxiliares |

**Nunca reordene ou insira coluna no meio de um cabeçalho existente** — o código inteiro
lê por índice posicional (`r[8]` é sempre Valor, etc). Coluna nova sempre vai no fim, e
`upgrade()` adiciona o cabeçalho na planilha real sem apagar dados.

## Conceitos que não são óbvios pelo nome

- **Fatura é accrual, não é debitada na compra.** Uma compra no cartão vira N linhas em
  Parcelas; o saldo bancário só é afetado quando a fatura (ou parte dela) é paga
  (`FaturaPagamentos`). Ver `buildInvoiceLedger_` e `cashEffectFromRow_`.
- **Recorrente é molde, Conta fixa é o molde materializado.** A aba Recorrentes nunca
  vira despesa sozinha. O painel "Contas fixas do mês" (`getFixedBillsMonth`,
  `generateFixedBills`, `payFixedBill`) cria o lançamento real, ligado ao molde por
  `RecorrenteID` (coluna 15 de Lançamentos). O casamento entre um recorrente e o
  lançamento do mês é feito primeiro por `RecorrenteID`, e só cai em comparação de
  descrição+categoria para lançamentos antigos sem esse vínculo — **nunca reintroduza
  varredura linear aqui**, foi o que derrubou o dashboard uma vez (ver Armadilhas).
- **Valor variável** (`Recorrentes.Variável`, coluna 11): quando marcado, a previsão usa
  a média dos últimos 3 pagamentos reais em vez do valor cadastrado
  (`expectedRecurringValue_`). Existe pra água/luz/combustível, que oscilam mês a mês.
- **Tag/Projeto** (coluna 14 de Lançamentos): campo livre, independente de Categoria.
  Serve pra somar tudo de um evento (ex. "Viagem Fortaleza") que atravessa várias
  categorias reais.
- **`Parcelas.Status`/`Data Pagamento` (colunas 8/9) são um campo legado, não a fonte da
  verdade.** `payInvoice()` nunca escreve nessas colunas — ele só grava em
  `FaturaPagamentos`. Quem calcula "quanto dessa fatura já foi pago" é
  `buildInvoiceLedger_()`, somando `FaturaPagamentos` (pagamento moderno) com parcelas
  antigas marcadas `Pago` (`legacyMap`, só conta se a fatura ainda não tem nenhum
  pagamento moderno). O status "Pago"/"Parcial" que aparece por parcela em
  `getInvoiceDetail` é **calculado na hora** (aloca o total pago da fatura pelas parcelas
  em ordem), não lido da coluna Status. Nunca assuma que `Parcelas.Status==='Pago'`
  reflete a realidade de uma fatura paga pelo fluxo moderno.

## Armadilhas já mordidas (não repetir)

1. **Datas com dia fixo em mês curto.** `new Date(y, m, 31)` em fevereiro "transborda"
   pro mês seguinte. Toda construção de data a partir de um dia configurável (vencimento
   de cartão, dia de recorrente) **tem que** passar por `dateForDayOfMonth_(y, m, dia)`
   ou `dateByMonthOffset_(y, m, deslocamento, dia)` — nunca `new Date(y, m, diaCru)`
   direto, nunca `.setMonth(x+1)` num objeto Date que já tem um dia de vencimento fixado.
2. **Cache de requisição precisa ser limpo em toda escrita.** `withLock_` já faz isso
   (`rcClear_()` antes e depois). Qualquer nova função de escrita **tem que** passar por
   `withLock_`, senão uma leitura dentro da mesma execução pode usar dado cacheado velho.
3. **Nunca faça matching de recorrente por descrição de forma ampla/multi-mês.** Isso já
   causou uma regressão que rodava ~1,4 milhão de operações por carregamento do
   dashboard (varredura linear de ~1.200 lançamentos, repetida por mês × recorrente). A
   solução foi um índice (`recTxIndex_`) montado uma vez por requisição.
4. **[ATUALIZADO 2026-10-17: parcelado entra só a parcela, ver "Parcelado entra só a parcela"] Categoria de gasto no cartão é por competência (data da compra), não por saldo em
   aberto da fatura.** Já cometemos o erro de calcular "gasto por categoria" a partir do
   saldo não pago da fatura — isso faz o gasto sumir do relatório assim que a fatura é
   quitada. A regra correta está em `categoryBreakdownRange_` e no bloco equivalente de
   `getDashboardData`.
5. **Publicar mudança não atualiza a URL sozinho.** No Apps Script, editar o código e
   salvar não é suficiente — é preciso ir em Implantar → Gerenciar implantações → editar
   a implantação ativa → Versão: Nova versão → Implantar. Só "Nova implantação" (que
   troca a URL) é o erro comum.
6. **`getInvoiceDetail`, `getDashboardV2`, `searchTransactions` etc. sempre devolvem
   objetos com todos os campos que o frontend espera** — ao adicionar um campo novo,
   adicionar em AMBOS os frontends (desktop e mobile chamam as mesmas funções de
   backend, mas às vezes só um deles lê um campo específico; verificar os dois antes de
   remover algo do retorno).
7. **O HtmlService ignora `<meta name="viewport">` escrito no HTML.** Sem
   `addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover')` no
   `doGet`, o celular assume ~980px e encolhe tudo (era o motivo do "só fica bom com zoom
   200%"). A página roda dentro de um iframe do Apps Script: `location.replace()` no
   `Index.html` só troca o iframe, não a URL visível. O redirecionamento desktop→mobile
   atual (script na linha 1 do `Index.html`) é client-side; se não funcionar no celular,
   abrir o link com `?view=mobile` direto. **Pendente:** a versão com
   `createTemplateFromFile` + `appUrl` + `window.top` descrita antes NÃO existe no código.

8. **Não travar o viewport mobile em `width=412`** (nem qualquer largura fixa), mesmo
   sabendo que só o Samsung S25 Ultra do casal acessa o app. `width=device-width` já
   renderiza exatamente 412px CSS nesse aparelho — travar o número quebraria o respeito a
   zoom/fonte grande do Android, que é um requisito original do projeto.
9. **Editar/excluir compra de cartão cuja fatura já tem pagamento corrompe dados.**
   Implementado em 2026-10-13: `transactionHasPaidInvoice_(txId)` (fatura com `paid>0`).
   `updateTransaction` bloqueia mudar cartão, parcelas, valor ou data (descrição, categoria,
   tag e observações seguem livres) e `deleteTransaction` bloqueia a exclusão. O mobile
   desabilita esses campos quando `getTransaction().locked` é verdadeiro.
10. **Nunca usar `new Date().toISOString()` pra descobrir o mês/dia "de hoje" no cliente.**
   `toISOString()` converte pra UTC — no fuso do Amazonas (UTC-4), abrir o app entre ~20h
   e 23h59 fazia o boot do mobile pedir o mês errado ao backend
   (`getMobileBootstrap(new Date().toISOString().slice(0,7))`, corrigido em 2026-09-17
   pra `localDateTimeValue().slice(0,7)`, que já usa os getters locais do `Date`). Mesma
   regra vale pra qualquer data nova que for computada no cliente.

## Decisões já tomadas (não reabrir sem motivo novo)

- Sem limite de cartão / últimos dígitos.
- Sem integração com WhatsApp — código removido do `Code.gs` (doPost etc.).
- Sem divisão em múltiplos arquivos `.gs`/`.html` parciais.
- Gráfico "Saldo realizado e projetado — 13 meses" removido (cálculo mais caro).
- Mobile usa identidade azul bancário própria; desktop mantém "papel/tinta".
- Mobile (2026-10-12): redesign completo B — tokens `--pri #123F6D`/`--pri2 #2267B5`, ícones
  SVG (`ICON_PATHS`), modo escuro, safe-area, inputs 16px. Gráficos continuam no Início
  (tocar mostra detalhe; tocar de novo abre o mês). FAB "+" e `moreSheet` ainda EXISTEM.
- Dashboard (2026-10-12), desktop e mobile: gráficos redesenhados (dataviz skill, cores
  validadas): Gastos no ano empilhado Cartão × Conta/Pix, acumulado com linha-guia,
  categorias como lista clicável (`drillCategory_`), tooltip, "Ver em tabela".
  Cores desktop `--c1 #0093a3`/`--c2 #b5710c`; mobile `#2267B5`/`#C97A00`.
- "Pago no mês" = contas Pix/conta marcadas Pagas + pagamentos de fatura do mês
  (`paidAccounts` + `paidInvoices`), com detalhamento no KPI.
- Projeção de 12 meses: coluna "Contas a pagar" = recorrentes + contas fixas geradas.
- KPIs clicáveis (`kpiGo`); relatório de fatura estilo extrato; conciliação aparece no saldo.
- Categoria por competência (data da compra) — ver Armadilha #4. (parcelado: só a parcela, desde 2026-10-17)
- Histórico: status de compra no cartão = status da fatura (`cardTxStatusMap_`:
  Pago/Parcial/A pagar), não o da parcela legada.
- Contas fixas por `RecorrenteID`, índice `recTxIndex_`, valor variável = média dos 3 últimos.
- Datas seguras (`dateForDayOfMonth_`, `dateByMonthOffset_`) em todos os pontos.
- Boot mobile usa `localDateTimeValue()` (fuso), não `toISOString()`.
- `payInvoice` usa `inv.dueISO` (não a data em texto pt-BR — causava "Data inválida").
- Uma conciliação com sinal invertido está CORRETA (confirmado pelo usuário).
- Mantidos como estão: Variável nos recorrentes e categoria "Outros".

## Pendências reais no código

- Tela `#graficos`, formulário com chips e "Mais detalhes" no mobile: não existem.
- Redirecionamento desktop→mobile é client-side simples (ver Armadilha #7).
- Conciliar uma fatura de cartão pendente (precisa do PDF do banco; usuário envia quando quiser).
- Arquivar (usuário, no Google Sheets) as abas antigas: Dashboard, Importacao_2026,
  Resumo_Importacao, Duplicidades, Datas_Corrigidas, Parcelas_Historicas. Nenhuma é lida pelo código.

## Regras de design do mobile (OBRIGATÓRIAS — IndexMobile.html)

Sistema único de tokens. Nunca usar hex solto, `font-size` em px solto nem cor fixa em CSS ou
em HTML gerado por JS: sempre `var(--token)`. Ao criar componente novo, testar nos dois temas
(claro e escuro). Modo escuro redefine só os VALORES dos mesmos nomes de token.

- **Superfícies**: `--bg` fundo da tela → `--sf` cartões/itens/folhas → `--sf2` campos e blocos
  internos. Bordas `--bd`, divisores `--dv`. Em escuro, o "tint" é mais CLARO que a superfície
  (nunca mais escuro, senão vira um buraco).
- **Texto**: `--tx` principal, `--tx2` secundário, `--mut` terciário/ícones inativos.
- **Ação e link**: fundo de botão primário `--pri2` (texto branco); TEXTO de link/aba ativa/ícone
  de ação usa `--link` (azul claro em escuro). `--pri` é só marca (cabeçalho do saldo), nunca texto.
- **Semânticas** (cor do texto/valor + fundo suave): receita/pago `--inc`/`--incl`; despesa/
  vencido `--exp`/`--expl`; atenção/pendente `--wrn`/`--wrnl`; informação/parcial `--link`/`--pri-100`.
  `--red/--green/--amber` são só apelidos desses tokens.
- **Gráficos**: `--c1` (Cartão) e `--c2` (Conta e Pix), grade `--grid`; tooltip `--tipbg`/`--tiptx`/`--tipmut`.
- **Tipografia** (fonte única `--fs` = Inter): `--t-xs` 11.5px (meta, selo, eixo, rótulo de aba),
  `--t-sm` 12.5px (rótulo, legenda, texto de apoio), `--t-md` 14px (corpo, título de item, botão,
  valores de lista), `--t-lg` 16px (título de seção/folha, campos — 16px evita zoom no iOS),
  `--t-xl` 20px (valor em destaque de KPI/folha), `--t-hero` 26px (número-herói de gráfico),
  `--t-display` (saldo principal). Pesos: 500 apoio, 600 rótulo/botão/título de item, 700 valores
  e títulos. Números sempre `font-variant-numeric:tabular-nums`.
- **Forma**: raios `--r-sm/md/lg/xl`, sombras `--sh1/--sh2`. Alvos de toque ≥ 44px.
- **Listas** (`.list`) usam `minmax(0,1fr)` e `.item{min-width:0}`: texto longo corta com
  reticências, nunca estoura a largura.
- **Interações padrão**: toque em qualquer lançamento abre a folha `#actSheet` (detalhe com
  Pagar/Receber, Desfazer, Editar, Excluir); feedback de ações por `toast()`, não `alert()`.

## Decisões de 2026-10-13

- Aviso "Lançamentos vencidos em aberto" (`staleOpenItems_` → `getDashboardV2().staleOpen`),
  no desktop e no mobile. Receita "A receber" vencida infla o saldo projetado; o aviso marca
  "possível duplicidade" quando há lançamento já pago igual (tipo, categoria, valor, ±35 dias).
  Motivo: salário de 30/09 duplicado (um "A receber" manual + um "Recebido" gerado pelas contas fixas).
- Mobile: folha de detalhe do lançamento (`openMovDetail` → `getTransaction`), com faturas da
  compra (`txInvoices_`: Ver/Pagar) e travas de `locked`; tela "Contas fixas" (`#fixas`: gerar,
  pagar com valor real, desfazer) reusando `getFixedBillsMonth`/`payFixedBill`/`unpayFixedBill`/
  `generateFixedBills`; itens da fatura abrem o detalhe da compra (`getInvoiceDetail` agora
  traz `parent`); campo Variável no cadastro de recorrente.
- Bug corrigido: editar um recorrente no mobile apagava o flag Variável. `updateRecurring`
  agora preserva variável/forma/cartão quando o campo não vem no payload.
- Saldo projetado parte do saldo bancário atual (negativo incluído); a distorção vinha do
  duplicado, não da fórmula.

## Estado em 2026-10-17 (etapas 2–5 do plano concluídas)

- **Mobile**: FAB central na barra; Home com 6 últimos movimentos agrupados por dia; ícones por
  categoria; animação da folha; data no cabeçalho; linhas de pagamento de fatura (source 'Fatura')
  abrem folha informativa (ROWMAP, preenchido por `itemRow`).
- **Backend**: Planejamento e ALLOWALL removidos (aba vazia; saldo projetado idêntico ao anterior);
  `metaCache_` (CacheService, 5 min) só para cartões e categorias, apagado por `rcClear_` em toda
  escrita; `getDashboardV2` devolve `home` (recentes/próximos) e `free`; `numFromCell_` corrige
  TotalParcelas lido como data ("7/NaN" → "7/12") e `formatSheets_`/`createInstallments_` gravam
  formato `0` em Parcelas D:E (rodar `upgrade()` uma vez para corrigir as linhas antigas).
- **Cliente**: shim `GSR` (substitui `google.script.run` nos dois HTML) refaz LEITURAS até 2x em erro
  de rede; escritas nunca são repetidas.
- **Etapa 4**: `getCommitments90(dias)` (faturas com saldo + contas/pix em aberto + recorrentes de despesa
  não lançados; vencidos entram no mês atual; itens com valor 0 omitidos; parcelas já estão nas faturas);
  `getFreeToSpend()` = saldo + receitas em aberto ≤ N dias − despesas em aberto/fixas previstas ≤ N dias
  − faturas com vencimento ≤ N dias (inclui vencidos; N = config "Dias livre para gastar", padrão 7;
  negativo mostra "Déficit"); `getFixedVsVariable(ano)` (fixa = tem RecorrenteID ou mesma descrição de
  recorrente de despesa; variável = resto; por competência). Desktop: cards no Dashboard; mobile:
  card na Home e tela `#futuro` (Mais → Próximos 90 dias).

- **Parcelado entra só a parcela (decisão do usuário, 2026-10-17; substitui "compra do cartão por competência")**:
  `competenceExpenses_()` troca TODA compra de cartão parcelada (>1 parcela) por uma entrada por parcela,
  no mês da fatura da parcela. À vista e conta/pix seguem na data do lançamento. Vale para gráficos, média,
  categorias, resumo do mês e Fixas × Variáveis. NÃO altera lançamentos, faturas nem saldo projetado.
  Motivo: empréstimos parcelados no cartão inflavam o total de um único mês.

- **RecorrenteID só vale com a descrição igual (2026-10-17)**: a coluna P de Lançamentos saiu do lugar
  (provável ordenação só de A:O) e ligou 37 compras comuns a contas fixas, gerando valores, status e
  "Vencida" errados na tela de Contas fixas. `findRecurringTx_` e `expectedRecurringValue_` agora exigem
  descrição igual além do ID; Fixa/Variável e Compromissos classificam por descrição de recorrente.
  Ao ordenar Lançamentos, selecionar TODAS as colunas (A a P).

- **Manutenção de 2026-10-17 (`Manutencao.gs`, rodar uma vez)**: backup da planilha, restaura 61 tags
  embaralhadas, padroniza 25 categorias em minúsculo e apaga as abas sem uso (Planejamento, Dashboard,
  Projeção, Importacao_2026, Resumo_Importacao, Duplicidades, Datas_Corrigidas, Parcelas_Historicas).
  Causa raiz do embaralhamento: a aba Lançamentos estava formatada como TABELA do Sheets só até a coluna N;
  ordenar pela tabela mexeu A:N e deixou O (Tag) e P (RecorrenteID) no lugar. A tabela precisa ir até P.
- Home do celular: "Últimos movimentos" só mostra data até hoje; "Próximos vencimentos" ignora compras de
  cartão (elas vencem pela fatura).

## Backlog conhecido (próximos passos prováveis)

- Cabeçalho de tabela fixo ao rolar, em telas longas (Histórico, relatório de fatura).
- Investigar relato de tela "Movimentos" aparecendo em branco no mobile em 2026-09-16 —
  não reproduzido/confirmado ainda, pode ter sido só o overlay do "+" (já removido) ainda
  aberto por cima.

## Convenção de código no `Code.gs`

- Toda função de escrita pública é um wrapper fino que chama `withLock_(() => nome_(...))`;
  a lógica real fica na versão com `_` no final, que outras funções internas podem chamar
  sem reentrar no lock.
- Funções “privadas”/internas terminam em `_` (`parseAnyDate_`, `formatDate_`,
  `dateForDayOfMonth_` etc.) — não são expostas ao frontend.
- `rc_(chave, fn)` memoiza dentro de uma única requisição; `withCache_(fn)` delimita o
  escopo dessa memoização nos pontos de entrada (`getAppData`, `getDashboardV2` etc).
