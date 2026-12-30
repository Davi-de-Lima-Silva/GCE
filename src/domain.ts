import type {
  Attempt,
  Balance,
  CodeRow,
  Ctx,
  Db,
  LineError,
  Membership,
  Movement,
  OrderStage,
  Out,
  Payment,
  PieceCondition,
  Sale,
  SaleLine,
  Variant,
} from './types'
import { DomainError } from './errors'

export function recifeDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Recife',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))
}

export function addDays(day: string, amount: number): string {
  const [year, month, date] = day.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, date))
  next.setUTCDate(next.getUTCDate() + amount)
  return next.toISOString().slice(0, 10)
}

export function normCode(code: string): string {
  return code.trim().toLocaleLowerCase('pt-BR')
}

export function freeOf(balance: Pick<Balance, 'physical' | 'reserved'>): number {
  return balance.physical - balance.reserved
}

export function comboKey(attrs: Record<string, string>): string {
  return Object.keys(attrs)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((key) => `${key.trim().toLocaleLowerCase('pt-BR')}=${attrs[key].trim().toLocaleLowerCase('pt-BR')}`)
    .join('|')
}

export function attrLabel(attrs: Record<string, string>): string {
  const values = Object.values(attrs)
  return values.length ? values.join(', ') : 'Padrão'
}

export function situationOf(minimum: number | null, free: number): 'Esgotado' | 'Estoque baixo' | 'Normal' {
  if (free <= 0) return 'Esgotado'
  if (minimum != null && free <= minimum) return 'Estoque baixo'
  return 'Normal'
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

function nid(db: Db, prefix: string): string {
  db.seq += 1
  return `${prefix}_${db.seq}`
}

function command<T>(db: Db, fn: (draft: Db) => T): Out<T> {
  const draft = clone(db)
  try {
    return { ok: true, data: fn(draft), db: draft }
  } catch (error) {
    if (error instanceof DomainError) {
      return { ok: false, error: error.message, openId: error.openId, lines: error.lines, db: error.persist ? draft : undefined }
    }
    throw error
  }
}

function userById(db: Db, id: string) {
  const user = db.users.find((item) => item.id === id)
  if (!user) throw new DomainError('Usuário não encontrado.')
  return user
}

function companyById(db: Db, id: string) {
  const company = db.companies.find((item) => item.id === id)
  if (!company) throw new DomainError('Empresa não encontrada.')
  return company
}

export function membershipOf(db: Db, userId: string, companyId: string): Membership | undefined {
  return db.memberships.find((item) => item.userId === userId && item.companyId === companyId && item.active)
}

function supportOf(db: Db, ctx: Ctx) {
  return db.support.find((item) => item.actorId === ctx.userId && item.companyId === ctx.companyId && item.expiresAt > ctx.now)
}

function requireRead(db: Db, ctx: Ctx) {
  const user = userById(db, ctx.userId)
  if (!user.active) throw new DomainError('Sua conta está desativada. O nome permanece nos lançamentos anteriores.')
  companyById(db, ctx.companyId)
  const member = membershipOf(db, ctx.userId, ctx.companyId)
  const support = supportOf(db, ctx)
  if (!member && !support) throw new DomainError('Acesso negado a esta empresa.')
  return { user, member, support }
}

function requireOperate(db: Db, ctx: Ctx) {
  const access = requireRead(db, ctx)
  if (!access.member) throw new DomainError('O acesso de suporte permite consulta, não novas operações.')
  if (companyById(db, ctx.companyId).suspended) {
    throw new DomainError('Empresa suspensa. A consulta e a exportação continuam disponíveis.')
  }
  return access
}

function isAdmin(db: Db, ctx: Ctx): boolean {
  return membershipOf(db, ctx.userId, ctx.companyId)?.role === 'administrador'
}

export function canEnterStock(db: Db, ctx: Ctx): boolean {
  if (!membershipOf(db, ctx.userId, ctx.companyId)) return false
  if (isAdmin(db, ctx)) return true
  return db.grants.some(
    (grant) =>
      grant.companyId === ctx.companyId &&
      grant.userId === ctx.userId &&
      grant.kind === 'entrada' &&
      !grant.revokedAt &&
      grant.startsAt <= ctx.now &&
      grant.expiresAt > ctx.now,
  )
}

function requireAdmin(db: Db, ctx: Ctx) {
  const access = requireOperate(db, ctx)
  if (access.member?.role !== 'administrador') throw new DomainError('Esta ação é do administrador.')
  return access
}

function requireStock(db: Db, ctx: Ctx) {
  requireOperate(db, ctx)
  if (!canEnterStock(db, ctx)) throw new DomainError('Você não tem autorização para entrada, contagem ou cadastro.')
}

function requireMoney(db: Db, ctx: Ctx) {
  requireRead(db, ctx)
  if (!isAdmin(db, ctx)) throw new DomainError('Valores e relatórios ficam com o administrador.')
}

function locationOf(db: Db, companyId: string) {
  const location = db.locations.find((item) => item.companyId === companyId)
  if (!location) throw new DomainError('Nenhum local de armazenamento configurado.')
  return location
}

function productOf(db: Db, id: string) {
  const product = db.products.find((item) => item.id === id)
  if (!product) throw new DomainError('Produto não encontrado.')
  return product
}

function variantOf(db: Db, companyId: string, id: string) {
  const variant = db.variants.find((item) => item.id === id && item.companyId === companyId)
  if (!variant) throw new DomainError('Variação não encontrada nesta empresa.')
  return variant
}

function ensureBalance(db: Db, companyId: string, locationId: string, variantId: string): Balance {
  let balance = db.balances.find((item) => item.companyId === companyId && item.locationId === locationId && item.variantId === variantId)
  if (!balance) {
    balance = { companyId, locationId, variantId, physical: 0, reserved: 0, quarantine: 0, openingRecorded: false }
    db.balances.push(balance)
  }
  return balance
}

export function balanceOf(db: Db, companyId: string, variantId: string): Balance {
  const location = locationOf(db, companyId)
  return ensureBalance(db, companyId, location.id, variantId)
}

function applyMove(
  db: Db,
  ctx: Ctx,
  input: {
    variantId: string
    type: Movement['type']
    physicalDelta: number
    reservedDelta: number
    quarantineDelta: number
    origin: string
    reason: string
    supplier?: string
    unitCents?: number | null
    costPending?: boolean
  },
): string {
  const location = locationOf(db, ctx.companyId)
  const balance = ensureBalance(db, ctx.companyId, location.id, input.variantId)
  const nextPhysical = balance.physical + input.physicalDelta
  const nextReserved = balance.reserved + input.reservedDelta
  const nextQuarantine = balance.quarantine + input.quarantineDelta
  if (nextPhysical < 0 || nextReserved < 0 || nextQuarantine < 0) throw new DomainError('Saldo insuficiente.')
  if (nextReserved > nextPhysical) throw new DomainError('As reservas ficariam acima do estoque físico. Resolva a pendência primeiro.')
  const id = nid(db, 'mov')
  db.movements.push({
    id,
    companyId: ctx.companyId,
    locationId: location.id,
    variantId: input.variantId,
    type: input.type,
    physicalDelta: input.physicalDelta,
    reservedDelta: input.reservedDelta,
    quarantineDelta: input.quarantineDelta,
    beforePhysical: balance.physical,
    afterPhysical: nextPhysical,
    beforeReserved: balance.reserved,
    afterReserved: nextReserved,
    authorId: ctx.userId,
    at: ctx.now,
    origin: input.origin,
    reason: input.reason,
    supplier: input.supplier,
    unitCents: input.unitCents,
    costPending: input.costPending,
  })
  balance.physical = nextPhysical
  balance.reserved = nextReserved
  balance.quarantine = nextQuarantine
  return id
}

function audit(db: Db, ctx: Ctx | { userId: string; companyId: string | null; now: string }, action: string, detail: string) {
  db.audits.push({
    id: nid(db, 'aud'),
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action,
    at: ctx.now,
    detail,
  })
}

function findCode(db: Db, companyId: string, code: string): CodeRow | undefined {
  const normalized = normCode(code)
  return db.codes.find((item) => item.companyId === companyId && item.normalized === normalized)
}

function ownerMessage(db: Db, row: CodeRow): { message: string; openId: string } {
  if (row.target === 'variacao') {
    const variant = db.variants.find((item) => item.id === row.targetId)
    const product = variant ? db.products.find((item) => item.id === variant.productId) : undefined
    const attrs = variant ? attrLabel(variant.attrs) : 'variação'
    return {
      message: `${row.display} já pertence a ${product?.name ?? 'um produto'}, ${attrs}. Abra o cadastro ou escolha outro código.`,
      openId: product?.id ?? row.targetId,
    }
  }
  const product = db.products.find((item) => item.id === row.targetId)
  return {
    message: `${row.display} já pertence a ${product?.name ?? 'um produto'}. Abra o cadastro ou escolha outro código.`,
    openId: row.targetId,
  }
}

function registerCode(db: Db, companyId: string, code: string, target: CodeRow['target'], targetId: string) {
  const display = code.trim()
  if (!display) throw new DomainError('Informe o código.')
  const existing = findCode(db, companyId, display)
  if (existing) {
    const owned = ownerMessage(db, existing)
    throw new DomainError(owned.message, { openId: owned.openId })
  }
  db.codes.push({ companyId, normalized: normCode(display), display, target, targetId })
}

function assertSellable(db: Db, variant: Variant) {
  const product = productOf(db, variant.productId)
  if (!product.active || !variant.active) throw new DomainError('Produto inativo não pode ser vendido nem reservado.')
  return product
}

function recentAttempts(db: Db, email: string, now: string, kind: Attempt['kind']) {
  const limit = new Date(now).getTime() - 15 * 60 * 1000
  return db.attempts.filter((item) => item.kind === kind && item.failed && item.email === email && new Date(item.at).getTime() >= limit)
}

export function login(db: Db, email: string, password: string, now: string): Out<{ userId: string; companyId: string }> {
  const draft = clone(db)
  const normalized = email.trim().toLocaleLowerCase('pt-BR')
  try {
    if (recentAttempts(draft, normalized, now, 'login').length >= 8) {
      throw new DomainError('Muitas tentativas. Aguarde alguns minutos.', { persist: true })
    }
    const user = draft.users.find((item) => item.email === normalized)
    if (!user || user.password !== password) {
      draft.attempts.push({ email: normalized, at: now, kind: 'login', failed: true })
      throw new DomainError('E-mail ou senha incorretos.', { persist: true })
    }
    if (!user.active) throw new DomainError('Sua conta está desativada. O nome permanece nos lançamentos anteriores.')
    const links = draft.memberships.filter((item) => item.userId === user.id && item.active)
    if (!links.length) throw new DomainError('Nenhuma empresa vinculada a esta conta.')
    const preferred = links.find((item) => !draft.companies.find((company) => company.id === item.companyId)?.fictional) ?? links[0]
    draft.audits.push({
      id: nid(draft, 'aud'),
      companyId: preferred.companyId,
      actorId: user.id,
      action: 'login',
      at: now,
      detail: 'Entrada na conta',
    })
    draft.attempts.push({ email: normalized, at: now, kind: 'login', failed: false })
    return { ok: true, data: { userId: user.id, companyId: preferred.companyId }, db: draft }
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, error: error.message, db: error.persist ? draft : undefined }
    throw error
  }
}

