import { findZipEntry, unzipEntries } from './zip'

export interface ChatMessage {
  sender: string
  timestamp: string
  body: string
}

export interface ParsedEmail {
  from: string
  to: string
  subject: string
  date: string
  body: string
}

export interface PagesBundle {
  kind: 'pdf' | 'text'
  pdfBytes?: Uint8Array
  text?: string
}

const WHATSAPP_BRACKET =
  /^\[([^\]]+)\]\s+([^:]+):\s?(.*)$/
const WHATSAPP_DASH =
  /^(\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\s+-\s+([^:]+):\s?(.*)$/
const SENDER_LINE = /^([^:]{1,60}):\s+(.+)$/

function decodeBytes(input: string | Uint8Array | ArrayBuffer): string {
  if (typeof input === 'string') return input
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
}

function pushContinuation(messages: ChatMessage[], line: string): void {
  if (!messages.length) {
    messages.push({ sender: 'Message', timestamp: '', body: line })
    return
  }
  messages[messages.length - 1].body += `\n${line}`
}

export function parseWhatsAppChat(text: string): ChatMessage[] {
  const messages: ChatMessage[] = []
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      if (messages.length) pushContinuation(messages, '')
      continue
    }
    const bracket = WHATSAPP_BRACKET.exec(line)
    if (bracket) {
      messages.push({ timestamp: bracket[1].trim(), sender: bracket[2].trim(), body: bracket[3] })
      continue
    }
    const dashed = WHATSAPP_DASH.exec(line)
    if (dashed) {
      messages.push({ timestamp: dashed[1].trim(), sender: dashed[2].trim(), body: dashed[3] })
      continue
    }
    pushContinuation(messages, line)
  }
  return messages.filter((message) => message.body.trim() || message.sender)
}

export function parseConversation(text: string): ChatMessage[] {
  const whatsapp = parseWhatsAppChat(text)
  if (whatsapp.some((message) => message.timestamp)) {
    return whatsapp
  }

  const csv = parseCsvConversation(text)
  if (csv.length) return csv

  const messages: ChatMessage[] = []
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const match = SENDER_LINE.exec(line)
    if (match && !/^https?:/i.test(match[1])) {
      messages.push({ sender: match[1].trim(), timestamp: '', body: match[2].trim() })
      continue
    }
    pushContinuation(messages, line)
  }
  return messages
}

function parseCsvConversation(text: string): ChatMessage[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((line) => line.trim())
  if (lines.length < 2 || !lines[0].includes(',')) return []
  const header = splitCsvLine(lines[0]).map((cell) => cell.toLowerCase())
  const senderIdx = header.findIndex((cell) => /sender|from|name|handle|author/.test(cell))
  const bodyIdx = header.findIndex((cell) => /text|message|body|content/.test(cell))
  const timeIdx = header.findIndex((cell) => /date|time|timestamp/.test(cell))
  if (senderIdx < 0 || bodyIdx < 0) return []
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line)
    return {
      sender: cells[senderIdx] || 'Unknown',
      timestamp: timeIdx >= 0 ? cells[timeIdx] || '' : '',
      body: cells[bodyIdx] || '',
    }
  })
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (char === ',' && !quoted) {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  cells.push(current.trim())
  return cells
}

export function parseEmail(text: string): ParsedEmail {
  const normalized = text.replace(/\r\n/g, '\n')
  const splitAt = normalized.search(/\n\n/)
  const headerBlock = splitAt >= 0 ? normalized.slice(0, splitAt) : normalized
  const body = splitAt >= 0 ? normalized.slice(splitAt + 2) : ''
  const headers: Record<string, string> = {}
  let current = ''
  for (const line of headerBlock.split('\n')) {
    if (/^\s/.test(line) && current) {
      headers[current] += ` ${line.trim()}`
      continue
    }
    const match = /^([^:]+):\s*(.*)$/.exec(line)
    if (match) {
      current = match[1].toLowerCase()
      headers[current] = match[2]
    }
  }

  return {
    from: headers.from || '',
    to: headers.to || '',
    subject: headers.subject || '',
    date: headers.date || '',
    body: decodeQuotedPrintable(extractEmailBody(body || normalized)).trim(),
  }
}

function extractEmailBody(body: string): string {
  const plain = /Content-Type:\s*text\/plain[\s\S]*?\n\n([\s\S]*?)(?:\n--|\nContent-Type:|$)/i.exec(body)
  if (plain) return plain[1]
  return body.replace(/^--[\s\S]*?\n\n/, '')
}

function decodeQuotedPrintable(value: string): string {
  return value
    .replace(/=\n/g, '')
    .replace(/=([A-Fa-f0-9]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export function stripRtf(rtf: string): string {
  return rtf
    .replace(/\\'[0-9a-fA-F]{2}/g, ' ')
    .replace(/\\[a-z]+\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\s+\n/g, '\n')
    .trim()
}

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const entries = await unzipEntries(bytes)
  const document = findZipEntry(entries, ['word/document.xml'])
  if (!document) throw new Error('This Word/Pages export is missing document text.')
  const xml = decodeBytes(document.bytes)
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

export async function extractPagesBundle(bytes: Uint8Array): Promise<PagesBundle> {
  const entries = await unzipEntries(bytes)
  const preview = findZipEntry(entries, [
    'preview.pdf',
    'QuickLook/Preview.pdf',
    'quicklook/preview.pdf',
  ])
  if (preview) {
    return { kind: 'pdf', pdfBytes: preview.bytes }
  }
  const previewText = entries.find((entry) => /preview.*\.(txt|html)$/i.test(entry.name))
  if (previewText) {
    return { kind: 'text', text: await extractDocumentText(previewText.bytes, previewText.name) }
  }
  throw new Error('This Pages file has no preview PDF. In Pages, use Share → Export.')
}

export async function extractDocumentText(
  input: string | Uint8Array | ArrayBuffer,
  filename = '',
): Promise<string> {
  const name = filename.toLowerCase()
  if (typeof input !== 'string' && (name.endsWith('.docx') || name.endsWith('.pages'))) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
    if (name.endsWith('.pages')) {
      const bundle = await extractPagesBundle(bytes)
      if (bundle.kind === 'text') return bundle.text || ''
      throw new Error('This Pages bundle contains a PDF preview. Import it as a PDF.')
    }
    return extractDocxText(bytes)
  }

  const text = decodeBytes(input)
  if (name.endsWith('.html') || name.endsWith('.htm') || /<html|<p>|<div/i.test(text)) {
    return stripHtml(text)
  }
  if (name.endsWith('.rtf') || text.startsWith('{\\rtf')) {
    return stripRtf(text)
  }
  if (name.endsWith('.csv')) {
    return text
      .split(/\r?\n/)
      .map((line) => splitCsvLine(line).join('  ·  '))
      .join('\n')
  }
  if (name.endsWith('.eml') || /^from:/im.test(text)) {
    const email = parseEmail(text)
    return [
      email.from && `From: ${email.from}`,
      email.to && `To: ${email.to}`,
      email.subject && `Subject: ${email.subject}`,
      email.date && `Date: ${email.date}`,
      '',
      email.body,
    ]
      .filter((line) => line !== undefined)
      .join('\n')
  }
  return text
}
