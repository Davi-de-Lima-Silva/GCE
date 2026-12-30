import { createProduct, createSale, receiveEntry, recifeDay } from './domain'
import type { Ctx, Db } from './types'

export const DEMO_PASSWORD = 'demonstracao'

export function blankDb(): Db {
  return {
    version: 1,
    seq: 100,
    users: [
      { id: 'usr_ana', name: 'Ana Ribeiro', email: 'ana@oficina.demo', password: DEMO_PASSWORD, active: true, globalRole: 'superadministrador' },
      { id: 'usr_bruno', name: 'Bruno Martins', email: 'bruno@oficina.demo', password: DEMO_PASSWORD, active: true, globalRole: 'superadministrador' },
      { id: 'usr_carla', name: 'Carla Nunes', email: 'carla@oficina.demo', password: DEMO_PASSWORD, active: true, globalRole: null },
      { id: 'usr_lia', name: 'Lia Pires', email: 'lia@atelie.demo', password: DEMO_PASSWORD, active: true, globalRole: null },
    ],
    companies: [
      { id: 'emp_oficina', name: 'Oficina de Camisas', timezone: 'America/Recife', fictional: false, suspended: false, accent1: '#5B0A9E', accent2: '#FF14D8' },
      { id: 'emp_atelie', name: 'Ateliê Litoral', timezone: 'America/Recife', fictional: true, suspended: false, accent1: '#5B0A9E', accent2: '#FF14D8' },
    ],
    memberships: [
      { id: 'mem_ana', userId: 'usr_ana', companyId: 'emp_oficina', role: 'administrador', scope: 'principal', active: true },
      { id: 'mem_bruno', userId: 'usr_bruno', companyId: 'emp_oficina', role: 'administrador', scope: 'principal', active: true },
      { id: 'mem_carla', userId: 'usr_carla', companyId: 'emp_oficina', role: 'funcionario', scope: 'equipe', active: true },
      { id: 'mem_lia', userId: 'usr_lia', companyId: 'emp_atelie', role: 'administrador', scope: 'principal', active: true },
    ],
    grants: [],
    categories: [],
    products: [],
    variants: [],
    codes: [],
    locations: [
      { id: 'loc_oficina', companyId: 'emp_oficina', name: 'Depósito' },
      { id: 'loc_atelie', companyId: 'emp_atelie', name: 'Depósito' },
    ],
    balances: [],
    movements: [],
    purchases: [],
    sales: [],
    corrections: [],
    orders: [],
    returns: [],
    exchanges: [],
    counts: [],
    batches: [],
    audits: [],
    recoveries: [],
    attempts: [],
    idempotency: [],
    support: [],
    refunds: [],
  }
}

function must<T>(result: { ok: true; data: T; db: Db } | { ok: false; error: string; db?: Db }): { data: T; db: Db } {
  if (!result.ok) throw new Error(result.error)
  return result
}

export function demoDb(nowIso: string): Db {
  let db = blankDb()
  const day = recifeDay(nowIso)
  const bruno: Ctx = { userId: 'usr_bruno', companyId: 'emp_oficina', now: `${day}T08:05:00-03:00` }
  const ana: Ctx = { userId: 'usr_ana', companyId: 'emp_oficina', now: `${day}T11:20:00-03:00` }
  const lia: Ctx = { userId: 'usr_lia', companyId: 'emp_atelie', now: `${day}T09:00:00-03:00` }
  const created = must(
    createProduct(db, bruno, {
      name: 'Camiseta básica',
      categoryName: 'Camisetas',
      model: 'Lisa',
      code: 'CAM',
      description: 'Peça lisa para estampa ou venda pronta.',
      attributes: [
        { name: 'Cor', values: ['Preta'], separates: true },
        { name: 'Tamanho', values: ['M', 'G'], separates: true },
      ],
      variants: [
        { attrs: { Cor: 'Preta', Tamanho: 'M' }, code: 'CAM-PT-M', minimum: 3 },
        { attrs: { Cor: 'Preta', Tamanho: 'G' }, code: 'CAM-PT-G', minimum: null },
      ],
    }),
  )
  db = created.db
  const medium = created.data.variants.find((item) => item.code === 'CAM-PT-M')
  const large = created.data.variants.find((item) => item.code === 'CAM-PT-G')
  if (!medium || !large) throw new Error('Variações de exemplo não foram criadas.')
  db = must(receiveEntry(db, { ...bruno, now: `${day}T08:10:00-03:00` }, { variantId: medium.id, qty: 5, unitCents: 2000, supplier: 'Fornecedor Norte', note: 'Compra de peças lisas' })).db
  db = must(receiveEntry(db, { ...bruno, now: `${day}T08:16:00-03:00` }, { variantId: large.id, qty: 7, unitCents: 2000, supplier: 'Fornecedor Norte', note: 'Compra de peças lisas' })).db
  db = must(
    createSale(db, ana, {
      lines: [{ variantId: medium.id, qty: 2, totalCents: 9000 }],
      reference: '',
      payment: 'recebido',
      idempotencyKey: 'demo-venda-duas-m',
    }),
  ).db
  const mug = must(
    createProduct(db, lia, {
      name: 'Caneca',
      categoryName: 'Canecas',
      model: 'Cerâmica',
      code: 'CAN',
      description: 'Item da empresa fictícia de teste.',
      attributes: [{ name: 'Capacidade', values: ['300 ml'], separates: true }],
      variants: [{ attrs: { Capacidade: '300 ml' }, code: 'CAN-300', minimum: 1 }],
    }),
  )
  db = mug.db
  db = must(receiveEntry(db, lia, { variantId: mug.data.variants[0].id, qty: 4, unitCents: 1500, supplier: 'Oficina teste', note: 'Estoque fictício' })).db
  return db
}