export interface AttributeInput {
  name: string
  values: string[]
  separates: boolean
}

export interface VariantInput {
  attrs: Record<string, string>
  code: string
  barcode?: string
  minimum?: number | null
}

export interface ProductInput {
  name: string
  categoryName: string
  model: string
  code: string
  description: string
  photo?: string
  attributes: AttributeInput[]
  variants: VariantInput[]
}

export function addCategory(db:Db,ctx:Ctx,text:string){
 return command(db,draft=>{
 requireAdmin(draft,ctx)
 const name=text.trim().replace(/\s+/g,' ')
 if(!name||name.length>80)throw new DomainError('Informe uma categoria de até 80 caracteres.')
 const old=draft.categories.find(x=>x.companyId===ctx.companyId&&x.name.trim().localeCompare(name,'pt-BR',{sensitivity:'accent'})===0)
 if(old)return old.name
 const id=nid(draft,'cat')
 draft.categories.push({id,companyId:ctx.companyId,name})
 audit(draft,ctx,'categoria',name)
 return name
 })
}
export function createProduct(db: Db, ctx: Ctx, input: ProductInput): Out<{ productId: string; variants: { id: string; code: string }[] }> {
  return command(db, (draft) => {
    requireStock(draft, ctx)
    const name = input.name.trim()
    if (!name) throw new DomainError('Informe o nome do produto.')
    const categoryName = input.categoryName.trim()
    if (!categoryName) throw new DomainError('Informe a categoria.')
    if (input.photo && input.photo.length > 1_800_000) throw new DomainError('A foto excede o tamanho aceito.')
    let category = draft.categories.find(
      (item) => item.companyId === ctx.companyId && item.name.trim().toLocaleLowerCase('pt-BR') === categoryName.toLocaleLowerCase('pt-BR'),
    )
    if (!category) {
      category = { id: nid(draft, 'cat'), companyId: ctx.companyId, name: categoryName }
      draft.categories.push(category)
    }
    const attributes = input.attributes.map((attribute) => {
      const attributeName = attribute.name.trim()
      if (!attributeName) throw new DomainError('Informe o nome da característica.')
      const values = attribute.values.map((value) => value.trim()).filter(Boolean)
      if (attribute.separates && values.length === 0) throw new DomainError(`Informe os valores de ${attributeName}.`)
      return { id: nid(draft, 'atr'), name: attributeName, values, separates: attribute.separates }
    })
    const productCode = input.code.trim() || `PRD-${draft.seq + 1}`
    const variants = input.variants.length
      ? input.variants
      : attributes.some((item) => item.separates)
        ? []
        : [{ attrs: {}, code: `${productCode}-PAD`, minimum: null, barcode: '' }]
    if (!variants.length) throw new DomainError('Revise as combinações antes de salvar.')
    const seen = new Set<string>()
    for (const variant of variants) {
      const key = comboKey(variant.attrs)
      if (seen.has(key)) throw new DomainError('Há combinações repetidas na revisão.')
      seen.add(key)
      if (normCode(variant.code) === normCode(productCode)) {
        throw new DomainError('O código do produto e o da variação precisam ser diferentes.')
      }
    }
    const productId = nid(draft, 'prd')
    registerCode(draft, ctx.companyId, productCode, 'produto', productId)
    const created: { id: string; code: string }[] = []
    const storedVariants: Variant[] = []
    for (const variant of variants) {
      const id = nid(draft, 'var')
      registerCode(draft, ctx.companyId, variant.code, 'variacao', id)
      const sameCombo = storedVariants.some((item) => comboKey(item.attrs) === comboKey(variant.attrs))
      if (sameCombo) throw new DomainError('Esta combinação já existe com outro código.')
      storedVariants.push({
        id,
        companyId: ctx.companyId,
        productId,
        code: variant.code.trim(),
        barcode: (variant.barcode ?? '').trim(),
        attrs: variant.attrs,
        active: true,
        minimum: variant.minimum ?? null,
        referenceCostCents: null,
      })
      created.push({ id, code: variant.code.trim() })
    }
    const existingCombo = draft.variants.find(
      (item) => item.companyId === ctx.companyId && item.productId === productId && storedVariants.some((next) => comboKey(next.attrs) === comboKey(item.attrs)),
    )
    if (existingCombo) throw new DomainError('Esta combinação já existe com outro código.')
    draft.products.push({
      id: productId,
      companyId: ctx.companyId,
      categoryId: category.id,
      name,
      model: input.model.trim(),
      code: productCode,
      description: input.description.trim(),
      active: true,
      photo: input.photo,
      attributes,
    })
    draft.variants.push(...storedVariants)
    audit(draft, ctx, 'produto', `Cadastrou ${name}`)
    return { productId, variants: created }
  })
}

export function updateProduct(
  db: Db,
  ctx: Ctx,
  input: { productId: string; name: string; model: string; description: string; categoryName: string; active: boolean },
): Out<{ warning?: string }> {
  return command(db, (draft) => {
    requireStock(draft, ctx)
    const product = productOf(draft, input.productId)
    if (product.companyId !== ctx.companyId) throw new DomainError('Acesso negado a esta empresa.')
    const name = input.name.trim()
    if (!name) throw new DomainError('Informe o nome do produto.')
    product.name = name
    product.model = input.model.trim()
    product.description = input.description.trim()
    const categoryName = input.categoryName.trim()
    let category = draft.categories.find(
      (item) => item.companyId === ctx.companyId && item.name.toLocaleLowerCase('pt-BR') === categoryName.toLocaleLowerCase('pt-BR'),
    )
    if (!category) {
      category = { id: nid(draft, 'cat'), companyId: ctx.companyId, name: categoryName }
      draft.categories.push(category)
    }
    product.categoryId = category.id
    product.active = input.active
    let warning: string | undefined
    if (!input.active) {
      const variants = draft.variants.filter((item) => item.productId === product.id)
      const pending = variants.some((variant) => {
        const balance = ensureBalance(draft, ctx.companyId, locationOf(draft, ctx.companyId).id, variant.id)
        return balance.physical > 0 || balance.reserved > 0
      })
      if (pending) warning = 'Item inativo. Ainda há estoque ou reservas a tratar. Novas vendas estão bloqueadas.'
    }
    return { warning }
  })
}

export function setProductPhoto(db: Db, ctx: Ctx, input: { productId: string; photo: string | null }): Out<{ saved: boolean }> {
  return command(db, (draft) => {
    requireStock(draft, ctx)
    const product = productOf(draft, input.productId)
    if (product.companyId !== ctx.companyId) throw new DomainError('Acesso negado a esta empresa.')
    if (input.photo && input.photo.length > 1_800_000) throw new DomainError('A foto excede o tamanho aceito. O restante do cadastro foi mantido.')
    product.photo = input.photo || undefined
    return { saved: true }
  })
}

