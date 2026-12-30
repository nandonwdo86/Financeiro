# Andamento — lançamento automático

Atualizado em 29/12/2026. Sem dados pessoais ou valores reais neste arquivo.

## Objetivo
Falar ou enviar um comprovante ao agente e o lançamento entrar sozinho no sistema financeiro.

## Situação
**Nada foi publicado.** A planilha, o Apps Script e o Drive de vocês não foram alterados.

## Feito
- Revisão do Claude e resposta do JF: branch `docs/revisao-claude`, pasta `revisoes/`.
- Correções de código, branch `fix/escrita-segura` (testadas só em planilha simulada):
  - valor, data, status, categoria, cartão e parcelas conferidos antes de gravar;
  - editar sem mudar cartão, valor, parcelas ou data preserva as parcelas;
  - compra cancelada sai da fatura; não se cancela compra em fatura já paga.
- Documentos, branch `docs/publicacao-e-sanitizacao`: publicação segura e dados reais retirados.
- Histórico do GitHub reescrito para remover os dados reais. Cópias antigas do repositório
  devem ser apagadas e clonadas de novo, sem enviar nada delas.

## Falta
1. JF conferir os ajustes pedidos na decisão (`revisoes/`, branch `docs/revisao-claude`), já aplicados no fix:
   categoria obrigatória; cartão inativo barrado em compra nova (editar compra antiga dele continua permitido);
   canceladas fora das projeções (testado; nenhuma projeção lê as parcelas canceladas).
2. Juntar os dois branches na `main`.
3. Testar em cópia da planilha (abaixo).
4. Publicar no sistema oficial, só com decisão do casal.
5. Corrigir conta fixa atrasada fora do "Livre para gastar" e das projeções.
6. Conferir na aba Recorrentes se há algum com Forma = Cartão.
7. Desenhar e implementar o lançamento pelo agente, com confirmação, sem duplicar e com teto de
   parcelas menor que o do uso manual (proposta: 24; o manual segue em 360).

Opcional: pedir ao suporte do GitHub a remoção das versões antigas ainda em cache.

## Como testar em cópia
1. Na planilha real: Arquivo → Fazer uma cópia, com "TESTE" no nome. O script vai junto.
2. Na cópia, abrir o Apps Script e aplicar **somente as mudanças** do `fix/escrita-segura`.
   Não colar o `Code.gs` inteiro do repositório: ele é uma versão reduzida.
3. Na cópia: Implantar → Nova implantação → App da Web. Usar só o link novo para testar.
4. Conferir: valor com vírgula é recusado; editar descrição de compra paga não muda a fatura;
   cancelar compra parcelada a retira da fatura; totais e faturas batem.
   Compras já canceladas deixam de contar, então alguns totais podem mudar.
