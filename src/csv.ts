import type { ImportRow } from './domain'
import type { LineError } from './types'
import { parseMoney } from './format'

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase('pt-BR')
}

export function parseTable(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '')
  const header = source.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = header.split(';').length > header.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"'
          index += 1
        } else quoted = false
      } else cell += char
      continue
    }
    if (char === '"') quoted = true
    else if (char === delimiter) {
      row.push(cell.trim())
      cell = ''
    } else if (char === '\n') {
      row.push(cell.trim())
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') cell += char
  }
  if (cell.length || row.length) {
    row.push(cell.trim())
    rows.push(row)
  }
  return rows.filter((item) => item.some((value) => value.length))
}

const fields = {
  codigo: 'code',
  nome: 'name',
  modelo: 'model',
  cor: 'color',
  tamanho: 'size',
  contagem: 'count',
  custo: 'cost',
  minimo: 'minimum',
} as const

export function fingerprintOf(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}

export function buildImport(matrix: string[][]): { rows: ImportRow[]; errors: LineError[] } {
  const errors: LineError[] = []
  if (matrix.length < 2) return { rows: [], errors: [{ line: 0, message: 'O arquivo não tem linhas de dados.' }] }
  const header = matrix[0].map((cell) => fields[fold(cell) as keyof typeof fields]).filter(Boolean)
  const indexOf = (name: (typeof fields)[keyof typeof fields]) => matrix[0].findIndex((cell) => fields[fold(cell) as keyof typeof fields] === name)
  if (indexOf('code') < 0) return { rows: [], errors: [{ line: 1, message: 'Falta a coluna codigo.' }] }
  const rows: ImportRow[] = []
  matrix.slice(1).forEach((source, offset) => {
    const line = offset + 2
    const read = (name: (typeof fields)[keyof typeof fields]) => {
      const index = indexOf(name)
      return index >= 0 ? (source[index] ?? '').trim() : ''
    }
    const present = (name: (typeof fields)[keyof typeof fields]) => indexOf(name) >= 0
    const empty: string[] = []
    for (const name of ['model', 'color', 'size', 'cost', 'minimum'] as const) {
      if (present(name) && !read(name)) empty.push(name === 'model' ? 'modelo' : name === 'color' ? 'cor' : name === 'size' ? 'tamanho' : name === 'cost' ? 'custo' : 'mínimo')
    }
    let count: number | null = null
    if (present('count')) {
      if (read('count')) {
        if (!/^\d+$/.test(read('count'))) errors.push({ line, message: 'Contagem inválida. Use um inteiro. Vazio não é zero.' })
        else count = Number(read('count'))
      }
    }
    let costCents: number | null = null
    if (read('cost')) {
      const money = parseMoney(read('cost'))
      if (money == null) errors.push({ line, message: 'Custo inválido.' })
      else costCents = money
    }
    let minimum: number | null = null
    if (read('minimum')) {
      if (!/^\d+$/.test(read('minimum'))) errors.push({ line, message: 'Mínimo inválido.' })
      else minimum = Number(read('minimum'))
    }
    rows.push({ line, code: read('code'), name: read('name'), model: read('model'), color: read('color'), size: read('size'), count, costCents, minimum, empty })
  })
  if (!header.length) errors.push({ line: 1, message: 'Cabeçalho não reconhecido.' })
  return { rows, errors }
}