export function setMinimum(db: Db, ctx: Ctx, input: { variantId: string; minimum: number | null }): Out<{ ok: true }> {
  return command(db, (draft) => {
    requireStock(draft, ctx)
    const variant = variantOf(draft, ctx.companyId, input.variantId)
    if (input.minimum != null && (!Number.isInteger(input.minimum) || input.minimum < 0)) {
      throw new DomainError('O mínimo precisa ser um inteiro zero ou maior.')
    }
    variant.minimum = input.minimum
    return { ok: true as const }
  })
}

export function receiveEntry(
  db: Db,
  ctx: Ctx,
  input: { variantId: string; qty: number; unitCents: number | null; supplier: string; note: string },
): Out<{ physical: number; totalCents: number | null }> {
  return command(db, (draft) => {
    requireStock(draft, ctx)
    if (!Number.isInteger(input.qty) || input.qty <= 0) throw new DomainError('Quantidade deve ser um inteiro positivo.')
    if (input.unitCents != null && (!Number.isInteger(input.unitCents) || input.unitCents < 0)) {
      throw new DomainError('Informe o custo unitário ou marque que ele é desconhecido.')
    }
    const variant = variantOf(draft, ctx.companyId, input.variantId)
    assertSellable(draft, variant)
    const movementId = applyMove(draft, ctx, {
      variantId: variant.id,
      type: 'entrada',
      physicalDelta: input.qty,
      reservedDelta: 0,
      quarantineDelta: 0,
      origin: 'entrada',
      reason: input.note.trim() || 'Recebimento de compra',
      supplier: input.supplier.trim(),
      unitCents: input.unitCents,
      costPending: input.unitCents == null,
    })
    draft.purchases.push({
      id: nid(draft, 'cpa'),
      companyId: ctx.companyId,
      variantId: variant.id,
      qty: input.qty,
      unitCents: input.unitCents,
      pendingCost: input.unitCents == null,
      supplier: input.supplier.trim(),
      note: input.note.trim(),
      authorId: ctx.userId,
      at: ctx.now,
      movementId,
    })
    const balance = balanceOf(draft, ctx.companyId, variant.id)
    return { physical: balance.physical, totalCents: input.unitCents == null ? null : input.unitCents * input.qty }
  })
}

export function openingCount(db: Db, ctx: Ctx, input: { variantId: string; countedQty: number }): Out<{ physical: number }> {
  return command(db, (draft) => {
    requireStock(draft, ctx)
    if (!Number.isInteger(input.countedQty) || input.countedQty < 0) throw new DomainError('Informe a quantidade contada. Vazio não é zero.')
    const variant = variantOf(draft, ctx.companyId, input.variantId)
    const balance = balanceOf(draft, ctx.companyId, variant.id)
    if (balance.openingRecorded) throw new DomainError('Contagem inicial já registrada para esta variação e local.')
    if (draft.movements.some((item) => item.companyId === ctx.companyId && item.variantId === variant.id)) {
      throw new DomainError('Já existem movimentações para esta variação. Não carregue contagem e compra do mesmo lote.')
    }
    applyMove(draft, ctx, {
      variantId: variant.id,
      type: 'contagem_inicial',
      physicalDelta: input.countedQty - balance.physical,
      reservedDelta: 0,
      quarantineDelta: 0,
      origin: 'contagem_inicial',
      reason: 'Abertura do estoque',
    })
    balanceOf(draft, ctx.companyId, variant.id).openingRecorded = true
    return { physical: input.countedQty }
  })
}

export function proposeCount(db: Db, ctx: Ctx, input: { variantId: string; countedQty: number; reason: string }): Out<{ id: string }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    if (!input.reason.trim()) throw new DomainError('Informe o motivo.')
    if (!Number.isInteger(input.countedQty) || input.countedQty < 0) throw new DomainError('Informe a quantidade contada. Vazio não é zero.')
    const variant = variantOf(draft, ctx.companyId, input.variantId)
    const balance = balanceOf(draft, ctx.companyId, variant.id)
    const id = nid(draft, 'cnt')
    draft.counts.push({
      id,
      companyId: ctx.companyId,
      variantId: variant.id,
      locationId: locationOf(draft, ctx.companyId).id,
      systemQty: balance.physical,
      countedQty: input.countedQty,
      reason: input.reason.trim(),
      authorId: ctx.userId,
      at: ctx.now,
      status: 'pendente',
    })
    return { id }
  })
}

export function approveCount(db: Db, ctx: Ctx, countId: string): Out<{ status: 'aprovada' | 'divergente'; physical?: number }> {
  return command(db, (draft) => {
    requireAdmin(draft, ctx)
    const proposal = draft.counts.find((item) => item.id === countId && item.companyId === ctx.companyId)
    if (!proposal) throw new DomainError('Contagem não encontrada.')
    if (proposal.status !== 'pendente') throw new DomainError('Esta contagem já foi concluída.')
    const balance = balanceOf(draft, ctx.companyId, proposal.variantId)
    if (balance.physical !== proposal.systemQty) {
      proposal.status = 'divergente'
      proposal.note = 'O saldo mudou desde a contagem. Faça nova conferência.'
      proposal.resolverId = ctx.userId
      proposal.resolvedAt = ctx.now
      return { status: 'divergente' as const }
    }
    const delta = proposal.countedQty - balance.physical
    if (balance.physical + delta < balance.reserved) {
      throw new DomainError('O saldo ficaria abaixo das reservas. Resolva a pendência primeiro.')
    }
    if (delta !== 0) {
      applyMove(draft, ctx, {
        variantId: proposal.variantId,
        type: 'ajuste',
        physicalDelta: delta,
        reservedDelta: 0,
        quarantineDelta: 0,
        origin: proposal.id,
        reason: proposal.reason,
      })
    }
    proposal.status = 'aprovada'
    proposal.resolverId = ctx.userId
    proposal.resolvedAt = ctx.now
    return { status: 'aprovada' as const, physical: balanceOf(draft, ctx.companyId, proposal.variantId).physical }
  })
}

export function directAdjust(db: Db, ctx: Ctx, input: { variantId: string; countedQty: number; reason: string }): Out<{ physical: number }> {
  return command(db, (draft) => {
    requireAdmin(draft, ctx)
    if (!input.reason.trim()) throw new DomainError('Informe o motivo.')
    if (!Number.isInteger(input.countedQty) || input.countedQty < 0) throw new DomainError('Informe a quantidade contada. Vazio não é zero.')
    const variant = variantOf(draft, ctx.companyId, input.variantId)
    const balance = balanceOf(draft, ctx.companyId, variant.id)
    const delta = input.countedQty - balance.physical
    if (delta === 0) throw new DomainError('A quantidade contada é igual ao saldo. Nada a ajustar.')
    if (balance.physical + delta < balance.reserved) throw new DomainError('O saldo ficaria abaixo das reservas. Resolva a pendência primeiro.')
    applyMove(draft, ctx, {
      variantId: variant.id,
      type: 'ajuste',
      physicalDelta: delta,
      reservedDelta: 0,
      quarantineDelta: 0,
      origin: 'ajuste_direto',
      reason: input.reason.trim(),
    })
    return { physical: balanceOf(draft, ctx.companyId, variant.id).physical }
  })
}

function payloadHash(value: unknown): string {
  const text = JSON.stringify(value)
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}

