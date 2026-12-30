export function money(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

export function parseMoney(input: string): number | null {
  const trimmed = input.trim().replace(/\s/g, '').replace(/^R\$/i, '')
  if (!trimmed) return null
  const normalized = trimmed.includes(',') ? trimmed.replace(/\./g, '').replace(',', '.') : trimmed
  const value = Number(normalized)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100)
}

export function parseIntField(input: string, allowZero = false): number | null {
  if (!/^\d+$/.test(input.trim())) return null
  const value = Number(input.trim())
  if (!allowZero && value <= 0) return null
  return value
}

export function when(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const value = Number.parseInt(hex.slice(1), 16)
    const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
      const scaled = channel / 255
      return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  }
  const left = lum(hexA)
  const right = lum(hexB)
  const [high, low] = left > right ? [left, right] : [right, left]
  return (high + 0.05) / (low + 0.05)
}

export function downloadText(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/^\s*[=+@-]/, m => "'"+m).replace(/"/g, '""')}"`).join(';')).join('\r\n')
  downloadText(filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8')
}

export function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Use uma imagem JPEG, PNG ou WebP.'))
      return
    }
    if (file.size > 1_200_000) {
      reject(new Error('A imagem passa de 1,2 MB. O cadastro pode seguir sem a foto.'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem. O cadastro segue sem a foto.'))
    reader.readAsDataURL(file)
  })
}

export function attrText(attrs: Record<string, string>): string {
  const values = Object.values(attrs)
  return values.length ? values.join(' / ') : 'Padrão'
}

export function codePart(value: string): string {
  const plain = value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
  const known: Record<string, string> = { preta: 'PT', preto: 'PT', branca: 'BR', branco: 'BR', azul: 'AZ', vermelha: 'VM', verde: 'VD' }
  if (known[plain]) return known[plain]
  const clean = plain.replace(/[^a-z0-9]/g, '')
  if (clean.length <= 3) return clean.toUpperCase()
  return clean.slice(0, 2).toUpperCase()
}
