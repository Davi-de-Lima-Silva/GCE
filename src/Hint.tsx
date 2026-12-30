import {useEffect,useId,useRef,useState} from 'react'
import {createPortal} from 'react-dom'

const tips:Record<string,string>={
 'Ticket médio':'Valor médio de cada venda válida. Se 4 vendas somaram R$ 200, o ticket médio foi R$ 50.',
 'Vendido':'Total das vendas válidas do período, já descontadas as devoluções. R$ 80 pagos e R$ 20 pendentes somam R$ 100 vendidos.',
 'Recebido':'Vendas do período marcadas como pagas, mesmo que o pagamento tenha ocorrido depois. Exemplo: uma venda de R$ 80 quitada por Pix.',
 'Em aberto':'Valor que falta receber das vendas do período. Se vendeu R$ 100 e recebeu R$ 80, há R$ 20 em aberto.',
 'Pedidos abertos':'Encomendas ainda não entregues nem canceladas. Um pedido pronto para retirada ainda está em aberto.',
 'Vendas válidas':'Vendas que não foram canceladas. De 5 vendas com 1 cancelamento, ficam 4 válidas.',
 'Cancelamentos':'Vendas do período que foram canceladas. Exemplo: uma venda lançada duas vezes e depois cancelada.',
 'Peças vendidas':'Unidades das vendas válidas após trocas e devoluções. Se vendeu 5 e o cliente devolveu 1, ficam 4.',
 'Peças recebidas':'Unidades que entraram no estoque no período, sem contagens iniciais. Duas entregas de 5 somam 10.',
 'Peças físicas':'Peças em estoque, incluindo as reservadas e sem a quarentena. Com 2 livres e 1 reservada, há 3 físicas.',
 'Reservadas':'Peças separadas para pedidos em aberto. Se reservar 1 de 2 camisas M, só 1 fica livre.',
 'Livres':'Quantidade disponível para venda ou nova encomenda. De 10 físicas com 3 reservadas, sobram 7 livres.',
 'Entradas hoje':'Unidades adicionadas hoje por entrada de estoque. Exemplo: 8 camisas recebidas do fornecedor.',
 'Vendas hoje':'Valor das vendas válidas de hoje, inclusive as pendentes. Duas vendas de R$ 30 somam R$ 60.',
 'Entradas e saídas (peças)':'Entradas e contagens iniciais comparadas às unidades vendidas. Uma reserva só vira saída na entrega.',
 'Vendas (R$)':'Soma das vendas válidas em cada intervalo. No diário, cada barra reúne 3 horas de vendas.',
 'Quantidade':'Número de unidades da variação escolhida. Para três camisas M, digite 3.',
 'Quantidade (recebida ou contada)':'Na entrada, informe o que chegou. Na contagem ou ajuste, informe o total encontrado. Se tinha 5 e recebeu 2, use 2 para entrada ou 7 para contagem.',
 'Custo unitário (R$, para entrada)':'Quanto custou cada unidade. Se pagou R$ 100 por 5 peças, informe 20,00.',
 'Fornecedor (entrada) ou motivo (ajuste)':'Na entrada, indique quem forneceu as peças. No ajuste, explique a divergência, como “1 peça danificada”.',
 'Cliente ou referência':'Nome ou identificação da encomenda. Exemplo: Júlia • turma 2026.',
 'Valor total combinado (R$)':'Preço de todas as peças deste pedido. Para 2 peças de R$ 45, digite 90,00.',
 'Valor final da venda (R$)':'Total a cobrar após descontos. Para duas camisas de R$ 50 com R$ 10 de desconto, digite 90,00.',
 'Forma de pagamento':'Como o cliente pagou ou pagará. Exemplo: Pix ou dinheiro.',
 'Status do pagamento':'Escolha Concluído se já recebeu o dinheiro ou Pendente se ainda falta receber.',
 'Nome':'Nome do produto sem a cor ou tamanho. Exemplo: Camiseta básica.',
 'Categoria':'Grupo do produto. Exemplo: Camisetas ou Acessórios.',
 'Modelo':'Identifica o corte ou estilo. Exemplo: Gola V.',
 'Código base':'Identificador do produto antes das variações. Exemplo: CAM01 pode gerar CAM01-PT-M.',
 'Cores (separe por vírgula)':'Liste as cores separadas por vírgulas. Exemplo: Preta, Branca.',
 'Tamanhos (separe por vírgula)':'Liste os tamanhos separados por vírgulas. Exemplo: P, M, G.',
 'Estoque mínimo':'Limite para alertar sobre pouco saldo em cada variação. Use 3 para acompanhar quando restarem 3 peças livres ou menos.',
 'Variação':'Combinação específica do produto. Busque por código, nome, cor ou tamanho, como CAM-PT-M ou camisa preta M.',
 'Excluir produto':'Remove o produto inteiro e todas as variações. Por exemplo, excluir CAM inclui CAM-P e CAM-M. O histórico é mantido.',
 'Situação':'Indica como está o saldo livre em relação ao mínimo. Exemplo: com zero livres, a peça está esgotada.',
 'A reembolsar':'Total que falta devolver aos clientes. Se deve R$ 50 e já devolveu R$ 20, faltam R$ 30.',
 'Condição':'Peças aptas voltam à venda. Uma camiseta com defeito fica separada em quarentena.',
 'Valor total das substitutas (R$)':'Preço de todas as peças entregues na troca. Para duas de R$ 40, informe 80,00.',
 'Venda de origem':'Venda na qual a peça foi comprada. Confira o código e a data, por exemplo V-1001.',
 'Peça recebida':'Variação devolvida pelo cliente. Exemplo: camisa preta M.',
 'Peça substituta':'Variação que o cliente levará no lugar da anterior. Exemplo: trocar M por G.',
 'Motivo do cancelamento':'Explique por que a reserva foi encerrada. Exemplo: cliente desistiu antes da estampa.',
 'Destino das peças':'Peça lisa volta ao saldo livre. Se já foi estampada para o cliente, escolha quarentena.',
 'De':'Primeiro dia incluído no relatório. Exemplo: 01/05 para começar em maio.',
 'Até':'Último dia incluído no relatório. Exemplo: 31/05 para incluir todo o mês de maio.',
 'Período':'Escolha o intervalo só deste gráfico. Você pode comparar as vendas de hoje com as entradas dos últimos 30 dias.',
 'Buscar':'Pesquise por código, nome ou características. Por exemplo, use “preta M”.',
 'Buscar (código, tipo, motivo)':'Filtre movimentações. Digite “reserva” para localizar encomendas ou um código para ver uma peça.',
 'Seu nome':'Como você aparecerá no painel e no histórico. Exemplo: Davi de Lima Silva.',
 'Nome da empresa':'Nome compartilhado por todos os membros. Exemplo: Identidade.',
 'E-mail do colaborador':'Endereço que a pessoa usará para entrar. O convite só serve para esse e-mail, por exemplo pessoa@exemplo.com.'
}
tips.Físicas=tips['Peças físicas']
tips.Pagamento=tips['Status do pagamento']
tips.Forma=tips['Forma de pagamento']
tips['Produto e variação']=tips['Variação']
tips['Produto para excluir']=tips['Excluir produto']
export function Hint({label,topic=label}:{label:string;topic?:string}){
 const text=tips[topic],id=useId(),ref=useRef<HTMLSpanElement>(null)
 const [pos,set]=useState<{left:number,top:number,above:boolean}|null>(null)
 function open(){
 const box=ref.current!.getBoundingClientRect(),above=box.top>175
 set({above,left:Math.max(12,Math.min(box.left,innerWidth-324)),top:above?box.top-9:box.bottom+9})
 }
 useEffect(()=>{
 if(!pos)return
 function hide(){set(null)}
 function key(e:KeyboardEvent){if(e.key==='Escape')hide()}
 function outside(e:PointerEvent){if(!ref.current?.contains(e.target as Node))hide()}
 window.addEventListener('resize',hide);window.addEventListener('scroll',hide,true);document.addEventListener('keydown',key);document.addEventListener('pointerdown',outside)
 return ()=>{window.removeEventListener('resize',hide);window.removeEventListener('scroll',hide,true);document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside)}
 },[pos])
 if(!text)return <span>{label}</span>
 return <span className="hint" ref={ref} tabIndex={0} aria-describedby={pos?id:undefined}
 onMouseEnter={open} onFocus={open} onMouseLeave={()=>set(null)} onBlur={()=>set(null)}
 onClick={e=>{e.preventDefault();open()}}>{label}<i aria-hidden="true">?</i>
 {pos&&createPortal(<span className="hint-box" id={id} role="tooltip" style={{left:pos.left,top:pos.top,transform:pos.above?'translateY(-100%)':undefined}}>{text}</span>,document.body)}</span>
}