function groupLines(lines: { variantId: string; qty: number; totalCents: number }[]) {
  if (!lines.length) throw new DomainError('Inclua ao menos uma variação.')
  const map = new Map<string, { qty: number; totalCents: number }>()
  for (const line of lines) {
    if (!Number.isInteger(line.qty) || line.qty <= 0) throw new DomainError('Quantidade deve ser um inteiro positivo.')
    if (!Number.isInteger(line.totalCents) || line.totalCents < 0) throw new DomainError('Informe o valor final da linha.')
    const current = map.get(line.variantId) ?? { qty: 0, totalCents: 0 }
    current.qty += line.qty
    current.totalCents += line.totalCents
    map.set(line.variantId, current)
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
}

import {clean,invalid,type Fields} from './cadastro'
function customer(db:Db,ctx:Ctx,data?:Fields){
 if(!data||!Object.values(data).some(v=>v?.trim()))return undefined
 const f:Fields=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.trim()]))
 if(!f.name)throw new DomainError('Informe o nome do cliente.')
 const error=invalid(f)
 if(error)throw new DomainError(error)
 const list=db.customers??=[]
 const company=list.filter(p=>p.companyId===ctx.companyId)
 const doc=clean(f.doc)
 const old=company.find(p=>p.id===f.id)
 if(f.id&&!old)throw new DomainError('Cliente indisponível nesta empresa.')
 const same=doc&&company.find(p=>p.doc===doc)
 if(same&&same.id!==f.id)throw new DomainError('Documento já cadastrado. Selecione o cliente existente.')
 const names=company.filter(p=>p.name.toLowerCase()===f.name.toLowerCase())
 if(!old&&!doc&&names.length)throw new DomainError('Escolha o cliente na lista ou acrescente um sobrenome para diferenciar nomes iguais.')
 const id=old?.id||nid(db,'cli')
 const item={...f,doc,id,companyId:ctx.companyId}
 if(old)Object.assign(old,item);else list.push(item)
 return id
}
export function saveCustomer(db:Db,ctx:Ctx,data:Fields){
 return command(db,draft=>{requireAdmin(draft,ctx);const id=customer(draft,ctx,data);if(!id)throw new DomainError('Preencha o nome.');audit(draft,ctx,'cliente',id);return id})
}
function writeSale(
  db: Db,
  ctx: Ctx,
  input: {
    lines: { variantId: string; qty: number; totalCents: number }[]
    reference: string
    payment: Payment
    idempotencyKey: string
    customerId?:string
    mode: 'venda' | 'entrega'
    orderId?: string
    reservedQty?: number
  },
): { sale: Sale; replayed: boolean } {
  const key = input.idempotencyKey.trim()
  if (!key) throw new DomainError('A operação precisa de um identificador único.')
  const grouped = groupLines(input.lines)
  const hash = payloadHash({ lines: grouped, reference: input.reference.trim(), payment: input.payment, mode: input.mode, orderId: input.orderId ?? null })
  const previous = db.idempotency.find((item) => item.companyId === ctx.companyId && item.key === key)
  if (previous) {
    if (previous.hash !== hash) throw new DomainError('Esta chave já foi usada com outro conteúdo. Consulte o histórico antes de reenviar.')
    const sale = db.sales.find((item) => item.id === previous.saleId)
    if (!sale) throw new DomainError('A venda anterior não foi encontrada.')
    return { sale, replayed: true }
  }
  for (const [variantId, line] of grouped) {
    const variant = variantOf(db, ctx.companyId, variantId)
    assertSellable(db, variant)
    const balance = balanceOf(db, ctx.companyId, variantId)
    if (input.mode === 'venda' && freeOf(balance) < line.qty) {
      throw new DomainError(`Saldo livre insuficiente para ${variant.code}. Há ${freeOf(balance)} livres.`)
    }
    if (input.mode === 'entrega' && (balance.reserved < line.qty || balance.physical < line.qty)) {
      throw new DomainError(`A reserva de ${variant.code} não cobre esta entrega.`)
    }
  }
  const saleId = nid(db, 'vnd')
  const number = `V-${1000 + db.sales.filter((item) => item.companyId === ctx.companyId).length + 1}`
  const lines: SaleLine[] = grouped.map(([variantId, line]) => ({
    id: nid(db, 'lin'),
    variantId,
    qty: line.qty,
    totalCents: line.totalCents,
    returnedQty: 0,
    refundDueCents: 0,
    refundPaidCents: 0,
  }))
  const sale: Sale = {
    customerId:input.customerId,
    id: saleId,
    companyId: ctx.companyId,
    number,
    status: 'valida',
    lines,
    totalCents: lines.reduce((sum, line) => sum + line.totalCents, 0),
    reference: input.reference.trim(),
    payment: input.payment,
    authorId: ctx.userId,
    at: ctx.now,
    originOrderId: input.orderId,
  }
  for (const line of lines) {
    applyMove(db, ctx, {
      variantId: line.variantId,
      type: input.mode === 'venda' ? 'venda' : 'entrega',
      physicalDelta: -line.qty,
      reservedDelta: input.mode === 'entrega' ? -line.qty : 0,
      quarantineDelta: 0,
      origin: sale.number,
      reason: input.reference.trim() || (input.mode === 'venda' ? 'Venda direta' : 'Entrega de encomenda'),
    })
  }
  db.sales.push(sale)
  db.idempotency.push({ companyId: ctx.companyId, key, hash, saleId })
  return { sale, replayed: false }
}

export function createSale(
  db: Db,
  ctx: Ctx,
  input: { customer?:Fields; lines: { variantId: string; qty: number; totalCents: number }[]; reference: string; payment: Payment; idempotencyKey: string },
): Out<{ sale: Sale; replayed: boolean }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    const sale=writeSale(draft,ctx,{...input,mode:'venda'})
 if(!sale.replayed){
 if(input.customer?.id){
 const chosen=draft.customers?.find(p=>p.companyId===ctx.companyId&&p.id===input.customer?.id)
 if(!chosen)throw new DomainError('Cliente não encontrado.')
 sale.sale.customerId=chosen.id
 }else sale.sale.customerId=customer(draft,ctx,input.customer)
 }
 return sale
  })
}

export function correctSale(
  db: Db,
  ctx: Ctx,
  input: { saleId: string; reason: string; lines: { lineId: string; qty: number; totalCents: number }[] },
): Out<{ totalCents: number }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    if (!input.reason.trim()) throw new DomainError('Informe o motivo.')
    const sale = draft.sales.find((item) => item.id === input.saleId && item.companyId === ctx.companyId)
    if (!sale) throw new DomainError('Venda não encontrada.')
    if (sale.status !== 'valida') throw new DomainError('Esta venda está cancelada.')
    const actor = membershipOf(draft, ctx.userId, ctx.companyId)
    if (actor?.role !== 'administrador' && sale.authorId !== ctx.userId) {
      throw new DomainError('Você só pode corrigir as próprias vendas. Os demais casos seguem ao gestor.')
    }
    const before = sale.lines.map((line) => ({ qty: line.qty, totalCents: line.totalCents, variantId: line.variantId }))
    for (const change of input.lines) {
      const line = sale.lines.find((item) => item.id === change.lineId)
      if (!line) throw new DomainError('Linha da venda não encontrada.')
      if (!Number.isInteger(change.qty) || change.qty < 0) throw new DomainError('Quantidade inválida na correção.')
      if (!Number.isInteger(change.totalCents) || change.totalCents < 0) throw new DomainError('Valor inválido na correção.')
      if (change.qty < line.qty - (line.qty - 0) && change.qty < 0) throw new DomainError('Quantidade inválida na correção.')
      const delta = change.qty - line.qty
      if (delta > 0) {
        const variant = variantOf(draft, ctx.companyId, line.variantId)
        const balance = balanceOf(draft, ctx.companyId, line.variantId)
        if (freeOf(balance) < delta) throw new DomainError(`Saldo livre insuficiente para ${variant.code}. Há ${freeOf(balance)} livres.`)
        applyMove(draft, ctx, {
          variantId: line.variantId,
          type: 'correcao',
          physicalDelta: -delta,
          reservedDelta: 0,
          quarantineDelta: 0,
          origin: sale.number,
          reason: input.reason.trim(),
        })
      } else if (delta < 0) {
        applyMove(draft, ctx, {
          variantId: line.variantId,
          type: 'correcao',
          physicalDelta: -delta,
          reservedDelta: 0,
          quarantineDelta: 0,
          origin: sale.number,
          reason: input.reason.trim(),
        })
      }
      line.qty = change.qty
      line.totalCents = change.totalCents
    }
    sale.totalCents = sale.lines.reduce((sum, line) => sum + line.totalCents, 0)
    draft.corrections.push({
      id: nid(draft, 'cor'),
      companyId: ctx.companyId,
      saleId: sale.id,
      reason: input.reason.trim(),
      authorId: ctx.userId,
      at: ctx.now,
      before,
      after: sale.lines.map((line) => ({ qty: line.qty, totalCents: line.totalCents, variantId: line.variantId })),
    })
    return { totalCents: sale.totalCents }
  })
}

export function cancelSale(db: Db, ctx: Ctx, input: { saleId: string; reason: string }): Out<{ physicalHint: string }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    if (!input.reason.trim()) throw new DomainError('Informe o motivo.')
    const sale = draft.sales.find((item) => item.id === input.saleId && item.companyId === ctx.companyId)
    if (!sale) throw new DomainError('Venda não encontrada.')
    if (sale.status === 'cancelada') throw new DomainError('Esta venda já foi cancelada.')
    if (draft.returns.some((item) => item.saleId === sale.id) || draft.exchanges.some((item) => item.saleId === sale.id)) {
      throw new DomainError('Esta venda já teve devolução ou troca. Use esses fluxos.')
    }
    const actor = membershipOf(draft, ctx.userId, ctx.companyId)
    if (actor?.role !== 'administrador' && sale.authorId !== ctx.userId) {
      throw new DomainError('Você só pode cancelar as próprias vendas. Os demais casos seguem ao gestor.')
    }
    for (const line of sale.lines) {
      if (line.qty <= 0) continue
      applyMove(draft, ctx, {
        variantId: line.variantId,
        type: 'estorno_venda',
        physicalDelta: line.qty,
        reservedDelta: 0,
        quarantineDelta: 0,
        origin: sale.number,
        reason: input.reason.trim(),
      })
    }
    sale.status = 'cancelada'
    sale.cancelReason = input.reason.trim()
    sale.cancelledAt = ctx.now
    sale.cancelledBy = ctx.userId
    if (sale.originOrderId) {
      const order = draft.orders.find((item) => item.id === sale.originOrderId)
      if (order) order.stage = 'cancelado'
    }
    return { physicalHint: 'Estoque e valor da venda foram revertidos uma única vez.' }
  })
}

