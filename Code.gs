// ═══════════════════════════════════════════════════════════════════════════
// VERSÃO SANITIZADA PARA VERSIONAMENTO (repositório privado) — 28/12/2026
// A versão vigente e completa é a que está publicada no Apps Script vinculado
// à planilha. NÃO publique este arquivo por cima dela sem revisar as diferenças.
//
// Removido/alterado nesta cópia, sem mudar o comportamento do restante:
//  1. setup() e clearPhase1Data() — funções administrativas destrutivas.
//  2. RECORRENTES_HISTORICO e seedRecurringFromHistory() — seed com descrições
//     e valores reais de contas fixas da família.
//  3. fixCardDates() — correção única com nomes/datas reais dos cartões.
//  4. Seed de cartões pessoais em seedDefaults_() (nomes e dias reais).
//  5. Saldo inicial pessoal embutido como padrão foi substituído por 0
//     (ocorrências em getAppData, dashboard, applyBalanceDelta_ e seedDefaults_).
// Manutencao.gs não faz parte deste repositório.
// ═══════════════════════════════════════════════════════════════════════════
const CFG = {
  sheets: { tx:'Lançamentos', inst:'Parcelas', cards:'Cartões', rec:'Recorrentes', config:'Configuração', cats:'Categorias', fpay:'FaturaPagamentos', recon:'Conciliações' },
  headers: {
    tx:['ID','Data','Tipo','Descrição','Categoria','Forma','Cartão','Parcelas','Valor','Status','Data Pagamento','Observações','Criado em','Atualizado em','Tag','RecorrenteID'],
    inst:['ID','LançamentoID','Fatura','Parcela','TotalParcelas','Cartão','Descrição','Valor','Status','Data Pagamento','Criado em'],
    cards:['ID','Cartão','Vencimento','Fechamento','Ativo'],
    rec:['ID','Tipo','Dia','Descrição','Categoria','Valor','Ativo','Forma','Cartão','Criado em','Atualizado em','Variável'],
    config:['Chave','Valor'], cats:['Tipo','Categoria'],
    fpay:['ID','FaturaKey','Cartão','Vencimento','Data Pagamento','Valor','Observações','Criado em'],
    recon:['ID','Data e Hora','Saldo Informado','Saldo Calculado','Diferença','Observações','Criado em']
  },
  expenseCats:['Moradia','Alimentação','Transporte','Saúde','Educação','Lazer','Assinaturas','Vestuário','Impostos','Investimentos','Compras','Serviços','Outros'],
  incomeCats:['Salário','Salário da esposa','Renda extra','Dividendos','Aluguel','Reembolso','Outras receitas'],
  expenseStatuses:['A pagar','Pago','Cancelado'], incomeStatuses:['A receber','Recebido','Cancelado'],
  invoiceStatuses:['Em aberto','Fechada','Vencida','Parcial','Paga']
};
function doGet(e){
  const file=e&&e.parameter&&e.parameter.view==='mobile'?'IndexMobile':'Index';
  // IMPORTANTE: uma tag <meta name="viewport"> escrita dentro do HTML é ignorada pelo
  // HtmlService (documentado pelo próprio Google). Sem isso, o celular assume uma
  // largura de desktop (~980px) e encolhe a página inteira — é o que fazia precisar
  // de zoom 200% pra ler qualquer coisa. addMetaTag() é o único jeito que funciona.
  return HtmlService.createHtmlOutputFromFile(file)
    .setTitle('Fluxo de Caixa Pessoal')
    .addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover')
}
// ─────────────────────────────────────────────────────────────────────────────
// CACHE DE REQUISIÇÃO
// Cada leitura de aba (getDataRange().getValues()) é cara. Antes, um único
// carregamento do Dashboard relia as mesmas abas dezenas de vezes. Aqui as
// leituras ficam guardadas em memória durante UMA chamada e são descartadas no
// fim dela, então nada fica velho entre uma ação e outra.
// ─────────────────────────────────────────────────────────────────────────────
var __RC={}, __RCD=0;
function rc_(k,fn){if(!Object.prototype.hasOwnProperty.call(__RC,k))__RC[k]=fn();return __RC[k]}
function rcClear_(){__RC={};try{CacheService.getScriptCache().removeAll(['meta:cards','meta:cat:Despesa','meta:cat:Receita'])}catch(e){}}
// Cache entre chamadas só para dados quase fixos (cartões e categorias). Validade de 5 min;
// qualquer escrita (withLock_ → rcClear_) apaga. Edição manual na planilha aparece em até 5 min.
function metaCache_(key,fn){let c=null;try{c=CacheService.getScriptCache();const h=c.get(key);if(h)return JSON.parse(h)}catch(e){c=null}const v=fn();try{if(c)c.put(key,JSON.stringify(v),300)}catch(e){}return v}
function withCache_(fn){__RCD++;try{return fn()}finally{if(--__RCD<=0)rcClear_()}}
function withLock_(fn){const l=LockService.getScriptLock();if(!l.tryLock(10000))throw new Error('Sistema ocupado. Tente novamente.');rcClear_();try{return fn()}finally{rcClear_();l.releaseLock()}}
function upgrade(){const ss=SpreadsheetApp.getActive();Object.entries(CFG.sheets).forEach(([k,n])=>{if(!ss.getSheetByName(n))ss.insertSheet(n);ensureHeaders_(ss.getSheetByName(n),CFG.headers[k]);});seedDefaults_(ss);formatSheets_();return {ok:true,message:'Estrutura atualizada.'}}
function getAppData(){return withCache_(function(){const cards=getCards_().filter(c=>c.active);return {today:localDateString_(new Date()),balance:Number(getConfig_('Saldo bancário atual',0)),balanceDate:String(getConfig_('Data do saldo',localDateString_(new Date()))),cards:cards.map(c=>c.name),cardRows:cards,expenseCategories:getCategoryList_('Despesa'),incomeCategories:getCategoryList_('Receita'),statuses:{expense:CFG.expenseStatuses,income:CFG.incomeStatuses},tags:getTagsList_()}})}
function getMobileBootstrap(month){return withCache_(function(){const app=getAppData();let dashboard=null,error='';try{dashboard=getDashboardV2({month:month||app.today.slice(0,7),period:'month',year:Number((month||app.today.slice(0,7)).slice(0,4))});}catch(e){error=String(e&&e.message?e.message:e);}return {app,dashboard,error};})}
function registerTransaction(p){return withLock_(()=>registerTransaction_(p))}
function registerTransaction_(p){validateTransaction_(p);const sh=sheet_('Lançamentos'),now=new Date(),id=uid_('TX'),type=p.type==='Receita'?'Receita':'Despesa',payment=type==='Receita'?'Conta':(p.payment||'Conta'),qty=payment==='Cartão'?Math.max(1,parseInt(p.installments||1,10)):1,status=p.status||(type==='Receita'?'A receber':'A pagar'),row=[id,parseDateInput_(p.date),type,String(p.description).trim(),String(p.category||'').trim(),payment,payment==='Cartão'?String(p.card||'').trim():'',qty,Number(p.value),status,p.paidDate?parseDateInput_(p.paidDate):'',String(p.notes||''),now,now,String(p.tag||'').trim(),String(p.recId||'')];const parts=payment==='Cartão'&&type==='Despesa'?buildInstallments_(id,row[1],row[6],row[3],row[8],qty,[]):[];sh.appendRow(row);writeInstallments_(parts);applyBalanceDelta_(cashEffectFromRow_(row));return {ok:true,id,firstInvoice:payment==='Cartão'?getFirstInvoiceLabel_(id):''}}
function updateTransaction(p){return withLock_(()=>{const sh=sheet_('Lançamentos'),data=sh.getDataRange().getValues(),idx=data.findIndex((r,i)=>i>0&&String(r[0])===String(p&&p.id));if(idx<1)throw new Error('Lançamento não encontrado.');validateTransaction_(p,data[idx]);const old=data[idx],type=p.type==='Receita'?'Receita':'Despesa',payment=type==='Receita'?'Conta':(p.payment||'Conta'),qty=payment==='Cartão'?Math.max(1,parseInt(p.installments||1,10)):1,status=p.status||(type==='Receita'?'A receber':'A pagar'),row=[String(p.id),parseDateInput_(p.date),type,String(p.description).trim(),String(p.category||'').trim(),payment,payment==='Cartão'?String(p.card||'').trim():'',qty,Number(p.value),status,p.paidDate?parseDateInput_(p.paidDate):'',String(p.notes||''),old[12]||new Date(),new Date(),String(p.tag||'').trim(),String(p.recId!==undefined?p.recId:(old[15]||''))];const isCard=payment==='Cartão'&&type==='Despesa',same=String(old[5])==='Cartão'&&payment==='Cartão'&&String(row[6])===String(old[6])&&Number(row[7])===Number(old[7]||1)&&Math.abs(Number(row[8])-Number(old[8]))<0.005&&localDateString_(parseAnyDate_(row[1]))===localDateString_(parseAnyDate_(old[1]));if(String(old[5])==='Cartão'&&transactionHasPaidInvoice_(p.id)){if(!same)throw new Error('Esta compra está em uma fatura que já tem pagamento. Você pode mudar descrição, categoria, tag e observações, mas não cartão, parcelas, valor ou data.');if(status==='Cancelado')throw new Error(MSG_CANCEL_PAGA)}const oldInst=rawInstallments_().filter(x=>x.parent===String(p.id)),keep=same&&isCard&&oldInst.length===qty,parts=isCard&&!keep?buildInstallments_(String(p.id),row[1],row[6],row[3],row[8],qty,oldInst):[];applyBalanceDelta_(cashEffectFromRow_(row)-cashEffectFromRow_(old));sh.getRange(idx+1,1,1,row.length).setValues([row]);if(keep)renameInstallments_(p.id,row[3]);else{deleteInstallmentsFor_(p.id);writeInstallments_(parts)}return {ok:true,id:p.id}})}
function deleteTransaction(id){return withLock_(()=>{const sh=sheet_('Lançamentos'),data=sh.getDataRange().getValues(),idx=data.findIndex((r,i)=>i>0&&String(r[0])===String(id));if(idx<1)throw new Error('Lançamento não encontrado.');if(String(data[idx][5])==='Cartão'&&transactionHasPaidInvoice_(id))throw new Error('Esta compra está em uma fatura que já tem pagamento e não pode ser excluída.');applyBalanceDelta_(-cashEffectFromRow_(data[idx]));deleteInstallmentsFor_(id);sh.deleteRow(idx+1);return {ok:true}})}
function markTransactionStatus(id,status,paidDate){return withLock_(()=>{const sh=sheet_('Lançamentos'),data=sh.getDataRange().getValues(),idx=data.findIndex((r,i)=>i>0&&String(r[0])===String(id));if(idx<1)throw new Error('Lançamento não encontrado.');const old=data[idx],row=old.slice();validateStatus_(String(old[2]),status);if(status==='Cancelado'&&String(old[5])==='Cartão'&&transactionHasPaidInvoice_(id))throw new Error(MSG_CANCEL_PAGA);row[9]=status;row[10]=(status==='Pago'||status==='Recebido')?(paidDate?parseDateInput_(paidDate):new Date()):'';row[13]=new Date();applyBalanceDelta_(cashEffectFromRow_(row)-cashEffectFromRow_(old));sh.getRange(idx+1,1,1,row.length).setValues([row]);return {ok:true}})}
function getTransaction(id){const r=rawTransactionRows_().find(x=>x[0]===String(id));if(!r)throw new Error('Lançamento não encontrado.');const isCard=String(r[5])==='Cartão',locked=isCard&&transactionHasPaidInvoice_(id),invs=isCard?txInvoices_(id):[];return {id:String(r[0]),date:formatDate_(r[1]),type:String(r[2]),description:String(r[3]),category:String(r[4]),payment:String(r[5]),card:String(r[6]),installments:Number(r[7]||1),value:Number(r[8]||0),status:String(r[9]||''),paidDate:r[10]?formatDate_(r[10]):'',notes:String(r[11]||''),tag:String(r[14]||''),recId:String(r[15]||''),locked:locked,invoices:invs}}
function searchTransactions(f){return withCache_(function(){f=f||{};const out=[];const cardSt=cardTxStatusMap_();rawTransactionRows_().forEach(r=>{const d=parseAnyDate_(r[1]),type=String(r[2]),desc=String(r[3]),cat=String(r[4]),payment=String(r[5]),card=String(r[6]),tag=String(r[14]||'');if(f.dateFrom&&d<parseDateInput_(f.dateFrom))return;if(f.dateTo&&d>parseDateInput_(f.dateTo))return;if(f.type&&type!==f.type)return;if(f.category&&cat!==f.category)return;if(f.payment&&payment!==f.payment)return;if(f.card&&card!==f.card)return;const stShown=(String(r[5])==='Cartão'&&String(r[9])!=='Cancelado'&&cardSt[String(r[0])])||String(r[9]||'');if(f.status&&stShown!==f.status)return;if(f.tag&&tag.toLowerCase()!==String(f.tag).toLowerCase())return;if(f.q&&!((desc+' '+cat+' '+card+' '+tag).toLowerCase().includes(String(f.q).toLowerCase())))return;out.push({id:String(r[0]),date:formatDate_(d),type,description:desc,category:cat,payment,card,value:Number(r[8]||0),installments:Number(r[7]||1),status:stShown,paidDate:r[10]?formatDate_(r[10]):'',notes:String(r[11]||''),tag,source:'Lançamento'});});getInvoicePayments_().forEach(p=>{if(f.dateFrom&&p.date<f.dateFrom)return;if(f.dateTo&&p.date>f.dateTo)return;if(f.type&&f.type!=='Despesa')return;if(f.category&&f.category!=='Pagamento de fatura')return;if(f.payment&&f.payment!=='Conta')return;if(f.tag)return;if(f.q&&!((p.description+' '+p.card).toLowerCase().includes(String(f.q).toLowerCase())))return;out.push({id:p.id,date:p.date,type:'Despesa',description:p.description,category:'Pagamento de fatura',payment:'Conta',card:p.card,value:p.value,installments:1,status:'Pago',paidDate:p.date,notes:p.notes,tag:'',source:'Fatura'});});out.sort((a,b)=>dateKey_(b.date).localeCompare(dateKey_(a.date)));return out.slice(0,500)})}
function getTagsList_(){const set={};rawTransactionRows_().forEach(r=>{const t=String(r[14]||'').trim();if(t)set[t]=true});return Object.keys(set).sort((a,b)=>a.localeCompare(b,'pt-BR'))}
function saveRecurring(p){return withLock_(()=>{validateRecurring_(p);const now=new Date();sheet_('Recorrentes').appendRow([uid_('REC'),p.type==='Receita'?'Receita':'Despesa',Number(p.day),String(p.description).trim(),String(p.category||''),Number(p.value),p.active!==false,p.type==='Receita'?'Conta':(p.form||'Conta'),p.card||'',now,now,p.variable===true]);return {ok:true}})}
function getRecurring(id){const r=getRecurringData().find(x=>x.id===String(id));if(!r)throw new Error('Recorrente não encontrado.');return r}
function updateRecurring(p){return withLock_(()=>{validateRecurring_(p);const sh=sheet_('Recorrentes'),data=sh.getDataRange().getValues(),idx=data.findIndex((r,i)=>i>0&&String(r[0])===String(p.id));if(idx<1)throw new Error('Recorrente não encontrado.');const old=data[idx],row=[String(p.id),p.type==='Receita'?'Receita':'Despesa',Number(p.day),String(p.description).trim(),String(p.category||''),Number(p.value),p.active!==false,p.type==='Receita'?'Conta':(p.form||old[7]||'Conta'),p.card||old[8]||'',old[9]||new Date(),new Date(),(p.variable===undefined?(old[11]===true||String(old[11]).toUpperCase()==='TRUE'):p.variable===true)];sh.getRange(idx+1,1,1,row.length).setValues([row]);return {ok:true}})}
function deleteRecurring(id){return withLock_(()=>{const sh=sheet_('Recorrentes'),data=sh.getDataRange().getValues(),idx=data.findIndex((r,i)=>i>0&&String(r[0])===String(id));if(idx<1)throw new Error('Recorrente não encontrado.');sh.deleteRow(idx+1);return {ok:true}})}
function getRecurringData(){return rawRecurring_()}
function getCardsData(){return getCards_()}
function updateCard(p){return withLock_(()=>{if(!p||!p.id||p.due<1||p.due>31||p.close<1||p.close>31)throw new Error('Vencimento e fechamento devem estar entre 1 e 31.');const sh=sheet_('Cartões'),data=sh.getDataRange().getValues(),idx=data.findIndex((r,i)=>i>0&&String(r[0])===String(p.id));if(idx<1)throw new Error('Cartão não encontrado.');sh.getRange(idx+1,3,1,3).setValues([[Number(p.due),Number(p.close),p.active!==false]]);rescheduleFutureInstallments_(String(p.id));return {ok:true}})}
function deleteCard(id){return withLock_(()=>{const card=getCards_().find(c=>c.id===String(id));if(!card)throw new Error('Cartão não encontrado.');if(rawInstallments_().some(x=>x.card===card.name))throw new Error('Não é possível excluir cartão que possui compras/parcela. Edite-o para Inativo.');const sh=sheet_('Cartões'),data=sh.getDataRange().getValues(),idx=data.findIndex((r,i)=>i>0&&String(r[0])===String(id));sh.deleteRow(idx+1);return {ok:true}})}
function invoiceCloseDate_(due,cardName){
  const card=getCards_().find(c=>c.name===cardName);
  if(!card)return addDays_(due,-10);
  let close=dateForDayOfMonth_(due.getFullYear(),due.getMonth(),card.close);
  if(close>=due)close=dateByMonthOffset_(due.getFullYear(),due.getMonth(),-1,card.close);
  return close;
}
function buildInvoiceLedger_(){return rc_('ledger',function(){
  // Compra cancelada não entra na fatura (as linhas continuam na aba Parcelas).
  const raw=rawInstallments_().filter(r=>(txMapStatus_()[r.parent]||'')!=='Cancelado');
  const payments=getInvoicePayments_();
  const tx=rawTransactions_();
  const groups={}, payMap={}, legacyMap={};
  const txMap={}; tx.forEach(t=>txMap[t.id]=t);
  payments.forEach(p=>{payMap[p.key]=(payMap[p.key]||0)+Number(p.value||0);});
  raw.forEach(r=>{
    const key=faturaKey_(r.card,r.invoice);
    if(!groups[key]) groups[key]={key,card:r.card,due:parseAnyDate_(r.invoice),total:0};
    groups[key].total+=Number(r.value||0);
  });
  // Histórico antigo: parcelas marcadas como Pago contam como pagamento somente quando
  // ainda não existe nenhum pagamento moderno registrado para aquela fatura.
  raw.forEach(r=>{
    if(r.status==='Pago'){
      const key=faturaKey_(r.card,r.invoice);
      if(!payMap[key]) legacyMap[key]=(legacyMap[key]||0)+Number(r.value||0);
    }
  });
  const today=new Date();
  const invoices=Object.values(groups).map(g=>{
    const paid=Math.min(g.total,Number(payMap[g.key]||0)+Number(legacyMap[g.key]||0));
    const outstanding=Math.max(0,Number((g.total-paid).toFixed(2)));
    const close=invoiceCloseDate_(g.due,g.card);
    const status=outstanding<=0.005?'Paga':(paid>0?'Parcial':(today>g.due?'Vencida':(today>=close?'Fechada':'Em aberto')));
    return {key:g.key,card:g.card,due:formatDate_(g.due),dueISO:localDateString_(g.due),close:formatDate_(close),closeISO:localDateString_(close),total:g.total,paid,outstanding,status};
  });
  return {invoices,payments,raw,txMap};
})}
function txMapStatus_(){return rc_('txStatus',function(){const m={};rawTransactions_().forEach(t=>m[t.id]=t.status);return m})}
// Proteção de integridade: compra de cartão cuja fatura já recebeu pagamento (total ou parcial).
function transactionHasPaidInvoice_(txId){
  const L=buildInvoiceLedger_(),paid={};
  L.invoices.forEach(i=>{if(Number(i.paid||0)>0)paid[i.key]=1});
  return L.raw.some(r=>String(r.parent)===String(txId)&&paid[faturaKey_(r.card,r.invoice)]);
}
// Lançamentos de conta/pix vencidos e ainda em aberto. Receita "A receber" vencida infla o saldo
// projetado quando na verdade já foi recebida; marca possível duplicidade com um lançamento já pago.
function staleOpenItems_(){
  const tx=rawTransactions_(),today=parseAnyDate_(new Date()),items=[];
  const paidTx=tx.filter(t=>t.status==='Pago'||t.status==='Recebido');
  tx.forEach(t=>{
    if(t.payment==='Cartão'||t.status==='Cancelado'||t.status==='Pago'||t.status==='Recebido')return;
    const d=parseAnyDate_(t.date);if(!d||d>=today)return;
    const dup=paidTx.some(o=>o.id!==t.id&&o.type===t.type&&o.category===t.category&&Math.abs(o.value-t.value)<0.005&&Math.abs(parseAnyDate_(o.date)-d)<=35*86400000);
    items.push({id:t.id,description:t.description,date:formatDate_(d),dateISO:localDateString_(d),type:t.type,value:round2_(t.value),status:t.status,possibleDup:dup,days:Math.round((today-d)/86400000)});
  });
  items.sort((a,b)=>b.days-a.days);
  const inc=items.filter(x=>x.type==='Receita'),exp=items.filter(x=>x.type!=='Receita');
  return {count:items.length,incomeCount:inc.length,incomeTotal:round2_(inc.reduce((s,x)=>s+x.value,0)),expenseCount:exp.length,expenseTotal:round2_(exp.reduce((s,x)=>s+x.value,0)),dupCount:items.filter(x=>x.possibleDup).length,items:items.slice(0,12)};
}
// Faturas em que uma compra de cartão aparece (uma por parcela distinta), para a folha de detalhe do mobile.
function txInvoices_(txId){
  const L=buildInvoiceLedger_(),keys={},out=[];
  L.raw.forEach(r=>{if(String(r.parent)===String(txId))keys[faturaKey_(r.card,r.invoice)]=1});
  L.invoices.forEach(i=>{if(keys[i.key])out.push({key:i.key,card:i.card,due:i.due,dueISO:i.dueISO,status:i.status,total:i.total,paid:i.paid,outstanding:i.outstanding})});
  out.sort((a,b)=>String(a.dueISO).localeCompare(String(b.dueISO)));
  return out;
}
function getInvoicesData(){return withCache_(function(){
  const ledger=buildInvoiceLedger_();
  return ledger.invoices.slice().sort((a,b)=>dateKey_(a.due).localeCompare(dateKey_(b.due)));
})}
function getInvoiceDetail(key){return withCache_(function(){
  const ledger=buildInvoiceLedger_();
  const inv=ledger.invoices.find(x=>x.key===String(key));
  if(!inv)throw new Error('Fatura não encontrada.');
  const raw=ledger.raw.filter(r=>faturaKey_(r.card,r.invoice)===String(key)).sort((a,b)=>a.part-b.part);
  const payments=ledger.payments.filter(p=>p.key===String(key)).sort((a,b)=>dateKey_(a.date).localeCompare(dateKey_(b.date)));
  let remaining=Number(inv.paid||0);
  const items=raw.map(r=>{
    const allocated=Math.min(r.value,Math.max(0,remaining));
    remaining=Number((remaining-allocated).toFixed(2));
    const parent=ledger.txMap[r.parent];
    return {id:r.id,parent:String(r.parent),purchaseDate:parent?formatDate_(parent.date):'',purchaseISO:parent?localDateString_(parseAnyDate_(parent.date)):'',part:r.part+'/'+r.total,partNum:r.part,totalParts:r.total,description:r.description,category:r.category,tag:parent?String(parent.tag||''):'',value:r.value,allocated,remaining:Number(Math.max(0,r.value-allocated).toFixed(2)),status:allocated>=r.value-0.005?'Pago':(allocated>0?'Parcial':'A pagar')};
  });
  // Período de compras da fatura: do dia seguinte ao fechamento anterior até o fechamento.
  const close=parseAnyDate_(inv.close);
  const prevClose=close?dateByMonthOffset_(close.getFullYear(),close.getMonth(),-1,close.getDate()):null;
  const periodStart=prevClose?addDays_(prevClose,1):null;
  // Ordena como um extrato de cartão: por data da compra.
  items.sort(function(a,b){return String(a.purchaseISO).localeCompare(String(b.purchaseISO))||String(a.description).localeCompare(String(b.description))});
  const catMap={};
  items.forEach(function(x){catMap[x.category]=(catMap[x.category]||0)+x.value});
  const byCategory=Object.keys(catMap).map(function(k){return {category:k,value:round2_(catMap[k]),pct:inv.total>0?round2_(catMap[k]/inv.total*100):0}}).sort(function(a,b){return b.value-a.value});
  const parcelados=items.filter(function(x){return x.totalParts>1});
  return {invoice:inv,items,payments,byCategory,
    periodStart:periodStart?formatDate_(periodStart):'',periodEnd:inv.close,
    itemCount:items.length,installmentCount:parcelados.length,
    installmentTotal:round2_(parcelados.reduce(function(s,x){return s+x.value},0)),
    generatedAt:formatDate_(new Date())};
})}
function payInvoice(key,amount,date,notes){return withLock_(()=>{const inv=getInvoicesData().find(x=>x.key===String(key));if(!inv)throw new Error('Fatura não encontrada.');const val=Number(amount);if(!(val>0))throw new Error('Informe um valor maior que zero.');if(val>inv.outstanding+0.005)throw new Error('O pagamento não pode ser maior que o saldo da fatura.');const dt=date?parseDateInput_(date):new Date();sheet_('FaturaPagamentos').appendRow([uid_('FP'),inv.key,inv.card,parseDateInput_(inv.dueISO),dt,val,String(notes||''),new Date()]);applyBalanceDelta_(-val);return {ok:true,invoice:inv.key,payment:val,newOutstanding:Number((inv.outstanding-val).toFixed(2))}})}

