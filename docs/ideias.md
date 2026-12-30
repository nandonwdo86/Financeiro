# Ideias para implementar

Propostas, ainda não aprovadas. Cada uma vira um branch próprio, com revisão e teste em cópia.
Sem dados pessoais ou valores reais neste arquivo. Situação geral: `docs/andamento.md`.

## 1. Antes de tudo
- Testar na cópia da planilha as correções já juntadas na `main`.

## 2. Velocidade
- Medir o tempo real em Apps Script → Execuções (`getMobileBootstrap`, `getDashboardV2`), antes e depois.
- Formatar datas em JavaScript puro em vez de `Utilities.formatDate` (milhares de chamadas por abertura;
  ganho suspeito, ainda não medido no Google).
- Celular: corrigir o redirecionamento da linha inicial do `Index.html` (usa `appUrl`, que o `doGet` não preenche).
- Computador: juntar as várias buscas da abertura em uma só, como o celular já faz.
- Só depois, se ainda estiver lento: resumir anos antigos, sem quebrar faturas e parcelas.

## 3. Correções pendentes
- Conta fixa atrasada deve contar no "Livre para gastar" e nas projeções.
- Conferir recorrentes com Forma = Cartão.

## 4. Lançamento automático
- O agente lê a fala ou o comprovante, mostra um resumo e só grava depois do "sim".
- Mesmo comprovante enviado duas vezes não duplica; avisar se houver lançamento parecido.
- Registrar quem lançou e a origem (colunas novas só no fim).
- Se faltar categoria, cartão ou data, perguntar em vez de adivinhar.
- Teto de parcelas para o agente (proposta: 24).
- Permitir desfazer o último lançamento.

## 5. Para depois
- Aviso de contas e faturas perto do vencimento.
- Resumo mensal para o casal.
- Cópia de segurança automática da planilha.
- Guardar no repositório os testes com planilha simulada.

## 6. Pesquisa de 29/12/2026 (propostas)

### Velocidade
- Guardar no aparelho o último painel e mostrá-lo na hora, atualizando em seguida (com aviso
  "atualizando"). Maior ganho percebido esperado; dados ficam no celular.
- Guardar o painel também no servidor (CacheService, limite de 100 KB por item), apagando a cada
  lançamento. Edição manual na planilha demoraria a aparecer.
- Guia do Google: poucas chamadas de serviço, leitura e escrita em lote, cache, dados carregados depois da tela.
  https://developers.google.com/apps-script/guides/support/best-practices
  https://developers.google.com/apps-script/guides/html/best-practices
  https://www.andrewroberts.net/2024/12/optimising-google-apps-script-web-apps/

### Segurança do lançamento automático
- Texto que começa com "=" vira fórmula na planilha: neutralizar descrição, observações e tag antes de
  gravar (importante quando o texto vem de comprovante).

### Funções vistas em projetos parecidos
- Orçamento por categoria, com aviso em 80% e 100%.
- Importar extrato (CSV) e apontar duplicados e lançamentos faltando.
- Categoria sugerida automaticamente pelo histórico.
- Metas de economia.
  https://github.com/ouriva/ouriva
  https://github.com/ilramdhan/dompetku/wiki

### Skills
- Não são necessárias agora; o `CLAUDE.md` já guarda as regras do projeto.
- Referências para consulta (de terceiros: ler antes de instalar, não auditadas):
  https://github.com/eliasgdev/apps-script-sheets (nova, pouco usada)
  https://github.com/henkisdabro/wookstar-claude-plugins/blob/main/plugins/google-apps-script/skills/google-apps-script/SKILL.md