export function createOrder(
  db: Db,
  ctx: Ctx,
  input: { customer?:Fields; reference: string; variantId: string; qty: number; valueCents: number },
): Out<{ id: string; free: number; physical: number }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    const reference = input.reference.trim()
    if (!reference) throw new DomainError('Informe a referência do pedido.')
    if (!Number.isInteger(input.qty) || input.qty <= 0) throw new DomainError('Quantidade deve ser um inteiro positivo.')
    if (!Number.isInteger(input.valueCents) || input.valueCents < 0) throw new DomainError('Informe o valor combinado.')
    const variant = variantOf(draft, ctx.companyId, input.variantId)
    assertSellable(draft, variant)
    const balance = balanceOf(draft, ctx.companyId, variant.id)
    if (freeOf(balance) < input.qty) throw new DomainError(`Saldo livre insuficiente para ${variant.code}. Há ${freeOf(balance)} livres.`)
    const id = nid(draft, 'ped')
    applyMove(draft, ctx, {
      variantId: variant.id,
      type: 'reserva',
      physicalDelta: 0,
      reservedDelta: input.qty,
      quarantineDelta: 0,
      origin: reference,
      reason: 'Reserva para personalização',
    })
    draft.orders.push({
      customerId:customer(draft,ctx,input.customer),
      id,
      companyId: ctx.companyId,
      reference,
      variantId: variant.id,
      qty: input.qty,
      valueCents: input.valueCents,
      stage: 'preparacao',
      authorId: ctx.userId,
      at: ctx.now,
    })
    const next = balanceOf(draft, ctx.companyId, variant.id)
    return { id, free: freeOf(next), physical: next.physical }
  })
}

export function advanceOrder(db: Db, ctx: Ctx, input: { orderId: string; stage: 'preparacao' | 'pronto' }): Out<{ stage: OrderStage }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    const order = draft.orders.find((item) => item.id === input.orderId && item.companyId === ctx.companyId)
    if (!order) throw new DomainError('Pedido não encontrado.')
    if (order.stage === 'entregue' || order.stage === 'cancelado') throw new DomainError('Este pedido já foi encerrado.')
    order.stage = input.stage
    return { stage: order.stage }
  })
}

export function deliverOrder(db: Db, ctx: Ctx, input: { orderId: string; idempotencyKey: string; payment: Payment }): Out<{ sale: Sale; replayed: boolean }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    const order = draft.orders.find((item) => item.id === input.orderId && item.companyId === ctx.companyId)
    if (!order) throw new DomainError('Pedido não encontrado.')
    if (order.stage === 'cancelado') throw new DomainError('A reserva foi cancelada.')
    if (order.saleId) {
      const sale = draft.sales.find((item) => item.id === order.saleId)
      if (!sale) throw new DomainError('A entrega anterior não foi encontrada.')
      return { sale, replayed: true }
    }
    const written = writeSale(draft, ctx, {
      lines: [{ variantId: order.variantId, qty: order.qty, totalCents: order.valueCents }],
      reference: order.reference,
      payment: input.payment,
      idempotencyKey: input.idempotencyKey,
      mode: 'entrega',
      customerId:order.customerId,
      orderId: order.id,
    })
    order.stage = 'entregue'
    order.saleId = written.sale.id
    return written
  })
}

export function cancelOrder(db: Db, ctx: Ctx, input: { orderId: string; piece: 'lisa' | 'personalizada'; reason: string }): Out<{ free: number }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    if (!input.reason.trim()) throw new DomainError('Informe o motivo.')
    const order = draft.orders.find((item) => item.id === input.orderId && item.companyId === ctx.companyId)
    if (!order) throw new DomainError('Pedido não encontrado.')
    if (order.stage === 'cancelado') throw new DomainError('Este pedido já foi cancelado.')
    if (order.stage === 'entregue') throw new DomainError('A encomenda já foi entregue. Use troca ou devolução.')
    const personalized = input.piece === 'personalizada'
    if (personalized) {
      applyMove(draft, ctx, {
        variantId: order.variantId,
        type: 'libera_reserva',
        physicalDelta: -order.qty,
        reservedDelta: -order.qty,
        quarantineDelta: order.qty,
        origin: order.reference,
        reason: input.reason.trim(),
      })
    } else {
      applyMove(draft, ctx, {
        variantId: order.variantId,
        type: 'libera_reserva',
        physicalDelta: 0,
        reservedDelta: -order.qty,
        quarantineDelta: 0,
        origin: order.reference,
        reason: input.reason.trim(),
      })
    }
    order.stage = 'cancelado'
    order.cancelClass = personalized ? input.piece : 'lisa'
    return { free: freeOf(balanceOf(draft, ctx.companyId, order.variantId)) }
  })
}

function lineValue(line: SaleLine, qty: number): number {
  const remaining = line.qty
  if (remaining <= 0) throw new DomainError('Esta linha não tem quantidade disponível.')
  return Math.round((line.totalCents / remaining) * qty)
}

export function returnItem(
  db: Db,
  ctx: Ctx,
  input: { saleId: string; lineId: string; qty: number; condition: PieceCondition },
): Out<{ refundDueCents: number; free: number; quarantine: number }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    if (!Number.isInteger(input.qty) || input.qty <= 0) throw new DomainError('Quantidade deve ser um inteiro positivo.')
    const sale = draft.sales.find((item) => item.id === input.saleId && item.companyId === ctx.companyId)
    if (!sale || sale.status !== 'valida') throw new DomainError('Venda não encontrada ou cancelada.')
    const line = sale.lines.find((item) => item.id === input.lineId)
    if (!line) throw new DomainError('Linha da venda não encontrada.')
    if (input.qty > line.qty) throw new DomainError('A devolução passa do que ainda pode ser devolvido.')
    const value = lineValue(line, input.qty)
    if (input.condition === 'apta') {
      applyMove(draft, ctx, {
        variantId: line.variantId,
        type: 'devolucao',
        physicalDelta: input.qty,
        reservedDelta: 0,
        quarantineDelta: 0,
        origin: sale.number,
        reason: 'Devolução de peça apta',
      })
    } else {
      applyMove(draft, ctx, {
        variantId: line.variantId,
        type: 'devolucao',
        physicalDelta: 0,
        reservedDelta: 0,
        quarantineDelta: input.qty,
        origin: sale.number,
        reason: input.condition === 'defeito' ? 'Devolução com defeito' : 'Peça personalizada separada',
      })
    }
    line.qty -= input.qty
    line.totalCents -= value
    line.returnedQty += input.qty
    if (sale.payment === 'recebido') line.refundDueCents += value
    sale.totalCents = sale.lines.reduce((sum, item) => sum + item.totalCents, 0)
    draft.returns.push({
      id: nid(draft, 'dev'),
      companyId: ctx.companyId,
      saleId: sale.id,
      lineId: line.id,
      variantId: line.variantId,
      qty: input.qty,
      condition: input.condition,
      authorId: ctx.userId,
      at: ctx.now,
      valueCents: value,
    })
    const balance = balanceOf(draft, ctx.companyId, line.variantId)
    return { refundDueCents: line.refundDueCents, free: freeOf(balance), quarantine: balance.quarantine }
  })
}