// Status de compra no cartão = status da(s) fatura(s) dela (o status gravado em Lançamentos
// nunca muda quando a fatura é paga). Todas as faturas pagas -> Pago; nenhuma -> A pagar;
// qualquer fatura parcial, ou mistura de paga e aberta -> Parcial.
function cardTxStatusMap_(){return rc_('cardTxSt',function(){
  const L=buildInvoiceLedger_(),st={},agg={},out={};
  L.invoices.forEach(i=>st[i.key]=i.status);
  L.raw.forEach(r=>{const s=st[faturaKey_(r.card,r.invoice)];const a=agg[r.parent]||(agg[r.parent]={paid:0,open:0,part:0});if(s==='Paga')a.paid++;else if(s==='Parcial')a.part++;else a.open++;});
  Object.keys(agg).forEach(id=>{const a=agg[id];out[id]=(a.part||(a.paid&&a.open))?'Parcial':(a.paid?'Pago':'A pagar');});
  return out;
})}
function getInvoicePayments_(){return rc_('fpay',function(){const sh=sheet_('FaturaPagamentos'),d=sh.getDataRange().getValues(),out=[];for(let i=1;i<d.length;i++)if(d[i][0])out.push({id:String(d[i][0]),key:String(d[i][1]),card:String(d[i][2]),due:formatDate_(d[i][3]),dueISO:localDateString_(parseAnyDate_(d[i][3])),date:formatDate_(d[i][4]),dateISO:localDateString_(parseAnyDate_(d[i][4])),value:Number(d[i][5]||0),notes:String(d[i][6]||''),description:'Pagamento fatura - '+String(d[i][2])});return out})}
function getInvoicePaymentsData(){return getInvoicePayments_()}
function searchInvoiceKey(key){return searchInvoiceKey_(key)}
function searchInvoiceKey_(key){return getInvoicesData().find(x=>x.key===String(key))||null}
function getDashboardData(monthArg){return withCache_(function(){
  const month=monthArg||localDateString_(new Date()).slice(0,7);
  const ms=new Date(month+'-01T00:00:00'),me=new Date(ms);me.setMonth(me.getMonth()+1);me.setDate(0);
  const tx=rawTransactions_(),rec=rawRecurring_(),ledger=buildInvoiceLedger_(),invs=ledger.invoices,fpay=ledger.payments;
  let paid=0,received=0,toPay=0,toReceive=0,committed=0,monthIncome=0; const cats={};
  tx.forEach(r=>{
    if(r.status==='Cancelado')return;
    const d=r.status==='Pago'||r.status==='Recebido'?parseAnyDate_(r.paidDate||r.date):parseAnyDate_(r.date);
    if(!inMonth_(d,ms,me))return;
    if(r.type==='Receita'){
      if(r.status==='Recebido'){received+=r.value;monthIncome+=r.value}
      else{toReceive+=r.value;monthIncome+=r.value}
    }else if(r.payment!=='Cartão'){
      if(r.status==='Pago')paid+=r.value;
      else{toPay+=r.value;committed+=r.value}
      cats[r.category]=(cats[r.category]||0)+r.value;
    }
  });
  invs.forEach(i=>{
    const d=parseAnyDate_(i.due); if(!inMonth_(d,ms,me))return;
    const payMonth=fpay.filter(p=>p.key===i.key&&inMonth_(parseAnyDate_(p.date),ms,me)).reduce((s,p)=>s+p.value,0);
    paid+=payMonth;
    if(i.status!=='Paga'){toPay+=i.outstanding;committed+=i.outstanding}
  });
  // Gasto por categoria é por competência: a compra no cartão conta no mês em que
  // foi feita, com a categoria dela, esteja a fatura paga ou não.
  competenceExpenses_().forEach(r=>{
    if(r.payment!=='Cartão')return;
    if(!inMonth_(parseAnyDate_(r.date),ms,me))return;
    cats[r.category]=(cats[r.category]||0)+r.value;
  });
  recurringForecastForMonth_(rec,tx,ms,me).forEach(r=>{
    const v=expectedRecurringValue_(r,tx);
    if(r.type==='Receita')monthIncome+=v;
    else{toPay+=v;committed+=v;cats[r.category]=(cats[r.category]||0)+v}
  });
  const currentBalance=Number(getConfig_('Saldo bancário atual',0));
  const monthEndBeforeInvest=projectBalanceAt_(me,currentBalance,tx,rec,invs);
  const spendable=Math.max(0,monthEndBeforeInvest);
  const status=monthEndBeforeInvest<0?'Atenção: saldo projetado negativo':(spendable>0?'Há espaço no caixa':'Sem espaço no caixa');
  const overdueInvoices=invs.filter(x=>x.status==='Vencida');
  const overdueTotal=overdueInvoices.reduce((s,x)=>s+x.outstanding,0);
  const projection=[]; let c=new Date(ms);
  for(let i=0;i<12;i++){
    const k=Utilities.formatDate(c,Session.getScriptTimeZone()||'America/Sao_Paulo','yyyy-MM');
    const m0=new Date(c),m1=new Date(c);m1.setMonth(m1.getMonth()+1);m1.setDate(0);
    const bal=projectBalanceAt_(m1,currentBalance,tx,rec,invs);
    const income=projectedIncomeMonth_(tx,k,m0,m1,rec);
    const recOut=sumRecurringMonth_(rec,m0,m1,'Despesa',tx);
    const invsInMonth=invs.filter(x=>inMonth_(parseAnyDate_(x.due),m0,m1)&&x.outstanding>0);
    const cardOut=invsInMonth.reduce((s,x)=>s+x.outstanding,0);
    const accOut=sumAccountExpensesForecast_(tx,m0,m1);
    projection.push([k,income,recOut,cardOut,income-recOut-cardOut-accOut,bal,accOut]);
    c.setMonth(c.getMonth()+1);
  }
  const categories=Object.entries(cats).map(([k,v])=>[k,0,0,0,v]);
  return {month,currentBalance,committed,toPay,toReceive,monthIncome,paid,received,monthEndBeforeInvest,spendable,status,projection,categories,invoices:invs.filter(i=>inMonth_(parseAnyDate_(i.due),ms,me)),overdueTotal,overdueCount:overdueInvoices.length};
})}
function projectBalanceAt_(target,currentBalance,tx,rec,invs){
  let bal=currentBalance;
  const now=new Date();
  const targetDate=parseAnyDate_(target);
  if(!targetDate) return bal;
  // 1) lançamentos futuros de conta/pix ainda não pagos/recebidos
  tx.forEach(r=>{
    if(r.status==='Cancelado'||r.payment==='Cartão'||r.status==='Pago'||r.status==='Recebido') return;
    const d=parseAnyDate_(r.date);
    if(d&&d<=targetDate) bal+=(r.type==='Receita'?1:-1)*r.value;
  });
  // 2) recorrentes futuros
  rec.filter(r=>r.active).forEach(r=>{
    let c=new Date(now.getFullYear(),now.getMonth(),1);
    while(c<=targetDate){
      const ms=new Date(c.getFullYear(),c.getMonth(),1),me=new Date(c.getFullYear(),c.getMonth()+1,0);
      const day=Math.min(r.day,me.getDate()),d=new Date(c.getFullYear(),c.getMonth(),day);
      if(d>now&&d<=targetDate&&!hasMatchingRecurringTx_(tx,r,ms,me))
        bal+=(r.type==='Receita'?1:-1)*expectedRecurringValue_(r,tx);
      c.setMonth(c.getMonth()+1);
    }
  });
  // 3) faturas futuras/em aberto. O ledger já traz o saldo restante, evitando recalcular pagamentos para cada fatura.
  invs.forEach(i=>{
    const due=parseAnyDate_(i.due);
    if(due&&due<=targetDate&&i.outstanding>0) bal-=i.outstanding;
  });
  return Number(bal.toFixed(2));
}
function cashEffectFromRow_(r){const type=String(r[2]),payment=String(r[5]),status=String(r[9]),v=Number(r[8]||0);if(payment==='Cartão')return 0;if(type==='Receita'&&status==='Recebido')return v;if(type==='Despesa'&&status==='Pago')return -v;return 0}
function applyBalanceDelta_(delta){if(Math.abs(delta)<0.0000001)return;setConfig_('Saldo bancário atual',Number(getConfig_('Saldo bancário atual',0))+Number(delta));setConfig_('Data do saldo',localDateString_(new Date()))}
function buildInstallments_(txId,purchaseDate,card,description,total,qty,oldInst){const co=getCards_().find(c=>c.name===card);if(!co)throw new Error('Cartão não encontrado.');const each=Math.floor((total/qty)*100)/100;let rem=Number(total);const rows=[];for(let i=1;i<=qty;i++){const val=i===qty?Number(rem.toFixed(2)):each;rem=Number((rem-val).toFixed(2));const base=firstInvoiceDate_(purchaseDate,co.due,co.close);const invoice=dateByMonthOffset_(base.getFullYear(),base.getMonth(),i-1,co.due);const old=oldInst.find(x=>x.part===i);rows.push([uid_('INS'),txId,invoice,i,qty,card,description,val,old&&old.status==='Pago'?'Pago':'A pagar',old&&old.status==='Pago'?(old.paidDate||''):'',new Date()])}return rows}
function writeInstallments_(rows){if(!rows.length)return;const sh=sheet_('Parcelas'),first=sh.getLastRow()+1;sh.getRange(first,1,rows.length,rows[0].length).setValues(rows);sh.getRange(first,4,rows.length,2).setNumberFormat('0')}
function renameInstallments_(id,description){const sh=sheet_('Parcelas'),d=sh.getDataRange().getValues();for(let i=1;i<d.length;i++)if(String(d[i][1])===String(id))sh.getRange(i+1,7).setValue(description)}
function rescheduleFutureInstallments_(cardId){const card=getCards_().find(c=>c.id===String(cardId));if(!card)return;const sh=sheet_('Parcelas'),data=sh.getDataRange().getValues(),txMap={};rawTransactions_().forEach(t=>txMap[t.id]=t);const pays=getInvoicePayments_();for(let i=1;i<data.length;i++){const r=data[i];if(String(r[5])!==card.name||String(r[8])==='Pago')continue;const key=faturaKey_(r[5],r[2]);if(pays.some(p=>p.key===key))continue;const tx=txMap[String(r[1])];if(!tx)continue;const base=firstInvoiceDate_(parseAnyDate_(tx.date),card.due,card.close);const d=dateByMonthOffset_(base.getFullYear(),base.getMonth(),Number(r[3])-1,card.due);if(d>=new Date())sh.getRange(i+1,3).setValue(d)}}
function firstInvoiceDate_(purchaseDate,due,close){
  const d=new Date(purchaseDate.getFullYear(),purchaseDate.getMonth(),purchaseDate.getDate());
  const closeThisMonth=dateForDayOfMonth_(d.getFullYear(),d.getMonth(),close);
  let offset=d>closeThisMonth?1:0;
  let inv=dateByMonthOffset_(d.getFullYear(),d.getMonth(),offset,due);
  if(inv<=d)inv=dateByMonthOffset_(d.getFullYear(),d.getMonth(),offset+1,due);
  return inv;
}
function rawTransactions_(){return rc_('tx',function(){return rawTransactionRows_().map(r=>({id:String(r[0]),date:r[1],type:String(r[2]),description:String(r[3]),category:String(r[4]),payment:String(r[5]),card:String(r[6]),value:Number(r[8]||0),status:String(r[9]||'A pagar'),paidDate:r[10],tag:String(r[14]||''),recId:String(r[15]||'')}))})}
function rawTransactionRows_(){return rc_('txRows',function(){const d=sheet_('Lançamentos').getDataRange().getValues();return d.slice(1).filter(r=>r[0])})}
function numFromCell_(v){const D=function(y,m,d){return Math.round((Date.UTC(y,m,d)-Date.UTC(1899,11,30))/86400000)};
  if(v instanceof Date)return D(v.getFullYear(),v.getMonth(),v.getDate());
  if(typeof v==='string'){const m=v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(m)return D(+m[3],+m[2]-1,+m[1])}
  return Number(v)}
