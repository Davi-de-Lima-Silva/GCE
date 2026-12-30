import {Hint} from './Hint'
import {useState} from 'react'
import {useStore} from './store'
import * as d from './domain'
import {money,when,parseMoney,parseIntField,attrText} from './format'
import type {PieceCondition,SaleLine} from './types'

const conditions={apta:'Apta para revenda',defeito:'Com defeito',personalizada:'Personalizada'}
export function Returns(){
 const {db:source,ctx:context,run}=useStore()
 const db=source!,ctx=context!
 const [swap,mode]=useState(false),[selected,select]=useState(''),[item,choose]=useState('')
 const [condition,change]=useState<PieceCondition>('apta'),[qty,Q]=useState('1'),[target,T]=useState(''),[price,P]=useState('')
 const [notice,notify]=useState(''),[busy,wait]=useState(false)
 const sales=db.sales.filter(s=>s.companyId===ctx.companyId&&s.status==='valida').reverse()
 const eligible=sales.filter(s=>s.lines.some(l=>l.qty>0))
 const sale=eligible.find(s=>s.id===selected)
 const lines=sale?.lines.filter(l=>l.qty>0)??[]
 const line=lines.find(l=>l.id===item)??lines[0]
 const stock=d.dashboard(db,ctx.companyId,d.recifeDay(ctx.now))
 const label=(id:string)=>{
 const v=db.variants.find(v=>v.id===id)
 return v?[v.code,db.products.find(p=>p.id===v.productId)?.name,attrText(v.attrs)].join(' · '):'Variação indisponível'
 }
 const count=parseIntField(qty)??0
 const valid=!!line&&count>0&&count<=line.qty
 const value=valid?Math.round(line.totalCents/line.qty*count):0
 const amount=parseMoney(price)
 const next=stock.rows.find(r=>r.variant.id===target&&r.variant.id!==line?.variantId&&r.free>=count)
 const delta=swap?(amount??value)-value:-value
 const can=valid&&(!swap||(!!next&&amount!==null&&Number.isSafeInteger(amount)))
 const pending=sales.flatMap(s=>s.lines.filter(l=>l.refundDueCents>l.refundPaidCents).map(l=>({s,l,due:l.refundDueCents-l.refundPaidCents})))
 const reset=()=>{Q('1');T('');P('');change('apta');notify('')}
 const summary=swap?(delta===0?'Sem diferença':delta>0?'A cobrar: '+money(delta):(sale?.payment==='recebido'?'A reembolsar: ':'Redução do saldo: ')+money(-delta)):(sale?.payment==='recebido'?'A reembolsar: ':'Redução do saldo: ')+money(value)
 async function submit(){
 if(!sale||!line||!can||busy)return
 const detail=swap?'Trocar por '+label(target)+' (peça recebida apta para revenda)':conditions[condition]
 if(!confirm(sale.number+' • '+count+' × '+label(line.variantId)+'\n'+detail+'\n'+summary+(swap&&delta>0&&sale.payment==='recebido'?'\nConfirme somente se já recebeu a diferença.':'')+'\nConfirmar operação?'))return
 const input={saleId:sale.id,lineId:line.id,qty:count}
 wait(true)
 const result=swap?await run((b,c)=>d.exchangeItem(b,c,{...input,toVariantId:target,substituteTotalCents:amount!})):await run((b,c)=>d.returnItem(b,c,{...input,condition}))
 wait(false)
 if(!result.ok)return notify(result.error)
 select('');choose('');reset();notify((swap?'Troca':'Devolução')+' registrada • '+sale.number+' • '+summary)
 }
 async function refund(saleId:string,l:SaleLine,due:number){
 const amountCents=parseMoney(prompt('Quanto já foi devolvido ao cliente nesta operação? (R$)',(due/100).toFixed(2).replace('.',','))??'')
 if(!amountCents||!confirm('Registrar '+money(amountCents)+' já pagos ao cliente? O GCE não transfere dinheiro.'))return
 wait(true)
 const result=await run((b,c)=>d.registerRefund(b,c,{saleId,lineId:l.id,amountCents}))
 wait(false);notify(result.ok?'Reembolso registrado.':result.error)
 }
 const recent=[
 ...db.returns.map(r=>({...r,desc:'Devolução · '+conditions[r.condition],text:r.qty+' × '+label(r.variantId)+' · '+money(r.valueCents)})),
 ...db.exchanges.map(r=>({...r,desc:'Troca',text:r.qty+' × '+label(r.fromVariantId)+' → '+label(r.toVariantId)+' · Diferença '+money(r.chargeCents)})),
 ...db.refunds.map(r=>({...r,desc:'Reembolso registrado',text:money(r.amountCents)}))
 ].filter(r=>r.companyId===ctx.companyId).sort((a,b)=>b.at.localeCompare(a.at))
 return <>
 <section className="grid gap-3 sm:grid-cols-3">{[['Devoluções',db.returns.filter(r=>r.companyId===ctx.companyId).length],['Trocas',db.exchanges.filter(r=>r.companyId===ctx.companyId).length],['A reembolsar',money(pending.reduce((n,p)=>n+p.due,0))]].map(([k,v])=><div className="card" key={k}><p className="text-sm"><Hint label={String(k)}/></p><strong className="text-2xl">{v}</strong></div>)}</section>
 <section className="panel grid min-w-0 gap-4">
 <div className="flex gap-2">{['Devolução','Troca'].map((s,i)=><button key={s} aria-pressed={swap===!!i} className={swap===!!i?'btn':'btn-ghost'} onClick={()=>{mode(!!i);reset()}}>{s}</button>)}</div>
 {notice&&<p role="status" className="card">{notice}</p>}
 {eligible.length===0?<p>Nenhuma venda com peças disponíveis para troca ou devolução.</p>:<>
 <label className="field"><Hint label="Venda de origem"/><select className="control" value={selected} onChange={e=>{select(e.target.value);choose('');reset()}}><option value="">Escolha uma venda</option>{eligible.map(s=><option key={s.id} value={s.id}>{s.number} · {when(s.at)} · {money(s.totalCents)} · {s.reference||label(s.lines.find(l=>l.qty>0)!.variantId)}</option>)}</select></label>
 {line&&sale&&<>
 <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
 <label className="field"><Hint label="Peça recebida"/><select className="control" value={line.id} onChange={e=>{choose(e.target.value);reset()}}>{lines.map(l=><option key={l.id} value={l.id}>{label(l.variantId)} · {l.qty} un.</option>)}</select></label>
 <label className="field"><Hint label="Quantidade"/><input className="control" inputMode="numeric" value={qty} onChange={e=>Q(e.target.value)}/></label></div>
 {!valid&&<p className="alert">Escolha de 1 a {line.qty} peça(s).</p>}
 {swap?<><p className="text-sm">Use a troca para peças aptas à revenda. Para separar uma peça com defeito ou personalizada, use Devolução.</p>
 <label className="field"><Hint label="Peça substituta"/><select className="control" value={target} onChange={e=>T(e.target.value)}><option value="">Escolha outra variação</option>{stock.rows.filter(r=>r.variant.id!==line.variantId).map(r=><option key={r.variant.id} value={r.variant.id} disabled={r.free<count}>{label(r.variant.id)} · {r.free} livres</option>)}</select></label>
 <label className="field"><Hint label="Valor total das substitutas (R$)"/><input className="control" placeholder="0,00" inputMode="decimal" value={price} onChange={e=>P(e.target.value)}/></label></>:<label className="field"><Hint label="Condição"/><select className="control" value={condition} onChange={e=>change(e.target.value as PieceCondition)}>{Object.entries(conditions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
 {valid&&<div className="card"><p>{count} peça(s) {swap||condition==='apta'?'voltam ao estoque disponível':'vão para quarentena'} · {money(value)}</p>{can&&<strong>{summary} · Novo total da venda: {money(sale.totalCents+delta)}</strong>}</div>}
 <button className="btn" disabled={!can||busy} onClick={submit}>{swap?'Registrar troca':'Registrar devolução'}</button>
 </>}</>}
 </section>
 {pending.length>0&&<section className="panel grid gap-3"><h2 className="font-bold">Reembolsos pendentes</h2><p className="text-sm">Registre apenas pagamentos já realizados ao cliente.</p>{pending.map(({s,l,due})=><div className="flex flex-wrap justify-between gap-3 items-center" key={l.id}><p>{s.number} · {label(l.variantId)} · {money(due)}</p><button disabled={busy} className="btn-ghost" onClick={()=>refund(s.id,l,due)}>Registrar reembolso</button></div>)}</section>}
 <section className="panel grid gap-3"><h2 className="font-bold">Peças em quarentena · {stock.quarantine}</h2>{stock.rows.filter(r=>r.balance.quarantine>0).map(r=><p key={r.variant.id}>{label(r.variant.id)} · {r.balance.quarantine} un.</p>)}</section>
 <section className="panel grid gap-3"><h2 className="font-bold">Últimas operações</h2>{!recent.length&&<p>Nenhuma operação registrada.</p>}{recent.slice(0,30).map(r=><div key={r.id} className="border-t border-white/10 pt-3"><b>{r.desc} · {sales.find(s=>s.id===r.saleId)?.number}</b><p>{r.text}</p><small>{when(r.at)} · {d.authorName(db,r.authorId)}</small></div>)}</section>
 </>
}