export function exchangeItem(
  db: Db,
  ctx: Ctx,
  input: { saleId: string; lineId: string; qty: number; toVariantId: string; substituteTotalCents: number },
): Out<{ chargeCents: number; fromFree: number; toFree: number }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    if (!Number.isInteger(input.qty) || input.qty <= 0) throw new DomainError('Quantidade deve ser um inteiro positivo.')
    if (!Number.isInteger(input.substituteTotalCents) || input.substituteTotalCents < 0) throw new DomainError('Informe o valor da peça substituta.')
    const sale = draft.sales.find((item) => item.id === input.saleId && item.companyId === ctx.companyId)
    if (!sale || sale.status !== 'valida') throw new DomainError('Venda não encontrada ou cancelada.')
    const line = sale.lines.find((item) => item.id === input.lineId)
    if (!line) throw new DomainError('Linha da venda não encontrada.')
    if (line.variantId === input.toVariantId) throw new DomainError('Escolha outra variação para a troca.')
    if (input.qty > line.qty) throw new DomainError('A troca passa do que ainda pode ser trocado.')
    const target = variantOf(draft, ctx.companyId, input.toVariantId)
    assertSellable(draft, target)
    const targetBalance = balanceOf(draft, ctx.companyId, target.id)
    if (freeOf(targetBalance) < input.qty) {
      throw new DomainError('Peça substituta indisponível. Os saldos não foram alterados.')
    }
    const removed = lineValue(line, input.qty)
    const charge = input.substituteTotalCents - removed
    applyMove(draft, ctx, {
      variantId: line.variantId,
      type: 'troca_entrada',
      physicalDelta: input.qty,
      reservedDelta: 0,
      quarantineDelta: 0,
      origin: sale.number,
      reason: 'Troca — entrada da peça anterior',
    })
    applyMove(draft, ctx, {
      variantId: target.id,
      type: 'troca_saida',
      physicalDelta: -input.qty,
      reservedDelta: 0,
      quarantineDelta: 0,
      origin: sale.number,
      reason: 'Troca — saída da peça substituta',
    })
    line.qty -= input.qty
    line.totalCents -= removed
    line.returnedQty += input.qty
    let targetLine = sale.lines.find((item) => item.variantId === target.id)
    if (!targetLine) {
      targetLine = { id: nid(draft, 'lin'), variantId: target.id, qty: 0, totalCents: 0, returnedQty: 0, refundDueCents: 0, refundPaidCents: 0 }
      sale.lines.push(targetLine)
    }
    targetLine.qty += input.qty
    targetLine.totalCents += input.substituteTotalCents
    if (charge < 0 && sale.payment === 'recebido') targetLine.refundDueCents += -charge
    sale.totalCents = sale.lines.reduce((sum, item) => sum + item.totalCents, 0)
    draft.exchanges.push({
      id: nid(draft, 'trc'),
      companyId: ctx.companyId,
      saleId: sale.id,
      fromVariantId: line.variantId,
      toVariantId: target.id,
      qty: input.qty,
      chargeCents: charge,
      authorId: ctx.userId,
      at: ctx.now,
    })
    return {
      chargeCents: charge,
      fromFree: freeOf(balanceOf(draft, ctx.companyId, line.variantId)),
      toFree: freeOf(balanceOf(draft, ctx.companyId, target.id)),
    }
  })
}

export function registerRefund(db: Db, ctx: Ctx, input: { saleId: string; lineId: string; amountCents: number }): Out<{ paid: number; due: number }> {
  return command(db, (draft) => {
    requireAdmin(draft, ctx)
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new DomainError('Informe o valor efetivamente devolvido.')
    const sale = draft.sales.find((item) => item.id === input.saleId && item.companyId === ctx.companyId)
    if (!sale) throw new DomainError('Venda não encontrada.')
    const line = sale.lines.find((item) => item.id === input.lineId)
    if (!line) throw new DomainError('Linha da venda não encontrada.')
    if (line.refundPaidCents + input.amountCents > line.refundDueCents) throw new DomainError('O reembolso passa do valor devido.')
    line.refundPaidCents += input.amountCents
    draft.refunds.push({
      id: nid(draft, 'reb'),
      companyId: ctx.companyId,
      saleId: sale.id,
      lineId: line.id,
      amountCents: input.amountCents,
      authorId: ctx.userId,
      at: ctx.now,
    })
    return { paid: line.refundPaidCents, due: line.refundDueCents }
  })
}

export interface ImportRow {
  line: number
  code: string
  name: string
  model: string
  color: string
  size: string
  count: number | null
  costCents: number | null
  minimum: number | null
  empty: string[]
}

export function previewImport(db: Db, ctx: Ctx, rows: ImportRow[], fingerprint: string): { errors: LineError[]; warnings: LineError[] } {
  requireStock(db, ctx)
  const errors: LineError[] = []
  const warnings: LineError[] = []
  if (db.batches.some((item) => item.companyId === ctx.companyId && item.fingerprint === fingerprint)) {
    errors.push({ line: 0, message: 'Este arquivo já foi importado. A repetição acidental está bloqueada.' })
  }
  const seen = new Set<string>()
  for (const row of rows) {
    for (const field of row.empty) warnings.push({ line: row.line, message: `Campo vazio: ${field}.` })
    if (!row.code.trim()) {
      errors.push({ line: row.line, message: 'Código vazio.' })
      continue
    }
    const key = normCode(row.code)
    if (seen.has(key)) errors.push({ line: row.line, message: `Código ${row.code} repetido no arquivo.` })
    seen.add(key)
    const existing = findCode(db, ctx.companyId, row.code)
    if (existing?.target === 'produto') {
      errors.push({ line: row.line, message: ownerMessage(db, existing).message })
    }
    if (!existing && !row.name.trim()) errors.push({ line: row.line, message: 'Nome vazio para um código novo.' })
    if (row.count == null) warnings.push({ line: row.line, message: 'Contagem vazia não é zero e não altera o saldo.' })
  }
  return { errors, warnings }
}

export function commitImport(db: Db, ctx: Ctx, input: { fileName: string; fingerprint: string; rows: ImportRow[] }): Out<{ batchId: string; warnings: LineError[] }> {
  return command(db, (draft) => {
    const preview = previewImport(draft, ctx, input.rows, input.fingerprint)
    if (preview.errors.length) throw new DomainError('O lote não foi gravado. Corrija as linhas indicadas.', { lines: preview.errors })
    for (const row of input.rows) {
      if (!row.code.trim()) continue
      let variant = draft.variants.find((item) => item.companyId === ctx.companyId && normCode(item.code) === normCode(row.code))
      if (!variant) {
        const created = createProduct(draft, ctx, {
          name: row.name.trim(),
          categoryName: 'Importados',
          model: row.model.trim(),
          code: `IMP-${draft.seq + 1}`,
          description: 'Criado na importação de contagem.',
          attributes: [
            ...(row.color.trim() ? [{ name: 'Cor', values: [row.color.trim()], separates: true }] : []),
            ...(row.size.trim() ? [{ name: 'Tamanho', values: [row.size.trim()], separates: true }] : []),
          ],
          variants: [
            {
              code: row.code.trim(),
              minimum: row.minimum,
              attrs: {
                ...(row.color.trim() ? { Cor: row.color.trim() } : {}),
                ...(row.size.trim() ? { Tamanho: row.size.trim() } : {}),
              },
            },
          ],
        })
        if (!created.ok) throw new DomainError(`Linha ${row.line}: ${created.error}`, { lines: [{ line: row.line, message: created.error }] })
        draft.users = created.db.users
        Object.assign(draft, created.db)
        variant = draft.variants.find((item) => item.id === created.data.variants[0].id)
      }
      if (!variant) throw new DomainError(`Linha ${row.line}: variação não gerada.`)
      if (row.minimum != null) variant.minimum = row.minimum
      if (row.costCents != null) variant.referenceCostCents = row.costCents
      if (row.count != null) {
        const opened = openingCount(draft, ctx, { variantId: variant.id, countedQty: row.count })
        if (!opened.ok) throw new DomainError(`Linha ${row.line}: ${opened.error}`, { lines: [{ line: row.line, message: opened.error }] })
        Object.assign(draft, opened.db)
      }
    }
    const batchId = nid(draft, 'lot')
    draft.batches.push({
      id: batchId,
      companyId: ctx.companyId,
      fingerprint: input.fingerprint,
      fileName: input.fileName,
      at: ctx.now,
      authorId: ctx.userId,
      rows: input.rows.length,
    })
    audit(draft, ctx, 'importacao', `Lote ${batchId} · ${input.fileName}`)
    return { batchId, warnings: preview.warnings }
  })
}

export function createGrant(db: Db, ctx: Ctx, input: { userId: string; expiresAt: string }): Out<{ id: string }> {
  return command(db, (draft) => {
    const access = requireAdmin(draft, ctx)
    if (input.expiresAt <= ctx.now) throw new DomainError('A validade precisa estar no futuro.')
    const target = draft.memberships.find((item) => item.userId === input.userId && item.companyId === ctx.companyId && item.active)
    if (!target) throw new DomainError('A pessoa não pertence a esta empresa.')
    if (access.member?.scope === 'delegado' && target.role === 'administrador') {
      throw new DomainError('Um administrador delegado não concede privilégio igual ou superior ao seu.')
    }
    const id = nid(draft, 'grn')
    draft.grants.push({
      id,
      companyId: ctx.companyId,
      userId: input.userId,
      kind: 'entrada',
      startsAt: ctx.now,
      expiresAt: input.expiresAt,
      grantedBy: ctx.userId,
    })
    audit(draft, ctx, 'permissao', `Concedeu entrada temporária a ${userById(draft, input.userId).name}`)
    return { id }
  })
}

export function revokeGrant(db: Db, ctx: Ctx, grantId: string): Out<{ revoked: true }> {
  return command(db, (draft) => {
    requireAdmin(draft, ctx)
    const grant = draft.grants.find((item) => item.id === grantId && item.companyId === ctx.companyId)
    if (!grant) throw new DomainError('Autorização não encontrada.')
    if (grant.revokedAt) throw new DomainError('Esta autorização já foi revogada.')
    grant.revokedAt = ctx.now
    grant.revokedBy = ctx.userId
    audit(draft, ctx, 'permissao', `Revogou autorização ${grant.id}`)
    return { revoked: true as const }
  })
}

