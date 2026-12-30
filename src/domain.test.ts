import { describe, expect, it } from 'vitest'
import {
  approveCount,
  authorName,
  cancelOrder,
  cancelSale,
  canEnterStock,
  correctSale,
  createGrant,
  createOrder,
  createProduct,
  createSale,
  createSupport,
  dashboard,
  deliverOrder,
  directAdjust,
  exchangeItem,
  historyOf,
  login,
  netSoldCents,
  openingCount,
  proposeCount,
  purchaseCostCents,
  receiveEntry,
  reconstruct,
  recifeDay,
  report,
  returnItem,
  sliceCompany,
} from './domain'
import { blankDb, demoDb } from './seed'
import type { Ctx, Db } from './types'

const now = '2026-12-29T12:00:00-03:00'
const ana: Ctx = { userId: 'usr_ana', companyId: 'emp_oficina', now }
const bruno: Ctx = { userId: 'usr_bruno', companyId: 'emp_oficina', now }
const carla: Ctx = { userId: 'usr_carla', companyId: 'emp_oficina', now }

function must<T>(result: { ok: true; data: T; db: Db } | { ok: false; error: string }): { data: T; db: Db } {
  if (!result.ok) throw new Error(result.error)
  return result
}

function stocked() {
  let db = blankDb()
  const created = must(
    createProduct(db, ana, {
      name: 'Camiseta básica',
      categoryName: 'Camisetas',
      model: 'Lisa',
      code: 'CAM',
      description: '',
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
  const medium = created.data.variants.find((item) => item.code === 'CAM-PT-M')!
  const large = created.data.variants.find((item) => item.code === 'CAM-PT-G')!
  db = must(receiveEntry(db, ana, { variantId: medium.id, qty: 5, unitCents: 2000, supplier: 'Norte', note: '' })).db
  db = must(receiveEntry(db, ana, { variantId: large.id, qty: 7, unitCents: 2000, supplier: 'Norte', note: '' })).db
  return { db, medium, large }
}

describe('piloto GCE', () => {
  it('caso 1 — entrada, custo e código repetido', () => {
    const { db, medium } = stocked()
    expect(db.balances.reduce((sum, item) => sum + item.physical, 0)).toBe(12)
    expect(purchaseCostCents(db, 'emp_oficina')).toBe(24000)
    const duplicated = createProduct(db, ana, {
      name: 'Outra',
      categoryName: 'Camisetas',
      model: '',
      code: 'OUT',
      description: '',
      attributes: [],
      variants: [{ attrs: {}, code: 'cam-pt-m', minimum: null }],
    })
    expect(duplicated.ok).toBe(false)
    if (!duplicated.ok) {
      expect(duplicated.error).toBe('CAM-PT-M já pertence a Camiseta básica, Preta, M. Abra o cadastro ou escolha outro código.')
      expect(duplicated.openId).toBeTruthy()
    }
    for (const variant of db.variants.filter((item) => item.companyId === 'emp_oficina')) {
      const built = reconstruct(db, 'emp_oficina', variant.id)
      const balance = db.balances.find((item) => item.variantId === variant.id)!
      expect(built.physical).toBe(balance.physical)
      expect(built.reserved).toBe(balance.reserved)
    }
    expect(medium.code).toBe('CAM-PT-M')
  })

  it('caso 2 — venda de duas M e alerta só no mínimo', () => {
    const { db, medium, large } = stocked()
    const sold = must(createSale(db, ana, { lines: [{ variantId: medium.id, qty: 2, totalCents: 9000 }], reference: '', payment: 'recebido', idempotencyKey: 'venda-2' }))
    const view = dashboard(sold.db, 'emp_oficina', recifeDay(now))
    const rowM = view.rows.find((item) => item.variant.id === medium.id)!
    const rowG = view.rows.find((item) => item.variant.id === large.id)!
    expect(rowM.free).toBe(3)
    expect(rowG.free).toBe(7)
    expect(view.physical).toBe(10)
    expect(view.salesCents).toBe(9000)
    expect(rowM.situation).toBe('Estoque baixo')
    expect(rowG.situation).toBe('Normal')
  })

  it('caso 3 — corrige o valor, cancela e bloqueia o segundo cancelamento', () => {
    const { db, medium } = stocked()
    const sold = must(createSale(db, ana, { lines: [{ variantId: medium.id, qty: 2, totalCents: 9000 }], reference: '', payment: 'recebido', idempotencyKey: 'venda-3' }))
    const corrected = must(correctSale(sold.db, ana, { saleId: sold.data.sale.id, reason: 'Preço combinado revisado', lines: [{ lineId: sold.data.sale.lines[0].id, qty: 2, totalCents: 8500 }] }))
    expect(corrected.data.totalCents).toBe(8500)
    expect(corrected.db.balances.find((item) => item.variantId === medium.id)?.physical).toBe(3)
    expect(dashboard(corrected.db, 'emp_oficina', recifeDay(now)).physical).toBe(10)
    const cancelled = must(cancelSale(corrected.db, ana, { saleId: sold.data.sale.id, reason: 'A venda não aconteceu' }))
    expect(dashboard(cancelled.db, 'emp_oficina', recifeDay(now)).physical).toBe(12)
    expect(netSoldCents(cancelled.db, 'emp_oficina', recifeDay(now), recifeDay(now))).toBe(0)
    const names = historyOf(cancelled.db, 'emp_oficina').map((item) => item.type)
    expect(names).toContain('Correção de venda')
    expect(names).toContain('Cancelamento')
    expect(authorName(cancelled.db, 'usr_ana')).toBe('Ana Ribeiro')
    const again = cancelSale(cancelled.db, ana, { saleId: sold.data.sale.id, reason: 'de novo' })
    expect(again.ok).toBe(false)
  })

  it('caso 4 — uma peça, duas tentativas e reenvio da mesma chave', () => {
    let db = blankDb()
    const created = must(createProduct(db, ana, { name: 'Camiseta básica', categoryName: 'Camisetas', model: '', code: 'CAM', description: '', attributes: [{ name: 'Tamanho', values: ['M'], separates: true }], variants: [{ attrs: { Tamanho: 'M' }, code: 'CAM-PT-M', minimum: 0 }] }))
    db = created.db
    const variantId = created.data.variants[0].id
    db = must(receiveEntry(db, ana, { variantId, qty: 1, unitCents: 2000, supplier: '', note: '' })).db
    const first = must(createSale(db, ana, { lines: [{ variantId, qty: 1, totalCents: 4500 }], reference: 'A', payment: 'recebido', idempotencyKey: 'ultima' }))
    const second = createSale(first.db, bruno, { lines: [{ variantId, qty: 1, totalCents: 4500 }], reference: 'B', payment: 'recebido', idempotencyKey: 'ultima-b' })
    expect(second.ok).toBe(false)
    const replay = must(createSale(first.db, ana, { lines: [{ variantId, qty: 1, totalCents: 4500 }], reference: 'A', payment: 'recebido', idempotencyKey: 'ultima' }))
    expect(replay.data.replayed).toBe(true)
    expect(replay.data.sale.id).toBe(first.data.sale.id)
    expect(replay.db.balances.find((item) => item.variantId === variantId)?.physical).toBe(0)
    const changed = createSale(first.db, ana, { lines: [{ variantId, qty: 1, totalCents: 1000 }], reference: 'A', payment: 'recebido', idempotencyKey: 'ultima' })
    expect(changed.ok).toBe(false)
  })

  it('caso 5 — reserva reduz o livre e a entrega consome a própria reserva', () => {
    let db = blankDb()
    const created = must(createProduct(db, ana, { name: 'Camiseta básica', categoryName: 'Camisetas', model: '', code: 'CAM', description: '', attributes: [{ name: 'Tamanho', values: ['M'], separates: true }], variants: [{ attrs: { Tamanho: 'M' }, code: 'CAM-PT-M', minimum: null }] }))
    db = created.db
    const variantId = created.data.variants[0].id
    db = must(receiveEntry(db, ana, { variantId, qty: 5, unitCents: 2000, supplier: '', note: '' })).db
    const reserved = must(createOrder(db, ana, { reference: '24', variantId, qty: 2, valueCents: 8000 }))
    expect(reserved.data.physical).toBe(5)
    expect(reserved.data.free).toBe(3)
    const blocked = createSale(reserved.db, ana, { lines: [{ variantId, qty: 4, totalCents: 10000 }], reference: '', payment: 'recebido', idempotencyKey: 'excede' })
    expect(blocked.ok).toBe(false)
    const delivered = must(deliverOrder(reserved.db, ana, { orderId: reserved.data.id, idempotencyKey: 'entrega-24', payment: 'recebido' }))
    const balance = delivered.db.balances.find((item) => item.variantId === variantId)!
    expect(balance.physical).toBe(3)
    expect(balance.reserved).toBe(0)
    expect(balance.physical - balance.reserved).toBe(3)

    let fresh = must(receiveEntry(created.db, ana, { variantId, qty: 5, unitCents: 2000, supplier: '', note: '' })).db
    const again = must(createOrder(fresh, ana, { reference: '25', variantId, qty: 2, valueCents: 8000 }))
    const released = must(cancelOrder(again.db, ana, { orderId: again.data.id, piece: 'lisa', reason: 'Cliente desistiu antes da estampa' }))
    expect(released.data.free).toBe(5)
  })

  it('caso 6 — troca M por G e devolução com defeito fora do saldo livre', () => {
    const { db, medium, large } = stocked()
    const sold = must(createSale(db, ana, { lines: [{ variantId: medium.id, qty: 2, totalCents: 9000 }], reference: '', payment: 'recebido', idempotencyKey: 'venda-6' }))
    const exchanged = must(exchangeItem(sold.db, ana, { saleId: sold.data.sale.id, lineId: sold.data.sale.lines[0].id, qty: 1, toVariantId: large.id, substituteTotalCents: 4500 }))
    expect(exchanged.data.chargeCents).toBe(0)
    expect(exchanged.db.balances.find((item) => item.variantId === medium.id)?.physical).toBe(4)
    expect(exchanged.db.balances.find((item) => item.variantId === large.id)?.physical).toBe(6)
    const line = exchanged.db.sales[0].lines.find((item) => item.variantId === medium.id)!
    const returned = must(returnItem(exchanged.db, ana, { saleId: sold.data.sale.id, lineId: line.id, qty: 1, condition: 'defeito' }))
    const mediumBalance = returned.db.balances.find((item) => item.variantId === medium.id)!
    expect(mediumBalance.physical).toBe(4)
    expect(mediumBalance.quarantine).toBe(1)
    expect(mediumBalance.physical - mediumBalance.reserved).toBe(4)
    expect(returned.data.refundDueCents).toBe(4500)
  })

  it('caso 7 — permissão temporária e isolamento da outra empresa', () => {
    const { db, medium } = stocked()
    expect(receiveEntry(db, carla, { variantId: medium.id, qty: 1, unitCents: 1000, supplier: '', note: '' }).ok).toBe(false)
    const grant = must(createGrant(db, ana, { userId: 'usr_carla', expiresAt: '2026-12-29T18:00:00-03:00' }))
    const during = { ...carla, now: '2026-12-29T13:00:00-03:00' }
    expect(canEnterStock(grant.db, during)).toBe(true)
    expect(receiveEntry(grant.db, during, { variantId: medium.id, qty: 1, unitCents: 1000, supplier: '', note: '' }).ok).toBe(true)
    const expired = { ...carla, now: '2026-12-29T19:00:00-03:00' }
    expect(canEnterStock(grant.db, expired)).toBe(false)
    expect(() => sliceCompany(db, { userId: 'usr_lia', companyId: 'emp_oficina', now })).toThrow(/Acesso negado/)
    expect(() => sliceCompany(db, { userId: 'usr_carla', companyId: 'emp_atelie', now })).toThrow(/Acesso negado/)
    expect(() => report(db, carla, { from: '2026-12-29', to: '2026-12-29' })).toThrow(/administrador/)
    const support = must(createSupport(db, ana, { companyId: 'emp_atelie', reason: 'Conferir isolamento do teste', hours: 2 }))
    const allowed = sliceCompany(support.db, { ...ana, companyId: 'emp_atelie' })
    expect(allowed.company?.name).toBe('Ateliê Litoral')
    expect(receiveEntry(support.db, { ...ana, companyId: 'emp_atelie' }, { variantId: 'nao-existe', qty: 1, unitCents: 100, supplier: '', note: '' }).ok).toBe(false)
  })

  it('painel de exemplo, ajuste e contagem divergente', () => {
    const db = demoDb(now)
    const view = dashboard(db, 'emp_oficina', recifeDay(now))
    expect(view.physical).toBe(10)
    expect(view.entries).toBe(12)
    expect(view.salesCents).toBe(9000)
    expect(view.rows.map((item) => `${item.variant.code}:${item.free}:${item.situation}`).sort()).toEqual(['CAM-PT-G:7:Normal', 'CAM-PT-M:3:Estoque baixo'])
    const entered = login(db, 'ana@oficina.demo', 'demonstracao', now)
    expect(entered.ok).toBe(true)
    const medium = db.variants.find((item) => item.code === 'CAM-PT-M')!
    const proposed = must(proposeCount(db, carla, { variantId: medium.id, countedQty: 6, reason: 'Contagem do fim do dia' }))
    const moved = must(directAdjust(proposed.db, bruno, { variantId: medium.id, countedQty: 4, reason: 'Conferência do gestor' }))
    const approved = must(approveCount(moved.db, ana, proposed.data.id))
    expect(approved.data.status).toBe('divergente')
    expect(moved.db.balances.find((item) => item.variantId === medium.id)?.physical).toBe(4)
  })

  it('contagem inicial não soma com uma entrada já feita', () => {
    const { db, medium } = stocked()
    const blocked = openingCount(db, ana, { variantId: medium.id, countedQty: 5 })
    expect(blocked.ok).toBe(false)
  })
})
