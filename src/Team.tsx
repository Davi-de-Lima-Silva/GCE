import {Hint} from './Hint'
import {useState} from 'react'
import {supabase as api} from './supabase'
import {useStore} from './store'
import {attrText} from './format'

type Person={id:string,nome:string|null,email:string,admin:boolean}
export type Account=Person & {titulo:string,empresa:string,equipe:Person[],convites:{id:string,email:string,validade:string}[],sugestao?:string,proposta?:string,estoque:any,codigo?:string}
const key='gce.convite'
const code=new URLSearchParams(location.hash.slice(1)).get('convite')
if(code&&/^[0-9a-f-]{36}$/i.test(code)){
 sessionStorage.setItem(key,code)
 history.replaceState(null,'',location.pathname)
}
export let invite=sessionStorage.getItem(key)||''
export function restoreInvite(value:unknown){
 if(!invite&&typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value)&&!localStorage.getItem('ignored-'+value))invite=value
}
function clear(){if(invite)localStorage.setItem('ignored-'+invite,'1');sessionStorage.removeItem(key);location.reload()}
export let currentCompany:string|null=null
export function setCompany(id:string|null){currentCompany=id}
export async function account(acao='ler',valor='',alvo:string|null=null):Promise<Account>{
 const {data,error}=await api.rpc('gce_contexto',{contexto:currentCompany,acao,valor,alvo})
 if(error)throw Error(error.message)
 return data
}
export function Signup({back}:{back:()=>void}){
 const [msg,tell]=useState(''),[busy,set]=useState(false)
 return <main className="mx-auto max-w-md p-4 pt-12"><form className="panel grid gap-4" onSubmit={async e=>{
 e.preventDefault()
 const f=new FormData(e.currentTarget),field=(s:string)=>String(f.get(s)).trim()
 set(true)
 try{
 const {data,error}=await api.auth.signUp({email:field('email'),password:String(f.get('senha')),options:{emailRedirectTo:location.origin+'/',data:{nome:field('nome'),empresa:invite?'':field('empresa'),convite:invite}}})
 if(error)tell(error.status===429?'Limite de envios atingido. Tente mais tarde.':error.message)
 else if(!data.session)tell('Confira seu e-mail para confirmar o cadastro. Se já tiver conta, entre com sua senha.')
 }catch{tell('Falha na conexão.')}finally{set(false)}
 }}>
 <img className="w-40" src="/logo-prata-magenta.png" alt="GCE"/>
 <h1 className="text-xl font-bold">{invite?'Entrar na equipe':'Criar empresa'}</h1>
 {invite&&<p>Use o mesmo e-mail que recebeu o convite.</p>}
 {!invite&&<label className="field"><Hint label="Nome da empresa"/><input required minLength={2} maxLength={90} className="control" name="empresa"/></label>}
 <label className="field"><Hint label="Seu nome"/><input required minLength={2} maxLength={90} className="control" name="nome"/></label>
 <label className="field"><Hint label="E-mail"/><input required type="email" className="control" name="email"/></label>
 <label className="field"><Hint label="Senha (mínimo de 8 caracteres)"/><input required minLength={8} type="password" autoComplete="new-password" className="control" name="senha"/></label>
 {msg&&<p role="status">{msg}</p>}
 <button disabled={busy} className="btn">Cadastrar</button>
 <button type="button" className="btn-ghost" onClick={back}>Já tenho conta • Entrar</button>
 </form></main>
}