export function setMemberActive(db: Db, ctx: Ctx, input: { membershipId: string; active: boolean }): Out<{ active: boolean }> {
  return command(db, (draft) => {
    const access = requireAdmin(draft, ctx)
    const membership = draft.memberships.find((item) => item.id === input.membershipId && item.companyId === ctx.companyId)
    if (!membership) throw new DomainError('Vínculo não encontrado.')
    if (access.member?.scope === 'delegado' && membership.role === 'administrador') {
      throw new DomainError('Um administrador delegado não altera outro administrador.')
    }
    if (!input.active && membership.role === 'administrador') {
      const remaining = draft.memberships.filter((item) => item.companyId === ctx.companyId && item.active && item.role === 'administrador' && item.id !== membership.id)
      if (!remaining.length) throw new DomainError('Proteja o último administrador ativo.')
    }
    membership.active = input.active
    audit(draft, ctx, 'acesso', `${input.active ? 'Reativou' : 'Encerrou'} o acesso de ${userById(draft, membership.userId).name}`)
    return { active: membership.active }
  })
}

export function requestRecovery(db: Db, email: string, now: string): { message: string; db: Db } {
  const draft = clone(db)
  const message = 'Se o e-mail estiver cadastrado, um administrador da empresa poderá aprovar um link temporário.'
  const normalized = email.trim().toLocaleLowerCase('pt-BR')
  if (recentAttempts(draft, normalized, now, 'recuperacao').length >= 5) return { message, db: draft }
  draft.attempts.push({ email: normalized, at: now, kind: 'recuperacao', failed: false })
  const user = draft.users.find((item) => item.email === normalized && item.active)
  if (!user) return { message, db: draft }
  draft.recoveries.push({ id: nid(draft, 'rec'), email: normalized, at: now, status: 'aguardando', userId: user.id })
  return { message, db: draft }
}

export function approveRecovery(db: Db, ctx: Ctx, recoveryId: string): Out<{ token: string; expiresAt: string }> {
  return command(db, (draft) => {
    requireAdmin(draft, ctx)
    const recovery = draft.recoveries.find((item) => item.id === recoveryId)
    if (!recovery || recovery.status !== 'aguardando' || !recovery.userId) throw new DomainError('Pedido de recuperação não encontrado.')
    const sameCompany = draft.memberships.some((item) => item.userId === recovery.userId && item.companyId === ctx.companyId && item.active)
    if (!sameCompany) throw new DomainError('Acesso negado a esta empresa.')
    if (recovery.userId === ctx.userId) throw new DomainError('Peça ao outro sócio para aprovar a sua recuperação.')
    const expires = new Date(new Date(ctx.now).getTime() + 30 * 60 * 1000).toISOString()
    const token = `gce-${nid(draft, 'tok')}`
    recovery.status = 'aprovado'
    recovery.token = token
    recovery.approvedBy = ctx.userId
    recovery.expiresAt = expires
    audit(draft, ctx, 'recuperacao', 'Aprovou link temporário de senha. O token não fica neste registro.')
    const stored = draft.audits[draft.audits.length - 1]
    stored.detail = 'Aprovou recuperação de senha.'
    return { token, expiresAt: expires }
  })
}

export function completeRecovery(db: Db, token: string, password: string, now: string): Out<{ userId: string }> {
  return command(db, (draft) => {
    const recovery = draft.recoveries.find((item) => item.token === token)
    if (!recovery || recovery.status !== 'aprovado' || !recovery.expiresAt || recovery.expiresAt <= now) {
      throw new DomainError('Link inválido ou expirado.')
    }
    if (password.trim().length < 8) throw new DomainError('Use ao menos 8 caracteres.')
    const user = draft.users.find((item) => item.id === recovery.userId)
    if (!user) throw new DomainError('Usuário não encontrado.')
    user.password = password
    recovery.status = 'usado'
    recovery.token = undefined
    return { userId: user.id }
  })
}

export function updateCompany(
  db: Db,
  ctx: Ctx,
  input: { name: string; accent1: string; accent2: string; mark?: string },
): Out<{ name: string }> {
  return command(db, (draft) => {
    requireAdmin(draft, ctx)
    const company = companyById(draft, ctx.companyId)
    const name = input.name.trim()
    if (!name) throw new DomainError('Informe o nome da empresa.')
    if (!/^#[0-9A-Fa-f]{6}$/.test(input.accent1) || !/^#[0-9A-Fa-f]{6}$/.test(input.accent2)) {
      throw new DomainError('Use cores no formato #RRGGBB.')
    }
    company.name = name
    company.accent1 = input.accent1
    company.accent2 = input.accent2
    company.mark = input.mark || undefined
    return { name }
  })
}

export function createSupport(db: Db, ctx: Ctx, input: { companyId: string; reason: string; hours: number }): Out<{ id: string; expiresAt: string }> {
  return command(db, (draft) => {
    const user = userById(draft, ctx.userId)
    if (user.globalRole !== 'superadministrador') throw new DomainError('Apenas um superadministrador abre acesso de suporte.')
    if (!input.reason.trim()) throw new DomainError('Informe a justificativa.')
    if (!Number.isInteger(input.hours) || input.hours < 1 || input.hours > 24) throw new DomainError('O prazo deve ser de 1 a 24 horas.')
    companyById(draft, input.companyId)
    const expiresAt = new Date(new Date(ctx.now).getTime() + input.hours * 60 * 60 * 1000).toISOString()
    const id = nid(draft, 'sup')
    draft.support.push({ id, actorId: ctx.userId, companyId: input.companyId, reason: input.reason.trim(), expiresAt, at: ctx.now })
    audit(draft, { userId: ctx.userId, companyId: input.companyId, now: ctx.now }, 'suporte', input.reason.trim())
    return { id, expiresAt }
  })
}

export function setCompanySuspended(db: Db, ctx: Ctx, input: { companyId: string; suspended: boolean }): Out<{ suspended: boolean }> {
  return command(db, (draft) => {
    const user = userById(draft, ctx.userId)
    if (user.globalRole !== 'superadministrador') throw new DomainError('Apenas um superadministrador suspende uma empresa.')
    const company = companyById(draft, input.companyId)
    company.suspended = input.suspended
    audit(draft, { userId: ctx.userId, companyId: company.id, now: ctx.now }, 'plataforma', input.suspended ? 'Suspendeu a empresa' : 'Reativou a empresa')
    return { suspended: company.suspended }
  })
}

export function sliceCompany(db: Db, ctx: Ctx) {
  requireRead(db, ctx)
  const products = db.products.filter((item) => item.companyId === ctx.companyId).map((item) => ({ ...item }))
  return {
    company: db.companies.find((item) => item.id === ctx.companyId),
    products,
    variants: db.variants.filter((item) => item.companyId === ctx.companyId),
    movements: db.movements.filter((item) => item.companyId === ctx.companyId),
    sales: db.sales.filter((item) => item.companyId === ctx.companyId),
  }
}

export function reconstruct(db: Db, companyId: string, variantId: string) {
  const movements = db.movements.filter((item) => item.companyId === companyId && item.variantId === variantId)
  return {
    physical: movements.reduce((sum, item) => sum + item.physicalDelta, 0),
    reserved: movements.reduce((sum, item) => sum + item.reservedDelta, 0),
    quarantine: movements.reduce((sum, item) => sum + item.quarantineDelta, 0),
  }
}

export function purchaseCostCents(db: Db, companyId: string): number {
  return db.purchases.filter((item) => item.companyId === companyId && item.unitCents != null).reduce((sum, item) => sum + (item.unitCents ?? 0) * item.qty, 0)
}

export interface HistoryEvent {
  id: string
  at: string
  type: string
  summary: string
  authorId: string
  variantId?: string
  code?: string
  reference?: string
  before?: string
  after?: string
  reason: string
  origin: string
}

const MOVE_LABEL: Record<string, string> = {
  entrada: 'Entrada',
  contagem_inicial: 'Contagem inicial',
  ajuste: 'Ajuste',
  venda: 'Venda',
  estorno_venda: 'Cancelamento',
  correcao: 'Correção de quantidade',
  reserva: 'Reserva',
  libera_reserva: 'Liberação de reserva',
  entrega: 'Entrega',
  devolucao: 'Devolução',
  troca_entrada: 'Troca — entrada',
  troca_saida: 'Troca — saída',
}