function rawInstallments_(){return rc_('inst',function(){const sh=sheet_('Parcelas'),d=sh.getDataRange().getValues(),tx=rawTransactions_(),tm={};tx.forEach(t=>tm[t.id]=t);return d.slice(1).filter(r=>r[0]).map(r=>({id:String(r[0]),parent:String(r[1]),invoice:r[2],part:numFromCell_(r[3]),total:numFromCell_(r[4]),card:String(r[5]),description:String(r[6]),value:Number(r[7]||0),status:String(r[8]||'A pagar'),paidDate:r[9],category:(tm[String(r[1])]||{}).category||'Outros'}))})}
function rawRecurring_(){return rc_('rec',function(){const d=sheet_('Recorrentes').getDataRange().getValues();return d.slice(1).filter(r=>r[0]).map(r=>({id:String(r[0]),type:String(r[1]),day:Number(r[2]),description:String(r[3]),category:String(r[4]),value:Number(r[5]||0),active:r[6]!==false&&String(r[6]).toLowerCase()!=='false',form:String(r[7]||'Conta'),card:String(r[8]||''),variable:r[11]===true||String(r[11]).toLowerCase()==='true'}))})}
function getCards_(){return rc_('cards',function(){return metaCache_('meta:cards',function(){const d=sheet_('Cartões').getDataRange().getValues(),out=[];for(let i=1;i<d.length;i++)if(d[i][0])out.push({id:String(d[i][0]),name:String(d[i][1]),due:Number(d[i][2]),close:Number(d[i][3]),active:d[i][4]!==false&&String(d[i][4]).toLowerCase()!=='false'});return out})})}
function getCategoryList_(type){return rc_('cat:'+type,function(){return metaCache_('meta:cat:'+type,function(){const d=sheet_('Categorias').getDataRange().getValues(),out=[];for(let i=1;i<d.length;i++)if(String(d[i][0])===type&&d[i][1])out.push(String(d[i][1]));return out.length?out:(type==='Receita'?CFG.incomeCats:CFG.expenseCats)})})}
function getConfig_(key,def){const d=rc_('cfg',function(){return sheet_('Configuração').getDataRange().getValues()}),r=d.find((x,i)=>i>0&&String(x[0])===key);return r&&r[1]!==''?r[1]:def}
function setConfig_(key,val){const sh=sheet_('Configuração'),d=sh.getDataRange().getValues(),i=d.findIndex((r,j)=>j>0&&String(r[0])===key);if(i>0)sh.getRange(i+1,2).setValue(val);else sh.appendRow([key,val])}
function seedDefaults_(ss){const c=ss.getSheetByName('Configuração');if(c.getLastRow()<2)c.getRange(2,1,3,2).setValues([['Saldo bancário atual',0],['Data do saldo',localDateString_(new Date())],['Meta padrão',0]]);else{if(getConfig_('Saldo bancário atual',null)===null)setConfig_('Saldo bancário atual',0);if(getConfig_('Data do saldo',null)===null)setConfig_('Data do saldo',localDateString_(new Date()))}/* seed de cartões pessoais removido na sanitização */const cats=ss.getSheetByName('Categorias');if(cats.getLastRow()<2){const rows=[];CFG.expenseCats.forEach(c=>rows.push(['Despesa',c]));CFG.incomeCats.forEach(c=>rows.push(['Receita',c]));cats.getRange(2,1,rows.length,2).setValues(rows)}}
function ensureHeaders_(sh,h){const cur=sh.getLastColumn()?sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String):[];if(cur.filter(Boolean).length===0)sh.getRange(1,1,1,h.length).setValues([h]);else h.filter(x=>!cur.some(c=>c.trim().toLowerCase()===x.toLowerCase())).forEach(x=>sh.getRange(1,sh.getLastColumn()+1).setValue(x))}
function formatSheets_(){const ss=SpreadsheetApp.getActive();Object.values(CFG.sheets).forEach(n=>{const s=ss.getSheetByName(n);if(!s)return;s.setFrozenRows(1);if(s.getLastRow()>0)s.getRange(1,1,1,s.getLastColumn()).setFontWeight('bold').setBackground('#1f4e78').setFontColor('#fff')});const pa=ss.getSheetByName('Parcelas');if(pa&&pa.getLastRow()>1)pa.getRange(2,4,pa.getLastRow()-1,2).setNumberFormat('0')}
function sheet_(n){const s=SpreadsheetApp.getActive().getSheetByName(n);if(!s)throw new Error('Aba '+n+' não encontrada. Execute upgrade().');return s}
function uid_(p){return p+'_'+Utilities.getUuid().slice(0,8)}
function parseDateInput_(s){if(s instanceof Date)return new Date(s.getFullYear(),s.getMonth(),s.getDate());const m=String(s||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)throw new Error('Data inválida.');return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]))}
function parseAnyDate_(d){if(d instanceof Date&&!isNaN(d))return new Date(d.getFullYear(),d.getMonth(),d.getDate());if(!d)return null;let s=String(d),m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(m)return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(m)return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));const x=new Date(d);return isNaN(x)?null:new Date(x.getFullYear(),x.getMonth(),x.getDate())}
function formatDate_(d){const x=parseAnyDate_(d);return x?Utilities.formatDate(x,Session.getScriptTimeZone()||'America/Sao_Paulo','dd/MM/yyyy'):''}
function localDateString_(d){return Utilities.formatDate(d,Session.getScriptTimeZone()||'America/Sao_Paulo','yyyy-MM-dd')}
function monthKey_(d){const x=parseAnyDate_(d);return x?Utilities.formatDate(x,Session.getScriptTimeZone()||'America/Sao_Paulo','yyyy-MM'):String(d||'')}
function dateKey_(s){const a=String(s).split('/');return a.length===3?a[2]+'-'+a[1]+'-'+a[0]:String(s)}
function inMonth_(d,ms,me){return !!d&&d>=ms&&d<=me}
// ─────────────────────────────────────────────────────────────────────────────
// DATAS SEGURAS EM MESES CURTOS
// Vencimento dia 30 em fevereiro virava 02/03 (o JS "transborda" para o mês
// seguinte). Regra: quando o dia não existe no mês, usar o último dia do mês.
// ─────────────────────────────────────────────────────────────────────────────
function dateForDayOfMonth_(year,month,day){
  const lastDay=new Date(year,month+1,0).getDate();
  return new Date(year,month,Math.min(Number(day)||1,lastDay));
}
function dateByMonthOffset_(baseYear,baseMonth,offset,day){
  const ref=new Date(baseYear,baseMonth+offset,1);
  return dateForDayOfMonth_(ref.getFullYear(),ref.getMonth(),day);
}
function addDays_(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
function runSelfTestsV8(){
  const boot=getMobileBootstrap(localDateString_(new Date()).slice(0,7));
  const tests=[{name:'Bootstrap mobile retorna APP',pass:!!boot&&!!boot.app,got:!!boot&&!!boot.app,expected:true},{name:'Bootstrap mobile sem exceção fatal',pass:!!boot,got:!!boot,expected:true}];
  return {ok:tests.every(t=>t.pass),tests,dashboardError:boot.error||''};
}
function runSelfTestsV7(){
  const tests=[];
  const d1=firstInvoiceDate_(new Date(2026,8,2),2,22); tests.push({name:'Cartão A 02/09 -> 02/10',pass:localDateString_(d1)==='2026-10-02',got:localDateString_(d1),expected:'2026-10-02'});
  const d2=firstInvoiceDate_(new Date(2026,8,23),2,22); tests.push({name:'Cartão A 23/09 -> 02/11',pass:localDateString_(d2)==='2026-11-02',got:localDateString_(d2),expected:'2026-11-02'});
  const d3=firstInvoiceDate_(new Date(2026,8,2),21,11); tests.push({name:'Cartão B 02/09 -> 21/09',pass:localDateString_(d3)==='2026-09-21',got:localDateString_(d3),expected:'2026-09-21'});
  let rem=1000;const vals=[333.33,333.33,333.34];rem=Number((rem-vals[0]-vals[1]-vals[2]).toFixed(2));tests.push({name:'Parcelas somam exatamente R$ 1.000,00',pass:rem===0,got:rem,expected:0});
  return {ok:tests.every(t=>t.pass),tests};
}
const MSG_CANCEL_PAGA='Esta compra está em uma fatura que já tem pagamento e não pode ser cancelada.';
function isAmount_(v){const n=typeof v==='number'?v:(typeof v==='string'&&v.trim()!==''?Number(v):NaN);return isFinite(n)&&n>0}
function isDateInput_(s){const m=String(s||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return false;const d=new Date(+m[1],+m[2]-1,+m[3]);return d.getMonth()===+m[2]-1&&d.getDate()===+m[3]}
function validateStatus_(type,status){if((type==='Receita'?CFG.incomeStatuses:CFG.expenseStatuses).indexOf(status)<0)throw new Error('Status inválido.')}
// Tudo é conferido ANTES de qualquer escrita. old = linha atual (na edição), para não travar dados antigos inalterados.
function validateTransaction_(p,old){
  if(!p||!p.date||!String(p.description||'').trim()||p.value===''||p.value===undefined)throw new Error('Preencha data, descrição e valor.');
  if(!isAmount_(p.value))throw new Error('Valor inválido. Use um número maior que zero, com ponto decimal.');
  if(!isDateInput_(p.date)||(p.paidDate&&!isDateInput_(p.paidDate)))throw new Error('Data inválida.');
  if(p.type!=='Receita'&&p.type!=='Despesa')throw new Error('Tipo inválido.');
  if(p.status)validateStatus_(p.type,p.status);
  if(p.payment&&['Conta','Pix','Cartão'].indexOf(p.payment)<0)throw new Error('Forma de pagamento inválida.');
  const cat=String(p.category||'').trim();
  if(!cat)throw new Error('Selecione a categoria.');
  if(!(old&&cat===String(old[4]).trim())&&getCategoryList_(p.type).indexOf(cat)<0)throw new Error('Categoria não cadastrada.');
  if(p.payment==='Cartão'){
    if(p.type==='Receita')throw new Error('Receita não pode usar cartão.');
    if(!p.card)throw new Error('Selecione o cartão.');
    const card=getCards_().find(c=>c.name===String(p.card).trim());
    if(!card)throw new Error('Cartão não encontrado.');
    // Cartão inativo não recebe compra nova; editar uma compra que já era dele continua permitido.
    if(!card.active&&!(old&&String(old[6])===card.name))throw new Error('Cartão inativo.');
    const q=Number(p.installments||1);
    if(!(q>=1&&q<=360&&Math.floor(q)===q))throw new Error('Número de parcelas inválido.');
  }
}
function validateRecurring_(p){if(!p||!p.description||!p.day||p.value==='')throw new Error('Preencha descrição, dia e valor.');if(!(Number(p.day)>=1&&Number(p.day)<=31))throw new Error('Dia deve estar entre 1 e 31.');if(!isAmount_(p.value))throw new Error('Valor inválido. Use um número maior que zero, com ponto decimal.')}
function getFirstInvoiceLabel_(id){const r=rawInstallments_().find(x=>x.parent===String(id));return r?formatDate_(r.invoice):''}
function deleteInstallmentsFor_(id){const sh=sheet_('Parcelas'),d=sh.getDataRange().getValues();for(let i=d.length-1;i>=1;i--)if(String(d[i][1])===String(id))sh.deleteRow(i+1)}
function faturaKey_(card,invoice){return String(card)+'|'+localDateString_(parseAnyDate_(invoice))}
function legacyPaidForInvoice_(key,pays,raw){if(pays.some(p=>p.key===key))return 0;return raw.filter(r=>faturaKey_(r.card,r.invoice)===key&&r.status==='Pago').reduce((s,r)=>s+r.value,0)}
function recurringForecastForMonth_(rec,tx,ms,me){return rec.filter(r=>r.active).filter(r=>{const d=dateForDayOfMonth_(ms.getFullYear(),ms.getMonth(),r.day);return d>=ms&&d<=me&&!hasMatchingRecurringTx_(tx,r,ms,me)})}
// Encontra o lançamento real correspondente a um recorrente no mês.
// Primeiro pelo vínculo por ID (confiável). Só cai no casamento por descrição
// para lançamentos antigos, feitos antes de existir a coluna RecorrenteID.
// Índice montado UMA vez por requisição: mês+recorrente -> lançamento.
// Antes isso era uma varredura linear dos 1.200+ lançamentos a cada consulta,
// repetida ~250 vezes por carregamento do Dashboard — era o que travava a tela.
function recTxIndex_(tx){return rc_('recIdx',function(){
  const byId={},byDesc={};
  tx.forEach(function(t){
    if(t.status==='Cancelado')return;
    const d=parseAnyDate_(t.date);if(!d)return;
    const mk=monthKey_(d),rid=String(t.recId||'');
    if(rid){const k=rid+'|'+mk;(byId[k]=byId[k]||[]).push(t)}
    const kd=[t.type,t.category,String(t.description).trim().toLowerCase(),mk].join('|');if(!byDesc[kd])byDesc[kd]=t
  });
  return {byId,byDesc};
})}
function findRecurringTx_(tx,r,ms,me){
  const idx=recTxIndex_(tx),mk=monthKey_(ms);
  // O RecorrenteID só vale se a descrição também bater: protege contra a coluna P sair do lugar
  // (ex.: ordenar a aba sem incluir todas as colunas) e ligar compras comuns a contas fixas.
  const nm=String(r.description).trim().toLowerCase();
  const linked=(idx.byId[String(r.id)+'|'+mk]||[]).find(t=>String(t.description).trim().toLowerCase()===nm);
  return linked
      || idx.byDesc[[r.type,r.category,String(r.description).trim().toLowerCase(),mk].join('|')]
      || null;
}
function hasMatchingRecurringTx_(tx,r,ms,me){return !!findRecurringTx_(tx,r,ms,me)}
// Valor esperado de um recorrente. Quando marcado como "valor variável"
// (água, luz…), usa a média dos últimos 3 pagamentos reais em vez de fingir
// que o valor é fixo. Sem histórico ainda, cai no valor cadastrado.
function expectedRecurringValue_(r,tx){
  if(!r.variable||!tx)return Number(r.value||0);
  return rc_('expval:'+r.id,function(){
    const pagos=tx.filter(t=>String(t.recId||'')===String(r.id)&&String(t.description).trim().toLowerCase()===String(r.description).trim().toLowerCase()&&(t.status==='Pago'||t.status==='Recebido'))
      .map(function(t){return {v:Number(t.value||0),k:monthKey_(parseAnyDate_(t.date)||new Date(0))}})
      .sort(function(a,b){return b.k.localeCompare(a.k)}).slice(0,3).map(function(x){return x.v});
    if(!pagos.length)return Number(r.value||0);
    return round2_(pagos.reduce(function(s,v){return s+v},0)/pagos.length);
  });
}
function hasIncome_(tx,cat,ms,me){return tx.some(t=>t.type==='Receita'&&t.category===cat&&t.status!=='Cancelado'&&inMonth_(parseAnyDate_(t.status==='Recebido'?t.paidDate||t.date:t.date),ms,me))}
function sumRecurringMonth_(rec,ms,me,type,tx){return rec.filter(r=>r.active&&r.type===type).reduce(function(s,r){
  const d=dateForDayOfMonth_(ms.getFullYear(),ms.getMonth(),r.day);
  if(d<ms||d>me)return s;
  // Se a conta já foi lançada de verdade no mês, ela entra pelo lançamento —
  // somar o molde também contaria duas vezes.
  if(tx&&hasMatchingRecurringTx_(tx,r,ms,me))return s;
  return s+expectedRecurringValue_(r,tx);
},0)}
function sumAccountExpensesForecast_(tx,ms,me){return tx.filter(r=>r.type==='Despesa'&&r.payment!=='Cartão'&&r.status==='A pagar'&&inMonth_(parseAnyDate_(r.date),ms,me)).reduce((s,r)=>s+r.value,0)}
function projectedIncomeMonth_(tx,k,ms,me,rec){let s=0;tx.filter(r=>r.type==='Receita'&&r.status!=='Cancelado'&&inMonth_(parseAnyDate_(r.status==='Recebido'?r.paidDate||r.date:r.date),ms,me)).forEach(r=>s+=r.value);return s+sumRecurringMonth_(rec,ms,me,'Receita',tx)}


/** Dashboard V2: competência, caixa, filtros anuais, 13 meses e conciliação. */
// Listas da Home do celular: 6 últimos movimentos e 3 próximos vencimentos (uma chamada só).
function homeLists_(){const rows=searchTransactions({}),today=localDateString_(new Date());
  const key=function(d){const p=String(d).split('/');return p.length===3?p[2]+'-'+p[1]+'-'+p[0]:String(d)};
  const due=rows.filter(function(r){return r.payment!=='Cartão'&&(r.status==='A pagar'||r.status==='A receber')&&key(r.date)>=today}).sort(function(a,b){return key(a.date).localeCompare(key(b.date))}).slice(0,3);
  // "Últimos movimentos" = o que já aconteceu (data até hoje); contas futuras ficam em "Próximos vencimentos".
  return {recent:rows.filter(function(r){return key(r.date)<=today}).slice(0,6),due:due}}
// ===== Etapa 4: visão de futuro =====
// Tudo que ainda vai sair da conta entre hoje e hoje+N dias (itens vencidos entram no mês atual).
// Fontes (mesmas do saldo projetado): faturas com saldo, lançamentos de conta/pix em aberto e
// recorrentes de despesa ainda não lançados. Parcelas já estão dentro das faturas.
function commitmentItems_(endDate){
  const now=new Date(),today=parseAnyDate_(now),tx=rawTransactions_(),rec=rawRecurring_(),items=[],fixNames={};rec.forEach(function(r){fixNames[String(r.description).trim().toLowerCase()]=1});
  const push=function(date,desc,value,kind,extra){const d=date<today?today:date;items.push(Object.assign({date:localDateString_(date),month:localDateString_(d).slice(0,7),overdue:date<today,description:desc,value:round2_(value),kind:kind},extra||{}))};
  buildInvoiceLedger_().invoices.forEach(function(i){const d=parseAnyDate_(i.dueISO);if(d&&d<=endDate&&i.outstanding>0)push(d,'Fatura '+i.card,i.outstanding,'fatura',{key:i.key,status:i.status})});
  tx.forEach(function(r){if(r.type!=='Despesa'||r.payment==='Cartão'||r.status==='Pago'||r.status==='Cancelado')return;const d=parseAnyDate_(r.date);if(d&&d<=endDate)push(d,r.description,r.value,fixNames[String(r.description).trim().toLowerCase()]?'fixa':'outra',{id:r.id})});
  rec.filter(function(r){return r.active&&r.type==='Despesa'}).forEach(function(r){
    let c=new Date(now.getFullYear(),now.getMonth(),1);
    while(c<=endDate){const ms=new Date(c.getFullYear(),c.getMonth(),1),me=new Date(c.getFullYear(),c.getMonth()+1,0),d=new Date(c.getFullYear(),c.getMonth(),Math.min(r.day,me.getDate()));
      if(d>now&&d<=endDate&&!hasMatchingRecurringTx_(tx,r,ms,me))push(d,r.description,expectedRecurringValue_(r,tx),'fixa',{projected:true,recId:r.id});
      c.setMonth(c.getMonth()+1)}});
  return items.filter(function(i){return i.value>0});
}
function getCommitments90(days){return withCache_(function(){
  const n=Number(days)||90,today=parseAnyDate_(new Date()),end=new Date(today.getFullYear(),today.getMonth(),today.getDate()+n);
  const items=commitmentItems_(end).sort(function(a,b){return a.date.localeCompare(b.date)});
  const by={};items.forEach(function(i){const m=by[i.month]=by[i.month]||{month:i.month,total:0,fatura:0,fixa:0,outra:0,items:[]};m.total+=i.value;m[i.kind]+=i.value;m.items.push(i)});
  const months=Object.keys(by).sort().map(function(k){const m=by[k];['total','fatura','fixa','outra'].forEach(function(f){m[f]=round2_(m[f])});return m});
  return {from:localDateString_(today),to:localDateString_(end),days:n,total:round2_(items.reduce(function(a,i){return a+i.value},0)),overdue:round2_(items.filter(function(i){return i.overdue}).reduce(function(a,i){return a+i.value},0)),months:months};
})}
// "Livre para gastar": saldo atual + receitas previstas no horizonte − tudo que vence no horizonte
// (inclui vencidos em aberto). Horizonte padrão 7 dias (config "Dias livre para gastar").
function getFreeToSpend(){return withCache_(function(){
  const h=Math.max(1,Number(getConfig_('Dias livre para gastar',7))||7),now=new Date(),today=parseAnyDate_(now),end=new Date(today.getFullYear(),today.getMonth(),today.getDate()+h);
  const balance=Number(getConfig_('Saldo bancário atual',0))||0,tx=rawTransactions_();
  let income=0;
  tx.forEach(function(r){if(r.type!=='Receita'||r.payment==='Cartão'||r.status==='Recebido'||r.status==='Cancelado')return;const d=parseAnyDate_(r.date);if(d&&d>=today&&d<=end)income+=r.value});
  rawRecurring_().filter(function(r){return r.active&&r.type==='Receita'}).forEach(function(r){const ms=new Date(now.getFullYear(),now.getMonth(),1),me=new Date(now.getFullYear(),now.getMonth()+1,0),d=new Date(now.getFullYear(),now.getMonth(),Math.min(r.day,me.getDate()));if(d>now&&d<=end&&!hasMatchingRecurringTx_(tx,r,ms,me))income+=expectedRecurringValue_(r,tx)});
  const out=commitmentItems_(end),bills=out.filter(function(i){return i.kind!=='fatura'}).reduce(function(a,i){return a+i.value},0),inv=out.filter(function(i){return i.kind==='fatura'}).reduce(function(a,i){return a+i.value},0),over=out.filter(function(i){return i.overdue}).reduce(function(a,i){return a+i.value},0);
  const free=round2_(balance+income-bills-inv);
  return {value:free,deficit:free<0,days:h,balance:round2_(balance),income:round2_(income),bills:round2_(bills),invoices:round2_(inv),overdue:round2_(over)};
})}
// Fixas × variáveis, por competência. Fixa = veio de recorrente (RecorrenteID) ou tem a mesma descrição de um
// recorrente de despesa cadastrado (para pegar o histórico anterior à vinculação). Variável = o resto.
function getFixedVsVariable(year){return withCache_(function(){
  const y=Number(year)||new Date().getFullYear(),fixed=Array(12).fill(0),variable=Array(12).fill(0);
  const names={};rawRecurring_().filter(function(r){return r.type==='Despesa'}).forEach(function(r){names[String(r.description).trim().toLowerCase()]=1});
  competenceExpenses_().forEach(function(r){const d=parseAnyDate_(r.date);if(!d||d.getFullYear()!==y)return;((names[String(r.description).trim().toLowerCase()])?fixed:variable)[d.getMonth()]+=r.value});
  const sf=fixed.reduce(function(a,v){return a+v},0),sv=variable.reduce(function(a,v){return a+v},0);
  return {year:y,fixed:fixed.map(round2_),variable:variable.map(round2_),totalFixed:round2_(sf),totalVariable:round2_(sv),fixedShare:sf+sv>0?round2_(sf/(sf+sv)*100):0};
})}
function getDashboardV2(filters){return withCache_(function(){
  filters=filters||{};
  const today=localDateString_(new Date());
  const month=String(filters.month||today.slice(0,7));
  const year=Number(month.slice(0,4));
  const d=getDashboardData(month), annual=getAnnualDashboard_(year), summary=getPeriodSummary_(year,month,'month');
  // Os gráficos do ano vão de Jan até o mês selecionado; os KPIs do resumo são sempre do mês.
  const cutoff=Number(month.slice(5,7));
  const ytd=getPeriodBounds_(year,month,'ytd');
  const categoriesYTD=categoryBreakdownRange_(ytd.start,ytd.end);
  d.staleOpen=staleOpenItems_();
  d.home=homeLists_();
  d.free=getFreeToSpend();
  Object.assign(d,summary,{period:'month',year,cutoff,committed:summary.toPay,annualExpenses:annual.expenses,annualExpensesCard:annual.expensesCard,annualExpensesAcct:annual.expensesAcct,annualIncome:annual.income,annualCashOut:annual.cashOut,expenseAverage:annual.expenseAverage,categoriesYTD});
  return d;
})}
// Soma despesas por categoria real dentro de um intervalo de datas qualquer (usa a mesma
// alocação de pagamento de fatura por item que o mês único já usava). Sem projeção de
// recorrentes — é só o que já foi realmente lançado/comprado, para a visão "acumulado do ano".
// Gasto por categoria num intervalo, por COMPETÊNCIA (quando o gasto aconteceu).
// Regra: compra no cartão entra pela data e categoria da COMPRA, independente de a
// fatura estar paga ou não. Antes o cartão entrava pelo saldo em aberto da fatura,
// então fatura quitada zerava o gasto e ele sumia do gráfico.
// Pagamento de fatura NÃO entra aqui: é saída de caixa, não gasto novo.
// Despesas para análise de gasto. Toda compra de cartão PARCELADA entra parcela a parcela, no mês da fatura
// de cada parcela (não o valor inteiro na data da compra); à vista e conta/pix entram na data do lançamento.
// Não altera lançamentos, faturas nem saldo: só gráficos, médias, categorias e resumos.
function competenceExpenses_(){return rc_('compExp',function(){
  const parts={};rawInstallments_().forEach(function(p){(parts[p.parent]=parts[p.parent]||[]).push(p)});
  const out=[];
  rawTransactions_().forEach(function(r){
    if(r.status==='Cancelado'||r.type!=='Despesa')return;
    const ps=parts[r.id];
    if(r.payment==='Cartão'&&ps&&ps.length>1){
      ps.forEach(function(p){out.push(Object.assign({},r,{date:p.invoice,value:p.value,spread:true}))});
    }else out.push(r);
  });
  return out})}
function categoryBreakdownRange_(ms,me){
  const tx=competenceExpenses_(),cats={};
  tx.forEach(r=>{
    if(!inMonth_(parseAnyDate_(r.date),ms,me))return;
    cats[r.category]=(cats[r.category]||0)+r.value;
  });
  return Object.entries(cats).map(([k,v])=>[k,0,0,0,round2_(v)]).sort((a,b)=>b[4]-a[4]);
}
function getAnnualDashboard_(year){
  const expenses=Array(12).fill(0),expCard=Array(12).fill(0),expAcct=Array(12).fill(0),income=Array(12).fill(0),cashOut=Array(12).fill(0);
  rawTransactions_().forEach(r=>{
    if(r.status==='Cancelado')return;
    const competence=parseAnyDate_(r.date);
    const cashDate=(r.status==='Recebido'||r.status==='Pago')?parseAnyDate_(r.paidDate||r.date):null;
    if(cashDate&&cashDate.getFullYear()===year){
      if(r.type==='Receita'&&r.status==='Recebido')income[cashDate.getMonth()]+=r.value;
      if(r.type==='Despesa'&&r.payment!=='Cartão'&&r.status==='Pago')cashOut[cashDate.getMonth()]+=r.value;
    }
  });
  competenceExpenses_().forEach(r=>{const c=parseAnyDate_(r.date);if(c&&c.getFullYear()===year){expenses[c.getMonth()]+=r.value;(r.payment==='Cartão'?expCard:expAcct)[c.getMonth()]+=r.value}});
  getInvoicePayments_().forEach(p=>{const d=parseAnyDate_(p.date);if(d&&d.getFullYear()===year)cashOut[d.getMonth()]+=p.value;});
  const now=new Date(), divisor=year===now.getFullYear()?now.getMonth()+1:12;
  return {expenses:expenses.map(round2_),expensesCard:expCard.map(round2_),expensesAcct:expAcct.map(round2_),income:income.map(round2_),cashOut:cashOut.map(round2_),expenseAverage:round2_(expenses.slice(0,divisor).reduce((s,v)=>s+v,0)/Math.max(1,divisor))};
}
function getPeriodBounds_(year,month,period){
  if(period==='month'){const start=new Date(month+'-01T00:00:00');return {start,end:new Date(start.getFullYear(),start.getMonth()+1,0)};}
  // Acumulado do ano: de 1º de janeiro até o fim do mês selecionado.
  const start=new Date(year,0,1),mStart=new Date(month+'-01T00:00:00');
  return {start,end:new Date(mStart.getFullYear(),mStart.getMonth()+1,0)};
}
function getPeriodSummary_(year,month,period){
  const b=getPeriodBounds_(year,month,period);let received=0,paid=0,paidAcc=0,paidInv=0,toPay=0,toReceive=0,competenceExpenses=0;
  rawTransactions_().forEach(r=>{
    if(r.status==='Cancelado')return;
    const dc=parseAnyDate_(r.date),dp=(r.status==='Recebido'||r.status==='Pago')?parseAnyDate_(r.paidDate||r.date):null;
    if(dp&&dp>=b.start&&dp<=b.end){if(r.type==='Receita'&&r.status==='Recebido')received+=r.value;if(r.type==='Despesa'&&r.payment!=='Cartão'&&r.status==='Pago'){paid+=r.value;paidAcc+=r.value;}}
    if(dc&&dc>=b.start&&dc<=b.end){if(r.type==='Receita'&&r.status==='A receber')toReceive+=r.value;if(r.type==='Despesa'&&r.payment!=='Cartão'&&r.status==='A pagar')toPay+=r.value;}
  });
  competenceExpenses_().forEach(r=>{const dc=parseAnyDate_(r.date);if(dc&&dc>=b.start&&dc<=b.end)competenceExpenses+=r.value});
  getInvoicePayments_().forEach(p=>{const d=parseAnyDate_(p.date);if(d&&d>=b.start&&d<=b.end){paid+=p.value;paidInv+=p.value;}});
  getInvoicesData().forEach(i=>{const d=parseAnyDate_(i.due);if(d&&d>=b.start&&d<=b.end&&i.outstanding>0)toPay+=i.outstanding;});
  return {received:round2_(received),paid:round2_(paid),paidAccounts:round2_(paidAcc),paidInvoices:round2_(paidInv),toPay:round2_(toPay),toReceive:round2_(toReceive),competenceExpenses:round2_(competenceExpenses),periodResult:round2_(received-competenceExpenses)};
}
function reconcileBankBalance(value,dateTime,notes){return withLock_(()=>{
  const informed=Number(value);if(!isFinite(informed))throw new Error('Informe um saldo válido.');
  const calculated=Number(getConfig_('Saldo bancário atual',0));
  const dt=dateTime?new Date(dateTime):new Date();if(isNaN(dt.getTime()))throw new Error('Data e hora inválidas.');
  const difference=round2_(informed-calculated);
  sheet_('Conciliações').appendRow([uid_('CONC'),dt,informed,calculated,difference,String(notes||''),new Date()]);
  setConfig_('Saldo bancário atual',informed);setConfig_('Data do saldo',localDateString_(dt));setConfig_('DataHora da conciliação',dt);
  return {ok:true,balance:informed,calculated,difference,date:localDateString_(dt)};
})}
function getReconciliationsData(){const d=sheet_('Conciliações').getDataRange().getValues();return d.slice(1).filter(r=>r[0]).map(r=>({id:String(r[0]),date:r[1],informed:Number(r[2]||0),calculated:Number(r[3]||0),difference:Number(r[4]||0),notes:String(r[5]||'')})).reverse();}
function getLastReconciliation_(){const rows=getReconciliationsData();return rows.length?rows[0]:null;}
function round2_(n){return Number(Number(n||0).toFixed(2));}

function diagnoseInvoiceDate(cardName,dateStr){const card=getCards_().find(c=>c.name===String(cardName));if(!card)throw new Error('Cartão não encontrado.');const d=parseDateInput_(dateStr);const inv=firstInvoiceDate_(d,card.due,card.close);return {card:card.name,purchaseDate:formatDate_(d),closingDay:card.close,dueDay:card.due,firstInvoice:formatDate_(inv),firstInvoiceISO:localDateString_(inv)};}


// ═══════════════════════════════════════════════════════════════════════════
// CONTAS FIXAS DO MÊS (painel de acompanhamento)
// Um recorrente é um MOLDE. Aqui ele vira conta de verdade do mês, ligada pelo
// RecorrenteID — é isso que permite marcar como pago, corrigir o valor quando
// vem diferente (água 100 → 101) e não contar duas vezes na projeção.
// ═══════════════════════════════════════════════════════════════════════════
function fixedBillsBounds_(month){
  const m=String(month||localDateString_(new Date()).slice(0,7));
  const ms=new Date(m+'-01T00:00:00'),me=new Date(ms.getFullYear(),ms.getMonth()+1,0);
  return {m,ms,me};
}
function getFixedBillsMonth(month){return withCache_(function(){
  const b=fixedBillsBounds_(month),today=parseAnyDate_(new Date());
  const rec=rawRecurring_().filter(r=>r.active),tx=rawTransactions_();
  const rows=rec.map(function(r){
    const due=dateForDayOfMonth_(b.ms.getFullYear(),b.ms.getMonth(),r.day);
    const t=findRecurringTx_(tx,r,b.ms,b.me);
    const expected=expectedRecurringValue_(r,tx);
    const pago=t&&(t.status==='Pago'||t.status==='Recebido');
    let status='Previsto';
    if(t)status=pago?'Pago':((parseAnyDate_(t.date)<today)?'Vencida':'A pagar');
    else if(due<today)status='Vencida';
    return {id:r.id,description:r.description,category:r.category,type:r.type,day:r.day,
      variable:!!r.variable,due:formatDate_(due),dueISO:localDateString_(due),
      expected:round2_(expected),templateValue:round2_(r.value),
      txId:t?t.id:'',value:round2_(t?t.value:expected),status:status,
      paidDate:(t&&t.paidDate)?formatDate_(t.paidDate):'',linked:!!t,
      diff:(t&&r.variable)?round2_(t.value-r.value):0};
  }).sort(function(a,b2){return a.dueISO.localeCompare(b2.dueISO)});
  const sum=f=>round2_(rows.filter(f).reduce((s,x)=>s+x.value,0));
  return {month:b.m,rows,
    total:sum(()=>true),totalPago:sum(x=>x.status==='Pago'),
    totalAberto:sum(x=>x.status!=='Pago'),totalVencido:sum(x=>x.status==='Vencida'),
    count:rows.length,countPago:rows.filter(x=>x.status==='Pago').length,
    countPendente:rows.filter(x=>x.status!=='Pago').length,
    countSemLancamento:rows.filter(x=>!x.linked).length};
})}
// Cria de uma vez os lançamentos do mês que ainda não existem (status A pagar).
// Não mexe no saldo: só entra no caixa quando for marcado como pago.
function generateFixedBills(month){return withLock_(function(){
  const b=fixedBillsBounds_(month);
  const rec=rawRecurring_().filter(r=>r.active),tx=rawTransactions_();
  const sh=sheet_('Lançamentos'),now=new Date(),rows=[],nomes=[];
  rec.forEach(function(r){
    if(findRecurringTx_(tx,r,b.ms,b.me))return; // já existe, não duplica
    const due=dateForDayOfMonth_(b.ms.getFullYear(),b.ms.getMonth(),r.day);
    const val=expectedRecurringValue_(r,tx);
    rows.push([uid_('TX'),due,r.type,r.description,r.category,r.form||'Conta','',1,val,
      r.type==='Receita'?'A receber':'A pagar','','Gerado das contas fixas',now,now,'',String(r.id)]);
    nomes.push(r.description);
  });
  if(rows.length)sh.getRange(sh.getLastRow()+1,1,rows.length,rows[0].length).setValues(rows);
  return {ok:true,criados:rows.length,nomes:nomes,
    message:rows.length?(rows.length+' conta(s) gerada(s) para o mês.'):'Todas as contas fixas do mês já estavam lançadas.'};
})}
// Marca uma conta fixa como paga, já aceitando o valor real (que pode ser
// diferente do previsto). Cria o lançamento se ele ainda não existir.
function payFixedBill(p){return withLock_(function(){
  if(!p||!p.recId)throw new Error('Conta fixa inválida.');
  const val=Number(p.value);
  if(!(val>0))throw new Error('Informe um valor maior que zero.');
  const b=fixedBillsBounds_(p.month);
  const r=rawRecurring_().find(x=>String(x.id)===String(p.recId));
  if(!r)throw new Error('Conta fixa não encontrada.');
  const due=dateForDayOfMonth_(b.ms.getFullYear(),b.ms.getMonth(),r.day);
  const dataPg=p.paidDate?parseDateInput_(p.paidDate):due;
  const status=r.type==='Receita'?'Recebido':'Pago';
  const t=findRecurringTx_(rawTransactions_(),r,b.ms,b.me);
  const sh=sheet_('Lançamentos'),now=new Date();
  if(t){
    const data=sh.getDataRange().getValues(),idx=data.findIndex((x,i)=>i>0&&String(x[0])===String(t.id));
    if(idx<1)throw new Error('Lançamento vinculado não encontrado.');
    const old=data[idx],row=old.slice();
    row[8]=val;row[9]=status;row[10]=dataPg;row[13]=now;row[15]=String(r.id);
    applyBalanceDelta_(cashEffectFromRow_(row)-cashEffectFromRow_(old));
    sh.getRange(idx+1,1,1,row.length).setValues([row]);
  }else{
    const row=[uid_('TX'),due,r.type,r.description,r.category,r.form||'Conta','',1,val,status,dataPg,
      'Pago pelo painel de contas fixas',now,now,'',String(r.id)];
    sh.appendRow(row);
    applyBalanceDelta_(cashEffectFromRow_(row));
  }
  return {ok:true};
})}
// Desfaz o pagamento (volta para A pagar) sem apagar o lançamento.
function unpayFixedBill(p){return withLock_(function(){
  if(!p||!p.txId)throw new Error('Lançamento inválido.');
  const sh=sheet_('Lançamentos'),data=sh.getDataRange().getValues();
  const idx=data.findIndex((x,i)=>i>0&&String(x[0])===String(p.txId));
  if(idx<1)throw new Error('Lançamento não encontrado.');
  const old=data[idx],row=old.slice();
  row[9]=String(old[2])==='Receita'?'A receber':'A pagar';row[10]='';row[13]=new Date();
  applyBalanceDelta_(cashEffectFromRow_(row)-cashEffectFromRow_(old));
  sh.getRange(idx+1,1,1,row.length).setValues([row]);
  return {ok:true};
})}