export function Team({initial=false}:{initial?:boolean}){
 const {me,signOut}=useStore()
 const a=me!
 const [nome,N]=useState(a.nome||a.sugestao||''),[titulo,T]=useState(a.titulo||a.proposta||''),[email,E]=useState('')
 const [link,L]=useState(''),[message,M]=useState(''),[busy,B]=useState(false)
 async function change(action:string,value='',target:string|null=null){
 B(true);M('')
 try{
 if(action==='inicio'){
 await account('nome',nome)
 if(!a.empresa)await account(invite?'entrar':'criar',titulo,invite||null)
 clear();return
 }
 const r=await account(action,value,target)
 if(r.codigo){L(location.origin+'/#convite='+r.codigo);M('Link gerado. Compartilhe apenas com '+email+'.');E('')}
 else {M('Alteração salva.');window.dispatchEvent(new Event('focus'))}
 }catch(e){M((e as Error).message)}finally{B(false)}
 }
 return <section className={initial?'mx-auto max-w-lg p-4 pt-12 grid gap-4':'grid gap-4'}>
 <div className="panel grid gap-4">
 <h2 className="text-xl font-bold">{initial?(a.empresa?'Complete seu perfil':invite?'Aceitar convite':'Criar sua empresa'):'Meu perfil'}</h2>
 <label className="field"><Hint label="Seu nome"/><input maxLength={90} className="control" value={nome} onChange={e=>N(e.target.value)}/></label>
 {initial&&!a.empresa&&!invite&&<label className="field"><Hint label="Nome da empresa"/><input className="control" value={titulo} maxLength={90} onChange={e=>T(e.target.value)}/></label>}
 {initial&&a.empresa&&<p>{a.titulo}</p>}
 <button disabled={busy} className="btn" onClick={()=>change(initial?'inicio':'nome',nome)}>{initial?'Salvar e entrar':'Salvar meu nome'}</button>
 {initial&&<button className="btn-ghost" onClick={signOut}>Sair</button>}
 {invite&&<button className="btn-ghost" onClick={clear}>Descartar convite deste navegador</button>}
 </div>
 {message&&<p role="status" className="alert">{message}</p>}
 {!initial&&a.admin&&<>
 <div className="panel grid gap-3">
 <label className="field"><Hint label="Nome da empresa"/><input maxLength={90} className="control" value={titulo} onChange={e=>T(e.target.value)}/></label>
 <button className="btn-ghost" disabled={busy} onClick={()=>change('empresa',titulo)}>Salvar nome da empresa</button></div>
 <form className="panel grid gap-3" onSubmit={e=>{e.preventDefault();L('');void change('convidar',email)}}>
 <h2 className="font-bold text-lg">Convidar colaborador</h2>
 <p className="text-sm">O convite dá acesso à consulta de estoque. Vale por 48 horas e só pode ser usado uma vez pelo e-mail informado. Gerar outro para o mesmo endereço cancela o anterior.</p>
 <label className="field"><Hint label="E-mail do colaborador"/><input required type="email" className="control" value={email} onChange={e=>E(e.target.value)}/></label>
 <button disabled={busy} className="btn">Gerar link de convite</button>
 {link&&<><input aria-label="Link de convite" className="control w-full" readOnly value={link} onFocus={e=>e.target.select()}/><button type="button" className="btn-ghost" onClick={async()=>{try{await navigator.clipboard.writeText(link);M('Link copiado.')}catch{M('Selecione o link e copie manualmente.')}}}>Copiar link</button></>}
 {a.convites.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-2"><span className="break-all">{c.email} · vence em {new Date(c.validade).toLocaleString('pt-BR')}</span><button type="button" disabled={busy} className="btn-ghost" onClick={()=>change('cancelar','',c.id)}>Cancelar convite</button></div>)}
 </form>
 <div className="panel grid gap-4"><h2 className="font-bold text-lg">Equipe · {a.equipe.length}</h2>
 {a.equipe.map(p=><div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3" key={p.id}><div className="break-all"><b>{p.nome||'Perfil pendente'}</b><p>{p.email}</p><p className="text-sm text-fuchsia-300">{p.admin?'Superadministrador':'Colaborador • consulta de estoque'}</p></div>
 {p.id!==a.id&&<button disabled={busy} className="btn-ghost" onClick={()=>{if(confirm((p.admin?'Limitar ao estoque':'Dar acesso total a dados, vendas e permissões')+' para '+p.email+'?'))void change('papel',p.admin?'funcionario':'administrador',p.id)}}>{p.admin?'Limitar ao estoque':'Tornar superadministrador'}</button>}</div>)}</div>
 </>}
 </section>
}
export function Consultation(){
 const {me,signOut}=useStore(),s=me!.estoque||{}
 const rows=(s.variants||[]).filter((v:any)=>v.active&&s.products?.some((p:any)=>p.id===v.productId&&p.active&&!p.deleted))
 return <main className="mx-auto max-w-3xl grid gap-4 p-4"><h1 className="text-xl font-bold">{me!.titulo} · Estoque</h1><p>{me!.nome} · Colaborador</p>
 {!rows.length&&<p>Nenhum produto cadastrado.</p>}
 {rows.map((v:any)=><div key={v.id} className="panel">{v.code} · {s.products.find((p:any)=>p.id===v.productId)?.name} · {attrText(v.attrs)}<p>{(s.balances||[]).filter((b:any)=>b.variantId===v.id).reduce((n:number,b:any)=>n+b.physical-b.reserved,0)} disponíveis</p></div>)}
 <Team/><button className="btn-ghost" onClick={signOut}>Sair</button></main>
}