export function historyOf(db: Db, companyId: string): HistoryEvent[] {
  const events: HistoryEvent[] = db.movements
    .filter((item) => item.companyId === companyId)
    .map((item) => {
      const variant = db.variants.find((entry) => entry.id === item.variantId)
      return {
        id: item.id,
        at: item.at,
        type: MOVE_LABEL[item.type] ?? item.type,
        summary: `${MOVE_LABEL[item.type] ?? item.type} · ${variant?.code ?? 'variação'} · físico ${item.physicalDelta >= 0 ? '+' : ''}${item.physicalDelta}`,
        authorId: item.authorId,
        variantId: item.variantId,
        code: variant?.code,
        reference: item.origin,
        before: `${item.beforePhysical} físicas / ${item.beforeReserved} reservadas`,
        after: `${item.afterPhysical} físicas / ${item.afterReserved} reservadas`,
        reason: item.reason,
        origin: item.origin,
      }
    })
  for (const correction of db.corrections.filter((item) => item.companyId === companyId)) {
    const sale = db.sales.find((item) => item.id === correction.saleId)
    events.push({
      id: correction.id,
      at: correction.at,
      type: 'Correção de venda',
      summary: `Correção de ${sale?.number ?? 'venda'}`,
      authorId: correction.authorId,
      reference: sale?.number,
      before: correction.before.map((line) => `${line.qty} un. / ${(line.totalCents / 100).toFixed(2)}`).join('; '),
      after: correction.after.map((line) => `${line.qty} un. / ${(line.totalCents / 100).toFixed(2)}`).join('; '),
      reason: correction.reason,
      origin: sale?.number ?? correction.saleId,
    })
  }
  for (const refund of db.refunds.filter((item) => item.companyId === companyId)) {
    const sale = db.sales.find((item) => item.id === refund.saleId)
    events.push({
      id: refund.id,
      at: refund.at,
      type: 'Reembolso',
      summary: `Reembolso de ${sale?.number ?? 'venda'}`,
      authorId: refund.authorId,
      reference: sale?.number,
      reason: 'Valor efetivamente devolvido ao registro interno',
      origin: sale?.number ?? refund.saleId,
    })
  }
  return events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

export function netSoldCents(db: Db, companyId: string, from: string, to: string): number {
  return db.sales
    .filter((sale) => sale.companyId === companyId && sale.status === 'valida' && recifeDay(sale.at) >= from && recifeDay(sale.at) <= to)
    .reduce((sum, sale) => sum + sale.totalCents, 0)
}

export function periodRange(preset: 'hoje' | '7' | '30', today: string): { from: string; to: string } {
  if (preset === 'hoje') return { from: today, to: today }
  if (preset === '7') return { from: addDays(today, -6), to: today }
  return { from: addDays(today, -29), to: today }
}

export function profile(db: Db, ctx: Ctx) {
  const user = db.users.find((item) => item.id === ctx.userId)
  const company = db.companies.find((item) => item.id === ctx.companyId)
  const member = membershipOf(db, ctx.userId, ctx.companyId)
  const support = supportOf(db, ctx)
  return {
    user,
    company,
    member,
    support,
    canRead: Boolean(user?.active && company && (member || support)),
    canOperate: Boolean(member && company && !company.suspended),
    canEnter: Boolean(member && company && !company.suspended && canEnterStock(db, ctx)),
    canMoney: member?.role === 'administrador',
    canAdmin: Boolean(member && member.role === 'administrador' && company && !company.suspended),
    isSuper: user?.globalRole === 'superadministrador',
  }
}

export function report(db: Db, ctx: Ctx, range: { from: string; to: string }) {
  requireMoney(db, ctx)
  const location = locationOf(db, ctx.companyId)
  const variants = db.variants.filter((item) => item.companyId === ctx.companyId)
  const position = variants.map((variant) => {
    const product = productOf(db, variant.productId)
    const balance = db.balances.find((item) => item.companyId === ctx.companyId && item.locationId === location.id && item.variantId === variant.id) ?? {
      companyId: ctx.companyId,
      locationId: location.id,
      variantId: variant.id,
      physical: 0,
      reserved: 0,
      quarantine: 0,
      openingRecorded: false,
    }
    return {
      variant,
      product,
      balance,
      free: freeOf(balance),
      inactive: !product.active || !variant.active,
    }
  })
  const sales = db.sales.filter((sale) => sale.companyId === ctx.companyId && sale.status === 'valida' && recifeDay(sale.at) >= range.from && recifeDay(sale.at) <= range.to)
  const sold = new Map<string, number>()
  for (const sale of sales) {
    for (const line of sale.lines) sold.set(line.variantId, (sold.get(line.variantId) ?? 0) + line.qty)
  }
  const stockouts = new Map<string, number>()
  for (const movement of db.movements.filter((item) => item.companyId === ctx.companyId && recifeDay(item.at) >= range.from && recifeDay(item.at) <= range.to)) {
    const before = movement.beforePhysical - movement.beforeReserved
    const after = movement.afterPhysical - movement.afterReserved
    if (before > 0 && after === 0) stockouts.set(movement.variantId, (stockouts.get(movement.variantId) ?? 0) + 1)
  }
  const turnover = variants.map((variant) => ({
    variant,
    product: productOf(db, variant.productId),
    netQty: sold.get(variant.id) ?? 0,
    stockouts: stockouts.get(variant.id) ?? 0,
  }))
  const received = sales.filter((sale) => sale.payment === 'recebido').reduce((sum, sale) => sum + sale.totalCents, 0)
  const refunded = db.refunds.filter((item) => item.companyId === ctx.companyId && recifeDay(item.at) >= range.from && recifeDay(item.at) <= range.to).reduce((sum, item) => sum + item.amountCents, 0)
  return {
    position,
    turnover,
    values: { soldCents: netSoldCents(db, ctx.companyId, range.from, range.to), receivedCents: received, refundedCents: refunded },
  }
}

export function dashboard(db: Db, companyId: string, today: string) {
  const variants = db.variants.filter((item) => item.companyId === companyId && !db.products.find((p) => p.id === item.productId)?.deleted)
  let physical = 0
  let reserved = 0
  let quarantine = 0
  const rows = variants.map((variant) => {
    const product = db.products.find((item) => item.id === variant.productId)
    const balance = db.balances.find((item) => item.companyId === companyId && item.variantId === variant.id) ?? {
      physical: 0,
      reserved: 0,
      quarantine: 0,
      openingRecorded: false,
      companyId,
      locationId: '',
      variantId: variant.id,
    }
    physical += balance.physical
    reserved += balance.reserved
    quarantine += balance.quarantine
    return { variant, product, balance, free: freeOf(balance), situation: situationOf(variant.minimum, freeOf(balance)) }
  })
  const entries = db.movements
    .filter((item) => item.companyId === companyId && item.type === 'entrada' && recifeDay(item.at) === today)
    .reduce((sum, item) => sum + item.physicalDelta, 0)
  const salesCents = db.sales.filter((item) => item.companyId === companyId && item.status === 'valida' && recifeDay(item.at) === today).reduce((sum, item) => sum + item.totalCents, 0)
  return { physical, reserved, free: physical - reserved, quarantine, entries, salesCents, rows, alerts: rows.filter((row) => row.situation !== 'Normal') }
}

export function authorName(db: Db, userId: string): string {
  return db.users.find((item) => item.id === userId)?.name ?? ('ID ' + userId.slice(0,8))
}

export function removeProduct(db: Db, ctx: Ctx, productId: string): Out<{ kept: boolean }> {
  return command(db, (draft) => {
    requireAdmin(draft, ctx)
    const product = draft.products.find((p) => p.id === productId && p.companyId === ctx.companyId && !p.deleted)
    if (!product) throw new DomainError('Produto não encontrado.')
    const ids = draft.variants.filter((v) => v.productId === productId).map((v) => v.id)
    if (draft.balances.some((b) => ids.includes(b.variantId) && b.reserved > 0)) throw new DomainError('Há reservas neste produto. Resolva-as antes de excluir.')
    const kept = draft.movements.some((m) => ids.includes(m.variantId)) || draft.orders.some((o) => ids.includes(o.variantId)) || draft.counts.some((c) => ids.includes(c.variantId))
    if (kept) {
      // preserva o histórico: o produto sai das listas e não pode mais ser vendido
      product.deleted = true
      product.active = false
      draft.variants.forEach((v) => { if (v.productId === productId) v.active = false })
    } else {
      draft.products = draft.products.filter((p) => p.id !== productId)
      draft.variants = draft.variants.filter((v) => v.productId !== productId)
      draft.codes = draft.codes.filter((c) => c.targetId !== productId && !ids.includes(c.targetId))
      draft.balances = draft.balances.filter((b) => !ids.includes(b.variantId))
    }
    audit(draft, ctx, 'excluir_produto', product.name)
    return { kept }
  })
}

export function setPayment(db: Db, ctx: Ctx, input: { saleId: string; payment: Sale['payment']; method?: Sale['method'] }): Out<{ saved: true }> {
  return command(db, (draft) => {
    requireOperate(draft, ctx)
    const sale = draft.sales.find((s) => s.id === input.saleId && s.companyId === ctx.companyId)
    if (!sale || sale.status === 'cancelada') throw new DomainError('Venda não encontrada ou cancelada.')
    sale.payment = input.payment
    sale.method = input.method
    audit(draft, ctx, 'pagamento', `${sale.number}: ${input.payment === 'recebido' ? 'concluído' : 'pendente'} (${input.method ?? 'forma não informada'})`)
    return { saved: true as const }
  })
}
