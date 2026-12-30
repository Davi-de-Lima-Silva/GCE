import {useId,useRef,useState} from 'react'
import {attrText} from './format'
import {dashboard,removeProduct} from './domain'
import {useStore} from './store'
import {Hint} from './Hint'
type Row=ReturnType<typeof dashboard>['rows'][number]
type Option={id:string,title:string,detail:string,keys:string}
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
export function matches(keys:string,search:string){
 const text=norm(keys),words=text.split(/[^a-z0-9]+/)
 return norm(search).split(/\s+/).every(t=>t.length===1?words.includes(t):text.includes(t))
}
export function variantOption(r:Row):Option{
 const v=r.variant,p=r.product
 return {id:v.id,title:[v.code,p?.name,attrText(v.attrs)].filter(Boolean).join(' · '),
 detail:r.balance.physical+' físicas · '+r.balance.reserved+' reservadas · '+r.free+' livres',
 keys:[v.code,p?.code,p?.name,p?.model,v.barcode,...Object.values(v.attrs)].join(' ')}
}
function SearchBox({label,options,value,onChange}:{label:string,options:Option[],value:string,onChange:(id:string)=>void}){
 const [q,query]=useState(''),[open,show]=useState(false),[index,highlight]=useState(-1)
 const id=useId(),input=useRef<HTMLInputElement>(null)
 const current=options.find(x=>x.id===value)
 const results=q?options.filter(x=>matches(x.keys,q)):options
 function expand(){show(true);highlight(-1)}
 function pick(opt:Option){onChange(opt.id);query('');show(false);highlight(-1);input.current?.blur()}
 function move(next:number){
 const i=Math.max(0,Math.min(next,results.length-1))
 highlight(i);requestAnimationFrame(()=>document.getElementById(id+'-'+i)?.scrollIntoView({block:'nearest'}))
 }
 return <div className="field relative"><Hint label={label}/>
 <div className="lookup control">
 <input aria-label={label} ref={input} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id}
 aria-activedescendant={open&&results[index]?id+'-'+index:undefined} autoComplete="off"
 placeholder={open?'Código, nome, cor ou tamanho…':'Escolha ou pesquise…'} value={open?q:current?.title??q}
 onFocus={expand} onClick={()=>{if(!open)expand()}} onBlur={()=>show(false)}
 onChange={e=>{query(e.target.value);if(value)onChange('');expand()}}
 onKeyDown={e=>{
 if(e.key==='Escape'){e.preventDefault();query('');show(false);input.current?.blur()}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();show(true);move(index+(e.key==='ArrowDown'?1:-1))}
 if(e.key==='Enter'&&open){e.preventDefault();const opt=results[index]??(results.length===1?results[0]:null);if(opt)pick(opt)}
 }}/>
 {(current||q)&&<button type="button" aria-label={'Limpar '+label} onClick={()=>{query('');onChange('');input.current?.focus();expand()}}>×</button>}
 </div>
 {open&&<div className="lookup-list" key={q}>
 <div className="lookup-count" role="status">{results.length?results.length+' de '+options.length+' opções':options.length?'Nenhum resultado. Tente outro código ou nome.':'Nenhum cadastro disponível.'}</div>
 <div role="listbox" id={id} aria-label={label}>{results.map((o,i)=>
 <div role="option" key={o.id} id={id+'-'+i} aria-selected={o.id===value} className={index===i?'marked':''}
 onMouseDown={e=>e.preventDefault()} onClick={()=>pick(o)}><b>{o.title}</b><small>{o.detail}</small></div>)}</div></div>}
 {current&&<small className="text-violet-200 break-words">{current.title} · {current.detail}</small>}
 </div>
}
export function VariantPicker({rows,value,onChange,label='Variação'}:{rows:Row[],value:string,onChange:(v:string)=>void,label?:string}){
 return <SearchBox label={label} options={rows.map(variantOption)} value={value} onChange={onChange}/>
}
export function DeleteProduct(){
 const {db,ctx,run}=useStore()
 const [id,select]=useState(''),[review,confirm]=useState(false),[busy,wait]=useState(false),[msg,say]=useState('')
 const options=db!.products.filter(p=>p.companyId===ctx!.companyId&&!p.deleted).map(p=>{
 const vs=db!.variants.filter(v=>v.productId===p.id),ids=new Set(vs.map(v=>v.id))
 const balances=db!.balances.filter(b=>ids.has(b.variantId))
 const physical=balances.reduce((n,b)=>n+b.physical,0),reserved=balances.reduce((n,b)=>n+b.reserved,0),quarantine=balances.reduce((n,b)=>n+b.quarantine,0)
 return {id:p.id,title:p.name+' · '+p.code,detail:vs.length+' variações · '+physical+' físicas · '+reserved+' reservadas · '+quarantine+' em quarentena',reserved,keys:[p.name,p.code,p.model,...vs.map(v=>v.code+' '+attrText(v.attrs))].join(' ')}
 })
 const chosen=options.find(o=>o.id===id)
 async function remove(){
 if(!chosen||busy)return
 wait(true)
 const r=await run((b,c)=>removeProduct(b,c,id))
 wait(false);confirm(false)
 if(r.ok){select('');say(chosen.title+' excluído. Histórico preservado.')}else say(r.error)
 }
 return <section className="panel grid gap-3"><h2 className="font-semibold">Excluir produto</h2>
 <SearchBox label="Produto para excluir" options={options} value={id} onChange={v=>{select(v);confirm(false);say('')}}/>
 {msg&&<p role="status">{msg}</p>}
 {chosen?.reserved?<p className="alert">Resolva as reservas desse produto em Pedidos antes de excluir.</p>:review&&chosen?
 <div className="alert grid gap-3"><b>Excluir {chosen.title} e todas as variações?</b>
 <p>As unidades sairão das contagens de estoque. Vendas e histórico serão mantidos.</p>
 <div className="flex flex-wrap gap-2"><button className="btn-ghost" disabled={busy} onClick={()=>confirm(false)}>Cancelar</button>
 <button className="btn !bg-rose-800" disabled={busy} onClick={remove}>Confirmar exclusão</button></div></div>:
 <button className="btn-ghost !text-rose-200" disabled={!chosen||busy} onClick={()=>confirm(true)}>Excluir produto selecionado</button>}
 </section>
}
