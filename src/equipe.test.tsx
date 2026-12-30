import {it,expect,vi} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {demoDb} from './seed'
import {App} from './App'
import {Team,Signup,Consultation} from './Team'
import {Reports} from './Reports'
import {useStore} from './store'
vi.mock('./store',()=>({useStore:vi.fn()}))
vi.mock('./supabase',()=>({callback:new URLSearchParams(),supabase:{}}))
vi.hoisted(()=>{vi.stubGlobal('location',{hash:''});vi.stubGlobal('sessionStorage',{getItem:()=>null})})
const now=new Date().toISOString()
const db=demoDb(now)
const state={db,ready:true,ctx:{companyId:'emp_oficina',userId:'usr_ana',now},me:{nome:'Ana',empresa:'emp_oficina',titulo:'Empresa teste',equipe:[],convites:[],admin:true}}
vi.mocked(useStore).mockImplementation(()=>state as unknown as ReturnType<typeof useStore>)
it('inclui a navegação da equipe',()=>{const html=renderToStaticMarkup(<App/>);expect(html).toContain('Relatórios');expect(html).toContain('Empresa')})
it('mostra filtros e vendas',()=>{const html=renderToStaticMarkup(<Reports/>);expect(html).toContain('Exportar vendas CSV');expect(html).toContain('Ticket médio');expect(html).toContain('<tbody>')})
it('permite cadastro e convite',()=>{expect(renderToStaticMarkup(<Signup back={()=>{}}/>)).toContain('Nome da empresa');expect(renderToStaticMarkup(<Team/>)).toContain('Gerar link')})
it('limita a consulta de colaboradores',()=>{state.me.admin=false;const html=renderToStaticMarkup(<Consultation/>);expect(html).not.toContain('Gerar link');expect(html).not.toContain('Vendas');state.me.admin=true})
import {Returns} from './Returns'
import {Sidebar,pages} from './Sidebar'
import {returnItem,exchangeItem,registerRefund,dashboard,recifeDay} from './domain'
it('usa ícones nas páginas existentes e oferece recolher o menu',()=>{
 const html=renderToStaticMarkup(<Sidebar page={pages[pages.indexOf("Trocas e devoluções")]} go={()=>{}} password={()=>{}} exit={()=>{}}/>)
 expect(html).toContain('trocas-e-devolucoes-cor.svg')
 expect(html).toContain('Minimizar menu')
 expect(html).not.toContain('plataforma')
 expect(renderToStaticMarkup(<Returns/>)).toContain('Venda de origem')
})
it('devolve uma unidade sem descontar em dobro e permite reembolso parcial',()=>{
 const sale=db.sales[0],line=sale.lines[0],ctx=state.ctx
 const input={saleId:sale.id,lineId:line.id,qty:1}
 const out=returnItem(db,ctx,{...input,condition:'apta'})
 if(!out.ok)throw Error(out.error)
 expect(out.data.free).toBe(4)
 expect(out.db.sales[0].totalCents).toBe(4500)
 const r=registerRefund(out.db,ctx,{...input,amountCents:1500})
 if(!r.ok)throw Error(r.error)
 expect(r.data.due-r.data.paid).toBe(3000)
 expect(registerRefund(r.db,ctx,{...input,amountCents:3001}).ok).toBe(false)
 expect(returnItem(r.db,ctx,{...input,qty:2,condition:'apta'}).ok).toBe(false)
 const original=state.db
 try{state.db=r.db;expect(renderToStaticMarkup(<Returns/>)).toContain('Reembolsos pendentes')
 expect(renderToStaticMarkup(<Reports/>)).toMatch(/Peças vendidas.*?<\/p><strong[^>]*>1<\/strong>/)}finally{state.db=original}
})
it('separa peças personalizadas e impede troca sem saldo',()=>{
 const s=db.sales[0],ctx=state.ctx,input={saleId:s.id,lineId:s.lines[0].id,qty:1}
 const ret=returnItem(db,ctx,{...input,condition:'personalizada'})
 if(!ret.ok)throw Error(ret.error)
 expect(ret.data.quarantine).toBe(1)
 expect(ret.data.free).toBe(3)
 const copy=structuredClone(db)
 const v=copy.variants.find(x=>x.code==='CAM-PT-G')!
 copy.balances.find(x=>x.variantId===v.id)!.physical=0
 const result=exchangeItem(copy,ctx,{...input,toVariantId:v.id,substituteTotalCents:3000})
 expect(result.ok).toBe(false)
 expect(dashboard(copy,ctx.companyId,recifeDay(now)).free).toBe(3)
})
import {Orders} from './Orders'
import {createOrder,cancelOrder,createSale,deliverOrder,advanceOrder} from './domain'
it('mostra Pedidos entre Estoque e Vendas com o ícone fornecido',()=>{
 expect(renderToStaticMarkup(<Sidebar page="Pedidos" go={()=>{}} password={()=>{}} exit={()=>{}}/>)).toContain('pedidos-cor.svg')
 expect(renderToStaticMarkup(<Orders/>)).toContain('Reservar pedido')
})
it('duas M, uma encomenda: uma livre, protegida contra venda excessiva e entrega duplicada',()=>{
 const b=structuredClone(db),c=state.ctx
 const variantId=b.variants.find(v=>v.code==='CAM-PT-M')!.id
 const bal=(base:typeof db)=>base.balances.find(x=>x.variantId===variantId)!
 bal(b).physical=2
 const input={reference:'Camisa M',variantId,qty:1,valueCents:4500}
 const r=createOrder(b,c,input)
 if(!r.ok)throw Error(r.error)
 expect([r.data.physical,bal(r.db).reserved,r.data.free]).toEqual([2,1,1])
 expect(createOrder(r.db,c,{...input,qty:2}).ok).toBe(false)
 const sell={lines:[{variantId,qty:2,totalCents:9000}],payment:'recebido' as const,reference:'Direta',idempotencyKey:'venda-test'}
 expect(createSale(r.db,c,sell).ok).toBe(false)
 const sold=createSale(r.db,c,{...sell,lines:[{variantId,qty:1,totalCents:4500}]})
 if(!sold.ok)throw Error(sold.error)
 const orderId=r.data.id
 const ready=advanceOrder(sold.db,c,{orderId,stage:'pronto'})
 if(!ready.ok)throw Error(ready.error)
 const args={orderId,idempotencyKey:'entrega-'+orderId,payment:'em_aberto' as const}
 const done=deliverOrder(ready.db,c,args)
 if(!done.ok)throw Error(done.error)
 expect([bal(done.db).physical,bal(done.db).reserved]).toEqual([0,0])
 const again=deliverOrder(done.db,c,args)
 if(!again.ok)throw Error(again.error)
 expect(again.db.sales.length).toBe(done.db.sales.length)
 for(const piece of ['lisa','personalizada'] as const){
 const cancel=cancelOrder(r.db,c,{orderId,piece,reason:'Desistência'})
 if(!cancel.ok)throw Error(cancel.error)
 expect(cancel.data.free).toBe(piece==='lisa'?2:1)
 expect(bal(cancel.db).quarantine).toBe(piece==='lisa'?0:1)
 }
})
import {matches,variantOption,DeleteProduct} from './Picker'
import {totals} from './charts'
import {removeProduct} from './domain'
it('filtra por código, nome, cor e tamanho sem confundir M com o M de camisa',()=>{
 const rows=dashboard(db,state.ctx.companyId,recifeDay(now)).rows.map(variantOption)
 expect(rows.filter(r=>matches(r.keys,''))).toHaveLength(rows.length)
 expect(rows.filter(r=>matches(r.keys,'cam-pt-m'))).toHaveLength(1)
 expect(matches('CAM-PT-M Camisa Básica preta M','basica preta m')).toBe(true)
 expect(matches('CAM-PT-G Camisa preta G','camisa m')).toBe(false)
 expect(matches('Branca G','preta')).toBe(false)
})
it('separa períodos e respeita o fuso de Recife',()=>{
 const b=structuredClone(db),id=state.ctx.companyId
 b.sales[0].at='2026-01-02T02:00:00Z'
 const day=totals(b,id,'2026-01-02','1'),month=totals(b,id,'2026-01-02','30')
 expect(day.revenue.reduce((s,n)=>s+n,0)).toBe(0)
 expect(month.revenue.at(-1)).toBe(9000)
 const html=renderToStaticMarkup(<App/>)
 expect(html).toContain('Período de Vendas')
 expect(html).toContain('Período de Entradas')
 expect(renderToStaticMarkup(<Orders/>)).toContain('combobox')
})
it('exige seleção, protege reservas e mantém o histórico de exclusão',()=>{
 expect(renderToStaticMarkup(<DeleteProduct/>)).toContain('disabled')
 const v=db.variants.find(x=>x.code==='CAM-PT-M')!
 const order=createOrder(db,state.ctx,{reference:'Teste',variantId:v.id,qty:1,valueCents:5000})
 if(!order.ok)throw Error(order.error)
 expect(removeProduct(order.db,state.ctx,v.productId).ok).toBe(false)
 const out=removeProduct(db,state.ctx,v.productId)
 if(!out.ok)throw Error(out.error)
 expect(out.db.sales).toEqual(db.sales)
 expect(out.db.products.find(p=>p.id===v.productId)?.deleted).toBe(true)
 expect(out.db.products.find(p=>p.companyId!==state.ctx.companyId)?.deleted).toBeFalsy()
})
import {Catalog} from './Simple'
import {Clients} from './Clients'

