import {account,currentCompany,setCompany,restoreInvite,type Account} from './Team'
import { createContext,useContext,useEffect,useRef,useState,type ReactNode } from 'react'
import {supabase as api} from './supabase'
import type {User} from '@supabase/supabase-js'
import type {Db,Ctx,Out} from './types'

type Snapshot={me:Account,db:Db,ctx:Ctx,rev:number}
type Store={central?:boolean;switchTo?:(id:string|null)=>void;me:Account|null,
 db:Db|null,ctx:Ctx|null,ready:boolean,loadError:string|null,
 signOut:()=>void,
 run:<T>(fn:(db:Db,c:Ctx)=>Out<T>)=>Promise<Out<T>>
}
const Context=createContext<Store|null>(null)
export function useStore(){return useContext(Context)!}

export function business(db:Db){
 const {users,companies,memberships,recoveries,attempts,support,grants,...data}=db
 return data
}
async function load(user:User):Promise<Snapshot>{
 const me=await account()
 if(me.id!==user.id)throw Error('Sessão alterada. Entre novamente.')
 const meta=user.user_metadata
 if(!me.empresa)restoreInvite(meta.convite)
 me.sugestao=typeof meta.nome==='string'?meta.nome:''
 me.proposta=typeof meta.empresa==='string'?meta.empresa:''
 const id=me.empresa||''
 const {data:row}=me.admin&&currentCompany?await api.from('gce_estado').select('dados,revisao').eq('empresa_id',id).single():{data:{dados:{},revisao:-1}}
 if(!row) throw Error('Não foi possível carregar os dados da empresa.')
 const db:Db={
 version:1,seq:100,categories:[],products:[],variants:[],codes:[],balances:[],movements:[],purchases:[],sales:[],corrections:[],orders:[],returns:[],exchanges:[],counts:[],batches:[],audits:[],idempotency:[],refunds:[],
 locations:[{id:'principal',companyId:id,name:'Depósito'}],
 ...row.dados,
 users:me.equipe.map(p=>({id:p.id,name:p.nome||'Perfil pendente',email:p.email,password:'',active:true,globalRole:null})),
 companies:[{id,name:me.titulo,timezone:'America/Recife',fictional:false,suspended:false,accent1:'#5B0A9E',accent2:'#FF14D8'}],
 memberships:[{id:user.id,userId:user.id,companyId:id,role:me.admin?'administrador':'funcionario',scope:'principal',active:true}],
 recoveries:[],attempts:[],support:[],grants:[]
 }
 return {me,db,ctx:{userId:user.id,companyId:id,now:new Date().toISOString()},rev:row.revisao}
}

export function StoreProvider({children}:{children:ReactNode}){
 const [snap,set]=useState<Snapshot|null>(null)
 const [ready,mark]=useState(false)
 const [error,fail]=useState<string|null>(null)
 const [selection,change]=useState<string|null>(null)
 function switchTo(id:string|null){if(busy.current)return;epoch.current++;setCompany(id);set(null);mark(false);fail(null);change(id)}
 const epoch=useRef(0),busy=useRef(false)
 useEffect(()=>{
 let active:User|undefined
 let timer:number|undefined
 const sync=async()=>{
 const token=epoch.current
 if(!active)return
 try{
 const data=await load(active)
 if(token!==epoch.current||selection!==currentCompany)return
 set(old=>old&&old.me.admin===data.me.admin&&old.rev>data.rev?old:data)
 fail(null)
 }catch(e){
 if(token===epoch.current)fail(e instanceof Error?e.message:'Falha de conexão.')
 }finally{if(token===epoch.current)mark(true)}
 }
 const {data}=api.auth.onAuthStateChange((event,session)=>{
 if(active && active.id===session?.user.id && event!=='PASSWORD_RECOVERY')return
 if(!session||active&&active.id!==session.user.id){setCompany(null);change(null)}
 epoch.current++
 active=session?.user
 set(null);fail(null);mark(!active)
 window.clearTimeout(timer)
 if(active)timer=window.setTimeout(sync,0)
 })
 const interval=window.setInterval(()=>{if(!document.hidden&&!busy.current)void sync()},15000)
 window.addEventListener('focus',sync)
 return ()=>{epoch.current++;data.subscription.unsubscribe();clearInterval(interval);clearTimeout(timer);window.removeEventListener('focus',sync)}
 },[selection])
 async function run<T>(fn:(db:Db,c:Ctx)=>Out<T>):Promise<Out<T>>{
 if(!snap?.me.admin||!selection||selection!==snap.ctx.companyId||selection!==currentCompany||busy.current)return {ok:false,error:'Aguarde a sincronização.'}
 busy.current=true
 const token=epoch.current
 try{
 const out=fn(structuredClone(snap.db),{...snap.ctx,now:new Date().toISOString()})
 if(!out.ok)return out
 const {data,error}=await api.from('gce_estado').update({dados:business(out.db),revisao:snap.rev+1}).eq('empresa_id',snap.ctx.companyId).eq('revisao',snap.rev).select('revisao').maybeSingle()
 if(error)throw error
 if(!data){
 window.dispatchEvent(new Event('focus'))
 return {ok:false,error:'Os dados mudaram em outro aparelho. Confira o saldo atualizado e tente novamente.'}
 }
 if(token===epoch.current)set(old=>old&&old.rev>data.revisao?old:{...snap,db:out.db,rev:data.revisao})
 return out
 }catch{return {ok:false,error:'Gravação não confirmada. Confira o histórico antes de repetir.'}}
 finally{busy.current=false}
 }
 const signOut=async()=>{
 const {error}=await api.auth.signOut({scope:'local'})
 if(error)fail('Não foi possível sair. Tente novamente.')
 }
 return <Context.Provider value={{central:!!snap?.me.admin&&!selection,switchTo,me:snap?.me??null,db:snap?.db??null,ctx:snap?.ctx??null,ready,loadError:error,signOut,run}}>
 <div key={snap?snap.ctx.userId+(selection||'central'):'login'}>{children}</div></Context.Provider>
}