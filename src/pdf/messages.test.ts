import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import {
  extractDocumentText,
  extractPagesBundle,
  parseConversation,
  parseEmail,
  parseWhatsAppChat,
} from './messages'
import { generateConversationPdf, generateImportedPdfDocument, generateScreenshotPdf } from './generate'
import type { BrandKit } from './types'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGOUi9rCgA0wYRUdtBIA7noBPCNE3b4AAAAASUVORK5CYII='

const brand: BrandKit = {
  name: 'Northwind Studio',
  headerLine: 'Private archive',
  contactDetails: 'hello@northwind.test',
  logoDataUrl: PNG_1X1,
  signatureDataUrl: PNG_1X1,
}

function pdfHeader(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes.slice(0, 5))
}

describe('WhatsApp chat parsing', () => {
  it('parses bracketed WhatsApp export lines', () => {
    const messages = parseWhatsAppChat(
      [
        '[12/24/26, 5:32:10 PM] Ada Lovelace: Are we still on for tonight?',
        '[12/24/26, 5:33:02 PM] Charles Babbage: Yes.',
        'I will bring the notes.',
        '[12/24/26, 5:34:00 PM] Ada Lovelace: Perfect.',
      ].join('\n'),
    )

    expect(messages).toHaveLength(3)
    expect(messages[0]).toMatchObject({
      sender: 'Ada Lovelace',
      timestamp: '12/24/26, 5:32:10 PM',
      body: 'Are we still on for tonight?',
    })
    expect(messages[1].body).toBe('Yes.\nI will bring the notes.')
  })

  it('parses dash-separated WhatsApp export lines', () => {
    const messages = parseWhatsAppChat(
      ['12/24/26, 5:32 PM - Ada: Hello', '12/24/26, 5:33 PM - Charles: Hi Ada'].join('\n'),
    )

    expect(messages).toHaveLength(2)
    expect(messages[0].sender).toBe('Ada')
    expect(messages[1].body).toBe('Hi Ada')
  })
})

describe('pasted SMS and email parsing', () => {
  it('parses a pasted conversation with sender prefixes', () => {
    const messages = parseConversation(
      ['Ada: Can you send the invoice?', 'Jordan: Yes, exporting it now.'].join('\n'),
    )

    expect(messages).toHaveLength(2)
    expect(messages[0].sender).toBe('Ada')
    expect(messages[1].body).toBe('Yes, exporting it now.')
  })

  it('parses email headers and body', () => {
    const email = parseEmail(
      [
        'From: Ada Lovelace <ada@example.test>',
        'To: Charles Babbage <charles@example.test>',
        'Subject: Engine notes',
        'Date: Thu, 24 Dec 2026 17:32:00 -0000',
        '',
        'Please find the notes attached.',
        'Thank you.',
      ].join('\n'),
    )

    expect(email.from).toContain('Ada Lovelace')
    expect(email.to).toContain('Charles Babbage')
    expect(email.subject).toBe('Engine notes')
    expect(email.date).toContain('24 Dec 2026')
    expect(email.body).toContain('Please find the notes attached.')
  })
})

describe('document text extraction', () => {
  it('extracts readable text from html, csv, and rtf', async () => {
    expect(await extractDocumentText('<p>Hello <b>Notes</b></p>', 'note.html')).toContain('Hello Notes')
    expect(await extractDocumentText('name,amount\nAda,12', 'sheet.csv')).toContain('Ada')
    expect(await extractDocumentText('{\\rtf1\\ansi Hello RTF}', 'note.rtf')).toContain('Hello RTF')
  })

  it('extracts Apple Pages docx text and pages preview PDF', async () => {
    const docx = readFileSync(join(fixtures, 'pages-export.docx'))
    const pages = readFileSync(join(fixtures, 'sample.pages'))
    expect(await extractDocumentText(docx, 'Notes.docx')).toContain('Pages export from Apple Pages')
    const bundle = await extractPagesBundle(pages)
    expect(bundle.kind).toBe('pdf')
    expect(new TextDecoder().decode(bundle.pdfBytes?.slice(0, 5))).toBe('%PDF-')
  })
})

describe('conversation and screenshot PDF generation', () => {
  it('renders a branded conversation PDF', async () => {
    const bytes = await generateConversationPdf({
      title: 'WhatsApp with Ada',
      sourceLabel: 'WhatsApp',
      layout: 'chat',
      pageSize: 'letter',
      pageNumbers: true,
      messages: parseWhatsAppChat(
        ['[12/24/26, 5:32:10 PM] Ada: Hello', '[12/24/26, 5:33:02 PM] Charles: Hi'].join('\n'),
      ),
      brand,
      brandOptions: {
        includeHeader: true,
        includeLogo: true,
        includeSignature: true,
      },
    })

    expect(pdfHeader(bytes)).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(400)
  })

  it('paginates long conversations across well-spaced pages', async () => {
    const messages = Array.from({ length: 36 }, (_, index) => ({
      sender: index % 2 === 0 ? 'Ada' : 'Charles',
      timestamp: `12/24/26, 5:${String(index).padStart(2, '0')} PM`,
      body: `Message ${index + 1}: ${'Please keep this conversation readable across pages. '.repeat(3)}`,
    }))

    const bytes = await generateConversationPdf({
      title: 'Long thread',
      sourceLabel: 'iMessage',
      layout: 'transcript',
      pageSize: 'letter',
      pageNumbers: true,
      messages,
    })

    const pdf = await PDFDocument.load(bytes)
    expect(pdfHeader(bytes)).toBe('%PDF-')
    expect(pdf.getPageCount()).toBeGreaterThan(1)
  })

  it('compiles ordered screenshots into a paginated PDF', async () => {
    const bytes = await generateScreenshotPdf({
      title: 'App screenshots',
      pageSize: 'letter',
      pageNumbers: true,
      shots: [
        { id: '1', name: 'instagram.png', dataUrl: PNG_1X1, caption: 'Instagram', timestamp: '5:32 PM' },
        { id: '2', name: 'bank.png', dataUrl: PNG_1X1, caption: 'Banking app', timestamp: '5:40 PM' },
      ],
    })

    const pdf = await PDFDocument.load(bytes)
    expect(pdfHeader(bytes)).toBe('%PDF-')
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2)
  })

  it('imports an existing Pages PDF into a branded document', async () => {
    const source = readFileSync(join(fixtures, 'preview.pdf'))
    const bytes = await generateImportedPdfDocument({
      title: 'Pages document',
      sourceLabel: 'Apple Pages',
      pdfBytes: source,
      pageSize: 'letter',
      pageNumbers: true,
      brand,
      brandOptions: {
        includeHeader: true,
        includeLogo: true,
        includeSignature: false,
      },
    })

    const pdf = await PDFDocument.load(bytes)
    expect(pdfHeader(bytes)).toBe('%PDF-')
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2)
  })
})
