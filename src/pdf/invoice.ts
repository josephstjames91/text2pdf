import type { InvoiceLine, InvoiceTotals } from './types'

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function calculateInvoiceTotals(lines: InvoiceLine[], taxPercent: number): InvoiceTotals {
  const subtotal = roundMoney(
    lines.reduce((sum, line) => sum + (Number(line.qty) || 0) * (Number(line.unitPrice) || 0), 0),
  )
  const tax = roundMoney(subtotal * ((Number(taxPercent) || 0) / 100))
  const total = roundMoney(subtotal + tax)
  return { subtotal, tax, total }
}

export function formatMoney(value: number): string {
  return `$${roundMoney(value).toFixed(2)}`
}
