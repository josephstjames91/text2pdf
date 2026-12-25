import { describe, expect, it } from 'vitest'
import { calculateInvoiceTotals } from './invoice'
import {
  generateImportPdf,
  generateInvoicePdf,
  generateLetterPdf,
  generateMemoPdf,
  generateTextPdf,
} from './generate'
import type { BrandKit } from './types'

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGOUi9rCgA0wYRUdtBIA7noBPCNE3b4AAAAASUVORK5CYII='

const JPEG_1X1 =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzWiiiv1g+EP/Z'

const brand: BrandKit = {
  name: 'Northwind Studio',
  headerLine: 'Design • Print • Delivery',
  contactDetails: 'hello@northwind.test · 555-0100',
  logoDataUrl: PNG_1X1,
  signatureDataUrl: PNG_1X1,
}

function pdfHeader(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes.slice(0, 5))
}

describe('plain text PDF generation', () => {
  it('emits a valid PDF for typed text', async () => {
    const bytes = await generateTextPdf({
      title: 'Field Notes',
      subtitle: 'December visit',
      body: 'Line one of the document.\n\nA second paragraph with enough text to wrap across the page width when rendered.',
      fontFamily: 'Helvetica',
      fontSize: 12,
      margin: 54,
      pageSize: 'letter',
      pageNumbers: true,
    })

    expect(pdfHeader(bytes)).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(200)
  })

  it('supports Times, Courier, A4, and custom margins', async () => {
    const bytes = await generateTextPdf({
      title: 'Memo',
      body: 'Courier body text.',
      fontFamily: 'Courier',
      fontSize: 11,
      margin: 36,
      pageSize: 'a4',
      pageNumbers: false,
    })

    expect(pdfHeader(bytes)).toBe('%PDF-')
  })
})

describe('photo and file import PDF generation', () => {
  it('combines images and text files into one multi-page PDF', async () => {
    const bytes = await generateImportPdf({
      title: 'Imported packet',
      pageSize: 'letter',
      margin: 48,
      pageNumbers: true,
      items: [
        {
          id: '1',
          kind: 'image',
          name: 'photo.png',
          dataUrl: PNG_1X1,
          caption: 'Site photo',
        },
        {
          id: '2',
          kind: 'image',
          name: 'photo.jpg',
          dataUrl: JPEG_1X1,
          caption: 'Detail shot',
          pageBreakAfter: true,
        },
        {
          id: '3',
          kind: 'text',
          name: 'notes.md',
          text: '# Heading\n\nImported markdown notes.\n- bullet one\n- bullet two',
        },
      ],
    })

    expect(pdfHeader(bytes)).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(400)
  })
})

describe('invoice math and template rendering', () => {
  it('calculates subtotal, tax, and total from line items', () => {
    const totals = calculateInvoiceTotals(
      [
        { description: 'Design', qty: 2, unitPrice: 150 },
        { description: 'Print', qty: 3, unitPrice: 20.5 },
      ],
      8.25,
    )

    expect(totals.subtotal).toBe(361.5)
    expect(totals.tax).toBe(29.82)
    expect(totals.total).toBe(391.32)
  })

  it('renders a branded invoice PDF', async () => {
    const bytes = await generateInvoicePdf({
      invoiceNumber: 'INV-1001',
      dueDate: '2026-01-15',
      issueDate: '2026-12-24',
      businessName: 'Northwind Studio',
      businessDetails: '12 Harbor Ave',
      clientName: 'Ada Lovelace',
      clientDetails: '1 Analytical Engine Rd',
      lines: [
        { description: 'Brand system', qty: 1, unitPrice: 1200 },
        { description: 'Print proofs', qty: 4, unitPrice: 35 },
      ],
      taxPercent: 10,
      paymentNotes: 'Pay by ACH within 15 days.',
      pageSize: 'letter',
      brand,
      brandOptions: {
        includeHeader: true,
        includeLogo: true,
        includeSignature: true,
      },
    })

    expect(pdfHeader(bytes)).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(500)
  })

  it('renders business letter and memo templates', async () => {
    const letter = await generateLetterPdf({
      date: 'December 24, 2026',
      senderName: 'Northwind Studio',
      senderDetails: '12 Harbor Ave',
      recipientName: 'Jordan Hale',
      recipientDetails: '88 Market Street',
      subject: 'Project kickoff',
      body: 'Thank you for meeting with us.\n\nWe will send the first proofs next week.',
      closing: 'Sincerely,',
      pageSize: 'letter',
      brand,
      brandOptions: {
        includeHeader: true,
        includeLogo: true,
        includeSignature: true,
      },
    })

    const memo = await generateMemoPdf({
      title: 'Standup notes',
      date: 'December 24, 2026',
      attendees: 'Alex, Sam, Riley',
      tags: 'ops, weekly',
      body: 'Shipped the invoice template.\n- Follow up on print vendor\n- Confirm logo lockup',
      pageSize: 'a4',
      brand,
      brandOptions: {
        includeHeader: true,
        includeLogo: false,
        includeSignature: false,
      },
    })

    expect(pdfHeader(letter)).toBe('%PDF-')
    expect(pdfHeader(memo)).toBe('%PDF-')
  })
})

describe('header, logo, and signature embedding', () => {
  it('embeds brand header, logo, and signature into a text PDF', async () => {
    const plain = await generateTextPdf({
      title: 'Brand check',
      body: 'Document without branding.',
      fontFamily: 'Times',
      fontSize: 12,
      margin: 54,
      pageSize: 'letter',
      pageNumbers: true,
    })

    const branded = await generateTextPdf({
      title: 'Brand check',
      body: 'Document without branding.',
      fontFamily: 'Times',
      fontSize: 12,
      margin: 54,
      pageSize: 'letter',
      pageNumbers: true,
      brand,
      brandOptions: {
        includeHeader: true,
        includeLogo: true,
        includeSignature: true,
      },
    })

    expect(pdfHeader(branded)).toBe('%PDF-')
    expect(branded.byteLength).toBeGreaterThan(plain.byteLength)
  })
})