it('abre a Central antes de carregar operações e separa áreas administrativas',()=>{
 vi.mocked(useStore).mockReturnValueOnce({...state,central:true,db:null} as unknown as ReturnType<typeof useStore>)
 const central=renderToStaticMarkup(<App/>)
 expect(central).toContain('Central de Empresas')
 expect(central).not.toContain('Relatórios')
 const parts=[central,renderToStaticMarkup(<Catalog rows={dashboard(db,state.ctx.companyId,recifeDay(now)).rows} search=""/>),renderToStaticMarkup(<Clients/>)]
 expect(parts.every(p=>p.length>100)).toBe(true)
})
import {addCategory} from './domain'
import {Category,Theme} from './Simple'
it('reutiliza categorias e preserva a divisão por empresa',()=>{
 const result=addCategory(db,state.ctx,'  Roupas  de teste ')
 if(!result.ok)throw Error(result.error)
 const again=addCategory(result.db,state.ctx,'roupas de TESTE')
 if(!again.ok)throw Error(again.error)
 expect(again.db.categories.length).toBe(db.categories.length+1)
 expect(again.data).toBe('Roupas de teste')
 expect(renderToStaticMarkup(<Category value="" choose={()=>{}}/>)).toContain('Adicionar categoria')
})
it('agrupa por produto e tamanho, com alerta mesmo fechado',()=>{
 const rows=dashboard(db,state.ctx.companyId,recifeDay(now)).rows
 const html=renderToStaticMarkup(<Catalog rows={rows.map(r=>({...r,situation:'Esgotado'}))} search=""/>)
 expect(html).toContain('Tamanho M')
 expect(html).toContain('estoque baixo ou zerado')
 expect(html).toContain('CAM-PT-M')
 expect(html.match(/class="panel folder"/g)?.length).toBe(new Set(rows.map(r=>r.variant.productId)).size)
})
it('mantém clientes em pedidos, sem campos fiscais ou etapa recebido',()=>{
 const html=renderToStaticMarkup(<Orders/>)
 expect(html).toContain('Clientes')
 expect(html).not.toMatch(/CPF|CNPJ|Inscrição estadual|>Recebido<|⌄/)
 expect(pages).not.toContain('Fiscal')
 expect(pages).not.toContain('Clientes')
 expect(renderToStaticMarkup(<Theme/>)).toContain('Tema claro')
})
