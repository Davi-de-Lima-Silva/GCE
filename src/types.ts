export type Role = 'administrador' | 'funcionario'
export type Scope = 'principal' | 'delegado' | 'equipe'
export type Payment = 'recebido' | 'em_aberto'
export type PayMethod = 'pix' | 'credito' | 'debito' | 'dinheiro'
export type OrderStage = 'recebido' | 'preparacao' | 'pronto' | 'entregue' | 'cancelado'
export type PieceCondition = 'apta' | 'defeito' | 'personalizada'
export type MoveType =
  | 'entrada'
  | 'contagem_inicial'
  | 'ajuste'
  | 'venda'
  | 'estorno_venda'
  | 'correcao'
  | 'reserva'
  | 'libera_reserva'
  | 'entrega'
  | 'devolucao'
  | 'troca_entrada'
  | 'troca_saida'

export interface User {
  id: string
  name: string
  email: string
  password: string
  active: boolean
  globalRole: 'superadministrador' | null
}

export interface Company {
  id: string
  name: string
  timezone: string
  fictional: boolean
  suspended: boolean
  accent1: string
  accent2: string
  mark?: string
}

export interface Membership {
  id: string
  userId: string
  companyId: string
  role: Role
  scope: Scope
  active: boolean
}

export interface Grant {
  id: string
  companyId: string
  userId: string
  kind: 'entrada'
  startsAt: string
  expiresAt: string
  grantedBy: string
  revokedAt?: string
  revokedBy?: string
}

export interface Category {
  id: string
  companyId: string
  name: string
}

export interface AttributeDef {
  id: string
  name: string
  values: string[]
  separates: boolean
}

export interface Product {
 fiscal?:Record<string,string>
  deleted?: boolean
  id: string
  companyId: string
  categoryId: string
  name: string
  model: string
  code: string
  description: string
  active: boolean
  photo?: string
  attributes: AttributeDef[]
}

export interface Variant {
  id: string
  companyId: string
  productId: string
  code: string
  barcode: string
  attrs: Record<string, string>
  active: boolean
  minimum: number | null
  referenceCostCents: number | null
}

export interface CodeRow {
  companyId: string
  normalized: string
  display: string
  target: 'produto' | 'variacao'
  targetId: string
}

export interface Location {
  id: string
  companyId: string
  name: string
}

export interface Balance {
  companyId: string
  locationId: string
  variantId: string
  physical: number
  reserved: number
  quarantine: number
  openingRecorded: boolean
}

export interface Movement {
  id: string
  companyId: string
  locationId: string
  variantId: string
  type: MoveType
  physicalDelta: number
  reservedDelta: number
  quarantineDelta: number
  beforePhysical: number
  afterPhysical: number
  beforeReserved: number
  afterReserved: number
  authorId: string
  at: string
  origin: string
  reason: string
  supplier?: string
  unitCents?: number | null
  costPending?: boolean
}

export interface Purchase {
  id: string
  companyId: string
  variantId: string
  qty: number
  unitCents: number | null
  pendingCost: boolean
  supplier: string
  note: string
  authorId: string
  at: string
  movementId: string
}

export interface SaleLine {
  id: string
  variantId: string
  qty: number
  totalCents: number
  returnedQty: number
  refundDueCents: number
  refundPaidCents: number
}

export interface Sale {
 customerId?:string
  method?: PayMethod
  id: string
  companyId: string
  number: string
  status: 'valida' | 'cancelada'
  lines: SaleLine[]
  totalCents: number
  reference: string
  payment: Payment
  authorId: string
  at: string
  cancelReason?: string
  cancelledAt?: string
  cancelledBy?: string
  originOrderId?: string
}

export interface Correction {
  id: string
  companyId: string
  saleId: string
  reason: string
  authorId: string
  at: string
  before: { qty: number; totalCents: number; variantId: string }[]
  after: { qty: number; totalCents: number; variantId: string }[]
}

export interface Order {
 customerId?:string
  id: string
  companyId: string
  reference: string
  variantId: string
  qty: number
  valueCents: number
  stage: OrderStage
  authorId: string
  at: string
  saleId?: string
  cancelClass?: 'lisa' | 'personalizada'
}

export interface ReturnRec {
  id: string
  companyId: string
  saleId: string
  lineId: string
  variantId: string
  qty: number
  condition: PieceCondition
  authorId: string
  at: string
  valueCents: number
}

export interface ExchangeRec {
  id: string
  companyId: string
  saleId: string
  fromVariantId: string
  toVariantId: string
  qty: number
  chargeCents: number
  authorId: string
  at: string
}

export interface CountProposal {
  id: string
  companyId: string
  variantId: string
  locationId: string
  systemQty: number
  countedQty: number
  reason: string
  authorId: string
  at: string
  status: 'pendente' | 'aprovada' | 'rejeitada' | 'divergente'
  resolverId?: string
  resolvedAt?: string
  note?: string
}

export interface Batch {
  id: string
  companyId: string
  fingerprint: string
  fileName: string
  at: string
  authorId: string
  rows: number
}

export interface Audit {
  id: string
  companyId: string | null
  actorId: string
  action: string
  at: string
  detail: string
}

export interface Recovery {
  id: string
  email: string
  at: string
  status: 'aguardando' | 'aprovado' | 'usado' | 'recusado'
  token?: string
  approvedBy?: string
  expiresAt?: string
  userId?: string
}

export interface Attempt {
  email: string
  at: string
  kind: 'login' | 'recuperacao'
  failed: boolean
}

export interface Idem {
  companyId: string
  key: string
  hash: string
  saleId: string
}

export interface SupportAccess {
  id: string
  actorId: string
  companyId: string
  reason: string
  expiresAt: string
  at: string
}

export interface Refund {
  id: string
  companyId: string
  saleId: string
  lineId: string
  amountCents: number
  authorId: string
  at: string
}

export interface Db {
 customers?:Record<string,string>[]
  version: 1
  seq: number
  users: User[]
  companies: Company[]
  memberships: Membership[]
  grants: Grant[]
  categories: Category[]
  products: Product[]
  variants: Variant[]
  codes: CodeRow[]
  locations: Location[]
  balances: Balance[]
  movements: Movement[]
  purchases: Purchase[]
  sales: Sale[]
  corrections: Correction[]
  orders: Order[]
  returns: ReturnRec[]
  exchanges: ExchangeRec[]
  counts: CountProposal[]
  batches: Batch[]
  audits: Audit[]
  recoveries: Recovery[]
  attempts: Attempt[]
  idempotency: Idem[]
  support: SupportAccess[]
  refunds: Refund[]
}

export interface Ctx {
  userId: string
  companyId: string
  now: string
}

export interface LineError {
  line: number
  message: string
}

export type Out<T> =
  | { ok: true; data: T; db: Db }
  | { ok: false; error: string; db?: Db; openId?: string; lines?: LineError[] }
