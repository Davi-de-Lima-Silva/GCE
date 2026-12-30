import {useState} from 'react'
export const pages=['Painel','Produtos','Estoque','Pedidos','Vendas','Trocas e devoluções','Histórico','Relatórios','Empresa']
const icons=['painel','produtos','estoque','pedidos','vendas','trocas-e-devolucoes','historico','relatorios','empresa','restaurar-demonstracao','sair']
function Icon({name,active=false}:{name:string;active?:boolean}){
 return <img width="24" height="24" alt="" src={'/icons/'+name+'-'+(active?'cor':'prata')+'.svg'}/>
}
export function Sidebar({page,go,password,exit}:{page:string;go:(p:string)=>void;password:()=>void;exit:()=>void}){
 const [small,toggle]=useState(()=>{try{return localStorage.getItem('gce.menu')==='compact'}catch{return false}})
 const title=small?'Expandir menu':'Minimizar menu'
 return <nav aria-label="Menu principal" className={'rail no-print'+(small?' compact':'')}>
 <div className="rail-top">
 <img className="rail-logo" src="/logo-prata-magenta.png" alt="GCE"/>
 <button type="button" className="fold" title={title} aria-label={title} aria-expanded={!small} aria-controls="gce-menu" onClick={()=>{
 toggle(!small);try{localStorage.setItem('gce.menu',small?'full':'compact')}catch{/* preferência apenas nesta sessão */}
 }}><Icon name="menu-minimizar"/></button>
 </div>
 <div id="gce-menu" className="rail-links">
 {[...pages,'Definir senha','Sair'].map((p,i)=>
 <button type="button" key={p} aria-label={p} title={p} aria-current={page===p?'page':undefined}
 className={'rail-link'+(p==='Definir senha'?' rail-security':'')}
 onClick={()=>p==='Sair'?exit():p==='Definir senha'?password():p!==page&&go(p)}>
 <span className="glyph"><Icon name={icons[i]} active={page===p}/></span><span className="rail-label">{p}</span>
 </button>)}
 </div></nav>
}
