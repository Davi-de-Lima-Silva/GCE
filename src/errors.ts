import type { LineError } from './types'

export class DomainError extends Error {
  openId?: string
  lines?: LineError[]
  persist?: boolean

  constructor(message: string, extra?: { openId?: string; lines?: LineError[]; persist?: boolean }) {
    super(message)
    this.name = 'DomainError'
    this.openId = extra?.openId
    this.lines = extra?.lines
    this.persist = extra?.persist
  }
}
