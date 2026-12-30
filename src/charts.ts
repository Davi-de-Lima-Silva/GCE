import {recifeDay,addDays} from './domain'
import type {Db} from './types'
export function totals(db:Db,company:string,today:string,period:string){
 const short=(day:string)=>day.slice(8)+'/'+day.slice(5,7)
 const days=period==='1'?Array.from({length:8},(_,i)=>i*3+'h'):
 period==='365'?Array.from({length:12},(_,i)=>new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7)-12+i,1)).toISOString().slice(0,7)):
 Array.from({length:period==='7'?7:30},(_,i)=>addDays(today,i-(period==='7'?6:29)))
 const labels=period==='365'?days.map(m=>m.slice(5)+'/'+m.slice(2,4)):period==='1'?days:days.filter((_,i)=>period==='7'||i%5===0).map(short)
 const revenue=labels.map(()=>0),sold=labels.map(()=>0),entered=labels.map(()=>0)
 const index=(at:string)=>{
 const day=recifeDay(at)
 if(period==='1')return day===today?Math.floor(new Date(Date.parse(at)-10800000).getUTCHours()/3):-1
 const i=days.indexOf(period==='365'?day.slice(0,7):day)
 return period==='30'?Math.floor(i/5):i
 }
 for(const s of db.sales){
 if(s.companyId!==company||s.status!=='valida')continue
 const i=index(s.at)
 if(i>=0){revenue[i]+=s.totalCents;sold[i]+=s.lines.reduce((n,l)=>n+l.qty,0)}
 }
 for(const m of db.movements){
 if(m.companyId!==company||!['entrada','contagem_inicial'].includes(m.type))continue
 const i=index(m.at)
 if(i>=0)entered[i]+=m.physicalDelta
 }
 return {labels,revenue,sold,entered}
}
