import {Hint} from './Hint'
import {useState} from 'react'
import {useStore} from './store'
import {money,downloadCsv,when} from './format'
import {recifeDay,addDays,authorName,dashboard} from './domain'
export function Reports(){
 const {db:base,ctx}=useStore(),db=base!,id=ctx!.companyId
 const today=recifeDay(new Date().toISOString())
 const [start,A]=useState(addDays(today,-29)),[end,B]=useState(today)
 const inside=(x:{companyId:string,at:string})=>x.companyId===id&&recifeDay(x.at)>=start&&recifeDay(x.at)<=end
 const sales=db.sales.filter(inside),valid=sales.filter(s=>s.status==='valida')
 const total=valid.reduce((n,s)=>n+s.totalCents,0)
 const received=valid.reduce((n,s)=>n+(s.payment==='recebido'?s.totalCents:0),0)
 const entries=db.movements.filter(m=>inside(m)&&m.type==='entrada').reduce((n,m)=>n+m.physicalDelta,0)
 const units=valid.reduce((n,s)=>n+s.lines.reduce((v,l)=>v+l.qty,0),0)
 const stock=dashboard(db,id,today)
 const rows=sales.slice().sort((a,b)=>b.at.localeCompare(a.at)).map(s=>[when(s.at),s.number,authorName(db,s.authorId),s.status==='cancelada'?'Cancelada':s.lines.every(l=>!l.qty)?'Devolvida':s.payment==='recebido'?'Recebido':'Em aberto',money(s.totalCents)])
 const head=['Data','Venda','Responsável','Situação','Valor']
 return <>
 <section className="panel flex flex-wrap items-end gap-3">
 <label className="field"><Hint label="De"/><input type="date" className="control" value={start} onChange={e=>A(e.target.value)}/></label>
 <label className="field"><Hint label="Até"/><input type="date" className="control" value={end} onChange={e=>B(e.target.value)}/></label>
 {[7,30,90].map(n=><button key={n} className="btn-ghost no-print" onClick={()=>{A(addDays(today,1-n));B(today)}}>{n} dias</button>)}
 </section>
 {!start||!end||start>end?<p className="alert">Confira as datas do período.</p>:<>
 <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">{[['Vendido',money(total)],['Recebido',money(received)],['Em aberto',money(total-received)],['Ticket médio',money(valid.length?Math.round(total/valid.length):0)],['Vendas válidas',valid.length],['Cancelamentos',sales.length-valid.length],['Peças vendidas',units],['Peças recebidas',entries]].map(([title,n])=><article className="card" key={title}><p className="text-sm"><Hint label={String(title)}/></p><strong className="text-xl">{n}</strong></article>)}</div>
 <section className="panel grid gap-3 min-w-0"><h2 className="font-bold">Vendas do período</h2>
 <p className="text-sm">Por data de venda, com o pagamento atual. Os valores e quantidades já descontam devoluções e excluem cancelamentos. As entradas não incluem contagens iniciais.</p>
 <div className="flex flex-wrap gap-2 no-print">
 <button className="btn" onClick={()=>downloadCsv('vendas-'+start+'-'+end+'.csv',[head,...rows])}>Exportar vendas CSV</button>
 <button className="btn-ghost" onClick={()=>window.print()}>Imprimir ou salvar PDF</button></div>
 {rows.length?<div className="overflow-auto"><table className="w-full text-left whitespace-nowrap"><thead><tr>{head.map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr className="border-t border-white/10" key={i}>{r.map((v,j)=><td className="p-2" key={j}>{v}</td>)}</tr>)}</tbody></table></div>:<p>Nenhuma venda neste período.</p>}</section>
 <section className="panel grid gap-3"><h2 className="font-bold">Estoque atual · {stock.free} peças disponíveis</h2>
 <p>{stock.physical} físicas · {stock.alerts.length} alertas de estoque</p>
 <button className="btn-ghost no-print" onClick={()=>downloadCsv('estoque-'+today+'.csv',[['Código','Produto','Físico','Reservado','Disponível','Quarentena'],...stock.rows.map(r=>[r.variant.code,r.product?.name||'',String(r.balance.physical),String(r.balance.reserved),String(r.free),String(r.balance.quarantine)])])}>Exportar estoque atual CSV</button></section>
 </>}
 </>
}
