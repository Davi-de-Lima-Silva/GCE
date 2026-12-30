import {Central,Theme,Category,Catalog} from './Simple'
import {CustomerFields} from './Clients'
import {Hint} from './Hint'
import {VariantPicker,DeleteProduct,variantOption,matches} from './Picker'
import {totals} from './charts'
import {Team,Signup,Consultation,invite} from './Team'
import {Reports} from './Reports'
import {supabase as api} from './supabase'
import { useState } from 'react'
import { useStore } from './store'
import * as d from './domain'
import { money, parseMoney, parseIntField, when, codePart, attrText, downloadCsv } from './format'

const logo = '/logo-prata-magenta.png'
const alt = 'GCE — Gestão e Controle Empresarial'
import {Sidebar,pages} from './Sidebar'
import {Orders} from './Orders'
import {Returns} from './Returns'
type F = Record<string, string>
const methods: F = { pix: 'Pix', credito: 'Cartão de crédito', debito: 'Cartão de débito', dinheiro: 'Dinheiro' }
const status: F = { recebido: 'Concluído', em_aberto: 'Pendente' }

function Choice({ label, value, options, empty, onChange }: { label: string; value: string; options: F; empty?: string; onChange: (v: string) => void }) {
  return <label className="field"><Hint label={label}/><select className="control" value={value} onChange={(e) => onChange(e.target.value)}>
    {empty && <option value="">{empty}</option>}
    {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
  </select></label>
}

function Chart({ title, days, series,period,change }: { period:string;change:(p:string)=>void; title: string; days: string[]; series: { name: string; color: string; values: number[]; show: (n: number) => string }[] }) {
  const max = Math.max(1, ...series.flatMap((s) => s.values))
  return <section className="panel min-w-0"><div className="flex flex-wrap gap-3 items-center justify-between mb-3"><h2 className="font-semibold"><Hint label={title}/></h2>
<label className="field"><Hint label="Período"/><select aria-label={'Período de '+title} className="control" value={period} onChange={e=>change(e.target.value)}>
<option value="1">Hoje</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="365">Últimos 12 meses</option></select></label></div>
    <p className="flex gap-4 text-sm">{series.map((s) => <span key={s.name}><span style={{ color: s.color }}>■</span> {s.name}</span>)}</p>
    <div className="mt-3 flex gap-1 overflow-x-auto pb-2">{days.map((day, i) => <div key={day} className="min-w-[42px] flex-1 text-center text-xs">
      <div className="flex h-32 items-end justify-center gap-1">{series.map((s) => <div key={s.name} title={s.show(s.values[i])} className="w-2 rounded-t" style={{ height: `${(s.values[i] / max) * 100}%`, background: s.color }} />)}</div>
      {series.map((s) => <p key={s.name} className="truncate">{s.show(s.values[i])}</p>)}
      <p className="truncate opacity-70">{day}</p>
    </div>)}</div>
  </section>
}

function Field({ label, k, f, set, type = 'text', mode }: { label: string; k: string; f: F; set: (f: F) => void; type?: string; mode?: 'numeric' | 'decimal' }) {
  return <label className="field"><Hint label={label}/><input className="control" type={type} inputMode={mode} value={f[k] ?? ''} onChange={(e) => set({ ...f, [k]: e.target.value })} /></label>
}

import { callback } from './supabase'
let firstAccess = ['invite','recovery'].includes(callback.get('type')||'')
function Login({setup=false,done}:{setup?:boolean,done?:()=>void}) {
 const [f,set]=useState<F>({})
 const [show,toggle]=useState(false)
 const [busy,wait]=useState(false)
 const [msg,say]=useState(callback.has('error')?'Este link já foi usado ou expirou. Abra o GCE no navegador em que aceitou o convite. Se já criou a senha, entre com ela.':'')
 async function submit(reset=false){
 if(busy)return
 const email=f.email?.trim().toLowerCase()
 if(!setup&&!email)return say('Informe seu e-mail.')
 if(!reset&&!f.senha)return say('Informe a senha.')
 if(setup&&(f.senha.length<8||f.senha!==f.confirmar))return say('Use pelo menos 8 caracteres e repita a mesma senha.')
 wait(true);say('')
 try{
 if(reset){
 const {error}=await api.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/'})
 if(error?.code==='over_email_send_rate_limit'||error?.status===429){
 say('O Supabase atingiu o limite de envios. Procure o convite original na caixa de entrada e no spam. Se o link expirou, tente novamente mais tarde.')
 }else if(error){
 say('Não foi possível enviar o link. Verifique a conexão. Código: '+(error.code||error.status||'rede'))
 }else say('Se a conta estiver cadastrada, confira seu e-mail e a pasta de spam. Abra o link para definir a senha.')
 }else if(setup){
 const {error}=await api.auth.updateUser({password:f.senha})
 if(error)say('Não foi possível definir a senha. Tente outra senha ou solicite um novo link.')
 else {window.alert('Senha salva. Use essa senha para entrar no GCE.');done?.()}
 }else{
 const {error}=await api.auth.signInWithPassword({email,password:f.senha})
 if(error)say('Não foi possível entrar. Se ainda não definiu a senha, abra o convite recebido por e-mail. Caso contrário, confira o e-mail e a senha.')
 }
 }catch{say('Falha de conexão. Tente novamente.')}finally{wait(false)}
 }
 return <main className="mx-auto max-w-sm p-4 pt-12">
 <form className="panel flex flex-col gap-4" onSubmit={e=>{e.preventDefault();void submit()}}>
 <img src={logo} alt={alt} className="mx-auto w-60"/>
 <h1 className="text-xl font-semibold">{setup?'Defina sua senha':'Entrar no GCE'}</h1>
 {!setup&&<p className="text-sm">Entre com sua conta ou cadastre uma nova empresa. Para entrar em uma equipe, use o link enviado pelo administrador.</p>}
 {!setup&&<Field label="E-mail" k="email" f={f} set={set} type="email"/>}
 <Field label={setup?'Nova senha (mínimo de 8 caracteres)':'Senha'} k="senha" f={f} set={set} type={show?'text':'password'}/>
 {setup&&<Field label="Confirme a senha" k="confirmar" f={f} set={set} type={show?'text':'password'}/>}
 <button type="button" className="btn-ghost" onClick={()=>toggle(!show)}>{show?'Ocultar':'Mostrar'} senha</button>
 {setup&&<button type="button" className="btn-ghost" onClick={done}>Voltar ao painel</button>}
 {msg&&<p className="alert" role="status">{msg}</p>}
 <button disabled={busy} className="btn">{busy?'Aguarde…':setup?'Salvar senha':'Entrar'}</button>
 {!setup&&<button type="button" disabled={busy} className="btn-ghost" onClick={()=>submit(true)}>Solicitar link para definir ou recuperar senha</button>}
 </form></main>
}

export function App() {
  const { central, switchTo, me, db, ctx, ready, loadError, signOut, run } = useStore()
  const [page, setPage] = useState(pages[0])
  const [f, set] = useState<F>({})
  const [salesPeriod,setSalesPeriod]=useState('7')
  const [stockPeriod,setStockPeriod]=useState('7')
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [setup,finish]=useState(firstAccess || (callback.get('error_code')==='otp_expired' && !!db))
  const [signup,register]=useState(!!invite&&!firstAccess)
  if (!ready) return <p className="p-4">Carregando…</p>
  if (loadError) return <main className="panel m-4"><p role="alert">{loadError}</p><button className="btn-ghost" onClick={()=>{sessionStorage.removeItem('gce.convite');location.reload()}}>Voltar ao início</button><button className="btn" onClick={()=>location.reload()}>Tentar novamente</button><button className="btn-ghost" onClick={signOut}>Sair</button></main>
  if (central && me?.admin && me.nome && !setup) return <Central/>
  if (!ctx || !db || !me) return signup?<Signup back={()=>register(false)}/>:<><div className='p-4 text-right'><Theme/></div><Login/><div className="text-center"><button className="btn-ghost" onClick={()=>register(true)}>{invite?"Cadastrar pelo convite":"Criar conta e empresa"}</button></div></>
  if (setup) return <Login setup done={()=>{firstAccess=false;callback.delete("error_code");finish(false)}}/>

  if(!me.nome||!me.empresa)return <Team initial/>
  if(!me.admin)return <><div className='p-4'><Theme/></div><Consultation/></>
  const company = db.companies.find((c) => c.id === ctx.companyId)!
  const admin = d.membershipOf(db, ctx.userId, ctx.companyId)?.role === 'administrador'
  const dash = d.dashboard(db, ctx.companyId, d.recifeDay(ctx.now))
  const go = (p: string) => { setPage(p); window.scrollTo(0,0); set({}); setMsg(undefined) }
  const act = async <T,>(fn: Parameters<typeof run<T>>[0], done: string) => {
    const r = await run(fn)
    setMsg({ ok: r.ok, text: r.ok ? done : r.error })
    if (r.ok) set({})
  }
  const fail = (text: string) => setMsg({ ok: false, text })
  const row = dash.rows.find((r) => r.variant.id === f.v)
  const qty = parseIntField(f.q ?? '', true)
  const cents = parseMoney(f.total ?? '')

  const today = d.recifeDay(ctx.now)
  const salesChart=page==='Painel'?totals(db,ctx.companyId,today,salesPeriod):null
  const stockChart=stockPeriod===salesPeriod?salesChart:page==='Painel'?totals(db,ctx.companyId,today,stockPeriod):null
  const picker = <VariantPicker rows={dash.rows} value={f.v??''} onChange={v=>set({...f,v,key:''})}/>
  const filtered=dash.rows.filter(r=>matches(variantOption(r).keys,f.busca??''))
  const stock = <div className="panel overflow-x-auto"><p className="text-sm mb-3">{new Set(filtered.map(r=>r.variant.productId)).size} produtos · {filtered.length} variações · {filtered.reduce((n,r)=>n+r.free,0)} peças livres</p><table className="w-full text-left text-sm">
    <thead><tr>{['Código', 'Produto', 'Variação', 'Físicas', 'Reservadas', 'Livres', 'Situação'].map((h) => <th key={h} className="p-2"><Hint label={h}/></th>)}</tr></thead>
    <tbody>{filtered.map((r) =>
      <tr key={r.variant.id} className="border-t border-white/10">{[r.variant.code, r.product?.name, attrText(r.variant.attrs), r.balance.physical, r.balance.reserved, r.free, r.situation].map((c, i) => <td key={i} className="p-2">{c}</td>)}</tr>)}</tbody>
  </table></div>

  const newProduct = () => {
    const list = (s = '') => s.split(',').map((x) => x.trim()).filter(Boolean)
    const colors = list(f.cores), sizes = list(f.tams)
    if (!f.codigo?.trim()) return fail('Informe o código.')
    const variants = (colors.length ? colors : ['']).flatMap((c) => (sizes.length ? sizes : ['']).map((s) => ({
      attrs: { ...(c && { Cor: c }), ...(s && { Tamanho: s }) } as F,
      code: [f.codigo, c && codePart(c), s && codePart(s)].filter(Boolean).join('-'),
      minimum: parseIntField(f.min ?? '', true),
    })))
    const attributes = [{ name: 'Cor', values: colors }, { name: 'Tamanho', values: sizes }].filter((a) => a.values.length).map((a) => ({ ...a, separates: true }))
    // sem atributos, o código da variação precisa diferir do código do produto
    if (!attributes.length) variants[0].code += '-UN'
    act((b, c) => d.createProduct(b, c, { name: f.nome ?? '', categoryName: f.cat ?? '', model: f.modelo ?? '', code: f.codigo, description: '', attributes, variants }), 'Produto cadastrado.')
  }

  return <div className="md:flex">
    <Sidebar page={page} go={go} password={()=>finish(true)} exit={signOut}/>
    <main key={page} className="gce-page flex min-w-0 flex-1 flex-col gap-4 p-4">
      <header><Theme/>{switchTo&&<button className="btn-ghost no-print mb-2" onClick={()=>switchTo(null)}>← Central de Empresas</button>}<h1 className="text-2xl font-bold">{page}</h1><p className="text-sm">{company.name} · {d.authorName(db, ctx.userId)} · Superadministrador</p></header>
      {msg && <p role="status" className={msg.ok ? 'ok' : 'alert'}>{msg.text}</p>}

      {page === 'Pedidos' && <Orders/>}
      {page === 'Trocas e devoluções' && <Returns/>}
      {page === 'Relatórios' && <Reports/>}
      {page === 'Empresa' && <Team/>}

      {page === 'Painel' && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{[['Peças físicas', dash.physical], ['Reservadas', dash.reserved], ['Livres', dash.free], ['Entradas hoje', dash.entries], admin ? ['Vendas hoje', money(dash.salesCents)] : ['Alertas', dash.alerts.length]].map(([l, v]) =>
          <div key={l} className="card"><p className="text-sm"><Hint label={String(l)}/></p><p className="text-2xl font-bold">{v}</p></div>)}</div>

        <div className="grid gap-3 lg:grid-cols-2">
          {admin && salesChart && <Chart title="Vendas (R$)" period={salesPeriod} change={setSalesPeriod} days={salesChart.labels} series={[{ name: 'Vendido', color: '#ff14d8', values: salesChart.revenue, show: (n) => (n/100).toLocaleString("pt-BR") }]} />}
          {stockChart && <Chart title="Entradas e saídas (peças)" period={stockPeriod} change={setStockPeriod} days={stockChart.labels} series={[{ name: 'Entradas', color: '#34d399', values: stockChart.entered, show: String }, { name: 'Saídas por venda', color: '#ff14d8', values: stockChart.sold, show: String }]} />}
        </div>
        {stock}
      </>}

      {page === 'Produtos' && <>
        <div className="panel grid gap-3 md:grid-cols-2">
          {[['Nome', 'nome'], ['Categoria', 'cat'], ['Modelo', 'modelo'], ['Código base', 'codigo'], ['Cores (separe por vírgula)', 'cores'], ['Tamanhos (separe por vírgula)', 'tams'], ['Estoque mínimo', 'min']].map(([l, k]) => k==='cat'?<Category key={k} value={f.cat||''} choose={cat=>set(prev=>({...prev,cat}))}/>:<Field key={k} label={l} k={k} f={f} set={set} />)}
          <button className="btn" onClick={newProduct}>Cadastrar produto</button>
        </div>
        {admin && <DeleteProduct/>}
        <Field label="Buscar" k="busca" f={f} set={set} /><Catalog rows={filtered} search={f.busca?.trim()||""}/>
      </>}

      {page === 'Estoque' && <>
        <div className="panel flex flex-col gap-3">
          {picker}
          <Field label="Quantidade (recebida ou contada)" k="q" f={f} set={set} mode="numeric" />
          <Field label="Custo unitário (R$, para entrada)" k="custo" f={f} set={set} mode="decimal" />
          <Field label="Fornecedor (entrada) ou motivo (ajuste)" k="obs" f={f} set={set} />
          <button className="btn" onClick={() => !row || qty === null ? fail('Escolha a variação e a quantidade.') : f.custo && parseMoney(f.custo) === null ? fail('Custo inválido.') :
            confirm(`Entrada de ${qty} em ${row.variant.code}. Saldo: ${row.balance.physical} → ${row.balance.physical + qty}. Confirmar?`) && act((b, c) => d.receiveEntry(b, c, { variantId: row.variant.id, qty, unitCents: parseMoney(f.custo ?? ''), supplier: f.obs ?? '', note: '' }), 'Entrada registrada.')}>Registrar entrada</button>
          <button className="btn-ghost" onClick={() => !row || qty === null ? fail('Escolha a variação e a quantidade.') : act((b, c) => d.openingCount(b, c, { variantId: row.variant.id, countedQty: qty }), 'Contagem inicial registrada.')}>Contagem inicial</button>
          {admin && <button className="btn-ghost" onClick={() => !row || qty === null ? fail('Escolha a variação e a quantidade.') : act((b, c) => d.directAdjust(b, c, { variantId: row.variant.id, countedQty: qty, reason: f.obs ?? '' }), 'Ajuste registrado.')}>Ajustar saldo</button>}
        </div><Field label="Buscar" k="busca" f={f} set={set}/>{stock}
      </>}

      {page === 'Vendas' && <>
<CustomerFields short value={f.cliente?JSON.parse(f.cliente):{}} set={v=>set({...f,cliente:JSON.stringify(v),key:''})}/>
        <div className="panel flex flex-col gap-3">
          {picker}
          <Field label="Quantidade" k="q" f={f} set={(n) => set({ ...n, key: '' })} mode="numeric" />
          <Field label="Valor final da venda (R$)" k="total" f={f} set={(n) => set({ ...n, key: '' })} mode="decimal" />
          <Choice label="Forma de pagamento" value={f.method ?? ''} options={methods} empty="Não informada" onChange={(method) => set({ ...f, method })} />
          <Choice label="Status do pagamento" value={f.pay ?? 'em_aberto'} options={status} onChange={(pay) => set({ ...f, pay })} />
          {!f.key ? <button className="btn" onClick={() => !row || !qty || cents === null ? fail('Preencha variação, quantidade e valor.') : qty > row.free ? fail(`Só há ${row.free} livres.`) : set({ ...f, key: crypto.randomUUID() })}>Revisar venda</button>
            : row && <><p className="card">{row.variant.code}: {row.free} → {row.free - qty!} livres · {money(cents!)}</p>
              <button className="btn" onClick={() => act((b, c) => {
                const payment = (f.pay ?? 'em_aberto') as 'recebido' | 'em_aberto'
                const r = d.createSale(b, c, { customer:f.cliente?JSON.parse(f.cliente):undefined,lines: [{ variantId: row.variant.id, qty: qty!, totalCents: cents! }], reference: '', payment, idempotencyKey: f.key })
                if (!r.ok) return r
                const paid = d.setPayment(r.db, c, { saleId: r.data.sale.id, payment, method: (f.method || undefined) as keyof typeof methods as never })
                return paid.ok ? { ...r, db: paid.db } : paid as never
              }, 'Venda gravada.')}>Confirmar venda</button></>}
        </div>
        {db.sales.filter((s) => s.companyId === ctx.companyId).reverse().map((s) => <div key={s.id} className="panel flex flex-wrap items-center gap-3">
          <p className="flex-1">{s.number} {db.customers?.find(p=>p.id===s.customerId)?.name} {s.originOrderId && '· '+s.reference} · {when(s.at)} · {s.lines.reduce((n, l) => n + l.qty, 0)} peça(s) · {money(s.totalCents)} · {s.status === 'valida' ? (s.lines.every(l=>!l.qty)?'Devolvida':'Válida') : 'Cancelada'}</p>
          {s.status === 'valida' && <>
            <Choice label="Forma" value={s.method ?? ''} options={methods} empty="Não informada" onChange={(m) => act((b, c) => d.setPayment(b, c, { saleId: s.id, payment: s.payment, method: (m || undefined) as never }), 'Pagamento atualizado.')} />
            <Choice label="Pagamento" value={s.payment} options={status} onChange={(p) => act((b, c) => d.setPayment(b, c, { saleId: s.id, payment: p as never, method: s.method }), 'Pagamento atualizado.')} />
            {s.lines.length === 1 && s.lines[0].qty>0 && <button className="btn-ghost" onClick={() => {
              const value = parseMoney(prompt('Novo valor total (R$)') ?? ''); const reason = value === null ? null : prompt('Motivo da correção')
              if (value !== null && reason) act((b, c) => d.correctSale(b, c, { saleId: s.id, reason, lines: [{ lineId: s.lines[0].id, qty: s.lines[0].qty, totalCents: value }] }), 'Venda corrigida.')
            }}>Corrigir valor</button>}
            <button className="btn-ghost" onClick={() => { const reason = prompt('Motivo do cancelamento'); if (reason) act((b, c) => d.cancelSale(b, c, { saleId: s.id, reason }), 'Venda cancelada.') }}>Cancelar</button>
          </>}
        </div>)}
      </>}

      {page === 'Histórico' && <>
        <Field label="Buscar (código, tipo, motivo)" k="busca" f={f} set={set} />
        {(() => {
          const events = d.historyOf(db, ctx.companyId).map((e) => ({ ...e, who: d.authorName(db, e.authorId) }))
            .filter((e) => `${e.summary} ${e.code} ${e.type} ${e.reason} ${e.who}`.toLowerCase().includes((f.busca ?? '').toLowerCase())).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
          return <>
            <button className="btn-ghost" onClick={() => downloadCsv('historico.csv', [['Data', 'Autor', 'Evento', 'Código', 'Motivo'], ...events.map((e) => [when(e.at), e.who, e.summary, e.code ?? '', e.reason])])}>Exportar CSV</button>
            {events.length === 0 && <p>Nenhum resultado.</p>}
            {events.map((e) => <div key={e.id} className="panel text-sm"><p className="font-semibold">{e.summary} {e.code}</p><p>{when(e.at)} · {e.who}{e.before !== undefined && ` · ${e.before} → ${e.after}`}{e.reason && ` · ${e.reason}`}</p></div>)}
          </>
        })()}
      </>}
    </main>
  </div>
}
