import { PDFDocument, rgb } from 'pdf-lib'
import { calculateInvoiceTotals, formatMoney } from './invoice'
import {
  addPage,
  createDrawContext,
  drawHeading,
  drawMuted,
  drawPageNumbers,
  drawRule,
  drawWrappedText,
  embedDataUrlImage,
  embedFonts,
  ensureSpace,
  renderMarkdownish,
  savePdf,
} from './layout'
import type {
  ConversationPdfOptions,
  ImportedPdfOptions,
  ImportPdfOptions,
  InvoicePdfOptions,
  LetterPdfOptions,
  MemoPdfOptions,
  ScreenshotPdfOptions,
  StitchedPdfOptions,
  TextPdfOptions,
} from './types'

const NAVY = rgb(0.07, 0.12, 0.22)
const MUTED = rgb(0.35, 0.4, 0.48)

export async function generateTextPdf(options: TextPdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.title || 'Text2PDF Document')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, options.fontFamily)
  const ctx = await createDrawContext({
    pdfDoc,
    fonts,
    pageSize: options.pageSize,
    margin: options.margin,
    brand: options.brand,
    brandOptions: options.brandOptions,
  })

  drawHeading(ctx, options.title || 'Untitled', Math.max(options.fontSize + 8, 18))
  if (options.subtitle) {
    drawMuted(ctx, options.subtitle, options.fontSize)
    ctx.y -= 6
  }
  drawRule(ctx)
  drawWrappedText(ctx, options.body || '', { size: options.fontSize })
  drawPageNumbers(pdfDoc, fonts, options.pageNumbers)
  return savePdf(pdfDoc)
}

export async function generateImportPdf(options: ImportPdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.title || 'Imported PDF')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Helvetica')
  const ctx = await createDrawContext({
    pdfDoc,
    fonts,
    pageSize: options.pageSize,
    margin: options.margin,
    brand: options.brand,
    brandOptions: options.brandOptions,
  })

  drawHeading(ctx, options.title || 'Imported document', 18)
  drawRule(ctx)

  for (const item of options.items) {
    if (item.kind === 'image' && item.dataUrl) {
      const image = await embedDataUrlImage(pdfDoc, item.dataUrl)
      const maxW = ctx.width - ctx.margin * 2
      const maxH = Math.max(180, ctx.y - ctx.contentBottom - 36)
      const scale = Math.min(maxW / image.width, maxH / image.height, 1)
      const w = Math.max(image.width * scale, 24)
      const h = Math.max(image.height * scale, 24)
      ensureSpace(ctx, h + 28)
      ctx.page.drawImage(image, {
        x: ctx.margin,
        y: ctx.y - h,
        width: w,
        height: h,
      })
      ctx.y -= h + 8
      if (item.caption) {
        drawMuted(ctx, item.caption, 10)
      } else {
        drawMuted(ctx, item.name, 10)
      }
      ctx.y -= 8
    } else if (item.kind === 'text') {
      ensureSpace(ctx, 24)
      drawWrappedText(ctx, item.name, { size: 11, font: fonts.bold, color: MUTED })
      renderMarkdownish(ctx, item.text || '', 12)
      ctx.y -= 8
    }

    if (item.pageBreakAfter) {
      addPage(ctx)
    }
  }

  drawPageNumbers(pdfDoc, fonts, options.pageNumbers)
  return savePdf(pdfDoc)
}

export async function generateLetterPdf(options: LetterPdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.subject || 'Business Letter')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Times')
  const ctx = await createDrawContext({
    pdfDoc,
    fonts,
    pageSize: options.pageSize,
    margin: 64,
    brand: options.brand,
    brandOptions: options.brandOptions,
  })

  drawMuted(ctx, options.date, 11)
  ctx.y -= 8
  drawWrappedText(ctx, options.senderName, { size: 12, font: fonts.bold })
  drawMuted(ctx, options.senderDetails, 11)
  ctx.y -= 10
  drawWrappedText(ctx, options.recipientName, { size: 12, font: fonts.bold })
  drawMuted(ctx, options.recipientDetails, 11)
  ctx.y -= 12
  if (options.subject) {
    drawWrappedText(ctx, `Subject: ${options.subject}`, { size: 12, font: fonts.bold })
    ctx.y -= 8
  }
  drawWrappedText(ctx, options.body, { size: 12, lineGap: 5 })
  ctx.y -= 16
  drawWrappedText(ctx, options.closing || 'Sincerely,', { size: 12 })
  ctx.y -= 8
  drawWrappedText(ctx, options.senderName, { size: 12, font: fonts.bold })
  return savePdf(pdfDoc)
}

export async function generateMemoPdf(options: MemoPdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.title || 'Memo')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Helvetica')
  const ctx = await createDrawContext({
    pdfDoc,
    fonts,
    pageSize: options.pageSize,
    margin: 54,
    brand: options.brand,
    brandOptions: options.brandOptions,
  })

  drawHeading(ctx, options.title || 'Notes', 20)
  drawMuted(ctx, options.date, 11)
  if (options.attendees) drawMuted(ctx, `Attendees: ${options.attendees}`, 11)
  if (options.tags) drawMuted(ctx, `Tags: ${options.tags}`, 11)
  drawRule(ctx)
  renderMarkdownish(ctx, options.body, 12)
  return savePdf(pdfDoc)
}

export async function generateInvoicePdf(options: InvoicePdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(`Invoice ${options.invoiceNumber}`)
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Helvetica')
  const ctx = await createDrawContext({
    pdfDoc,
    fonts,
    pageSize: options.pageSize,
    margin: 48,
    brand: options.brand,
    brandOptions: options.brandOptions,
  })

  drawHeading(ctx, 'INVOICE', 22)
  drawWrappedText(ctx, `Invoice #: ${options.invoiceNumber || '—'}`, { size: 11, font: fonts.bold })
  drawMuted(ctx, `Issue date: ${options.issueDate || '—'}`, 11)
  drawMuted(ctx, `Due date: ${options.dueDate || '—'}`, 11)
  ctx.y -= 8

  const colWidth = (ctx.width - ctx.margin * 2 - 16) / 2
  const leftX = ctx.margin
  const rightX = ctx.margin + colWidth + 16
  const blockTop = ctx.y
  ctx.page.drawText('From', { x: leftX, y: blockTop - 10, size: 9, font: fonts.bold, color: MUTED })
  ctx.page.drawText('Bill to', { x: rightX, y: blockTop - 10, size: 9, font: fonts.bold, color: MUTED })
  ctx.y = blockTop - 24
  const fromLines = [options.businessName, ...options.businessDetails.split('\n')].filter(Boolean)
  const toLines = [options.clientName, ...options.clientDetails.split('\n')].filter(Boolean)
  const rows = Math.max(fromLines.length, toLines.length, 1)
  for (let i = 0; i < rows; i += 1) {
    if (fromLines[i]) {
      ctx.page.drawText(fromLines[i], {
        x: leftX,
        y: ctx.y,
        size: 11,
        font: i === 0 ? fonts.bold : fonts.regular,
        color: NAVY,
      })
    }
    if (toLines[i]) {
      ctx.page.drawText(toLines[i], {
        x: rightX,
        y: ctx.y,
        size: 11,
        font: i === 0 ? fonts.bold : fonts.regular,
        color: NAVY,
      })
    }
    ctx.y -= 14
  }

  ctx.y -= 10
  drawRule(ctx)

  const descX = ctx.margin
  const qtyX = ctx.width - ctx.margin - 180
  const priceX = ctx.width - ctx.margin - 120
  const amountX = ctx.width - ctx.margin - 60
  ctx.page.drawText('Description', { x: descX, y: ctx.y, size: 10, font: fonts.bold, color: MUTED })
  ctx.page.drawText('Qty', { x: qtyX, y: ctx.y, size: 10, font: fonts.bold, color: MUTED })
  ctx.page.drawText('Price', { x: priceX, y: ctx.y, size: 10, font: fonts.bold, color: MUTED })
  ctx.page.drawText('Amount', { x: amountX, y: ctx.y, size: 10, font: fonts.bold, color: MUTED })
  ctx.y -= 16

  for (const line of options.lines) {
    const qty = Number(line.qty) || 0
    const price = Number(line.unitPrice) || 0
    const amount = qty * price
    ensureSpace(ctx, 18)
    const description = line.description || 'Item'
    ctx.page.drawText(description.slice(0, 42), {
      x: descX,
      y: ctx.y,
      size: 11,
      font: fonts.regular,
      color: NAVY,
    })
    ctx.page.drawText(String(qty), { x: qtyX, y: ctx.y, size: 11, font: fonts.regular, color: NAVY })
    ctx.page.drawText(formatMoney(price), { x: priceX, y: ctx.y, size: 11, font: fonts.regular, color: NAVY })
    ctx.page.drawText(formatMoney(amount), { x: amountX, y: ctx.y, size: 11, font: fonts.regular, color: NAVY })
    ctx.y -= 16
  }

  const totals = calculateInvoiceTotals(options.lines, options.taxPercent)
  ctx.y -= 8
  drawRule(ctx)
  const totalsX = ctx.width - ctx.margin - 160
  const drawTotal = (label: string, value: string, bold = false) => {
    ensureSpace(ctx, 16)
    ctx.page.drawText(label, {
      x: totalsX,
      y: ctx.y,
      size: 11,
      font: bold ? fonts.bold : fonts.regular,
      color: NAVY,
    })
    ctx.page.drawText(value, {
      x: amountX,
      y: ctx.y,
      size: 11,
      font: bold ? fonts.bold : fonts.regular,
      color: NAVY,
    })
    ctx.y -= 16
  }
  drawTotal('Subtotal', formatMoney(totals.subtotal))
  drawTotal(`Tax (${options.taxPercent || 0}%)`, formatMoney(totals.tax))
  drawTotal('Total', formatMoney(totals.total), true)

  if (options.paymentNotes) {
    ctx.y -= 8
    drawMuted(ctx, 'Payment notes', 10)
    drawWrappedText(ctx, options.paymentNotes, { size: 11 })
  }

  return savePdf(pdfDoc)
}

const BUBBLE_ME = rgb(0.86, 0.91, 1)
const BUBBLE_THEM = rgb(0.94, 0.95, 0.97)
const SENDER_COLORS = [rgb(0.18, 0.38, 0.78), rgb(0.55, 0.32, 0.08), rgb(0.12, 0.45, 0.38)]

function wrapBubbleLines(text: string, fontWidth: (value: string) => number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    if (!paragraph) {
      lines.push('')
      continue
    }
    const words = paragraph.split(/\s+/)
    let current = ''
    for (const word of words) {
      const next = current ? `${current} ${word}` : word
      if (fontWidth(next) <= maxWidth) {
        current = next
      } else {
        if (current) lines.push(current)
        current = word
      }
    }
    if (current) lines.push(current)
  }
  return lines.length ? lines : ['']
}

export async function generateConversationPdf(options: ConversationPdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.title || 'Conversation')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Helvetica')
  const ctx = await createDrawContext({
    pdfDoc,
    fonts,
    pageSize: options.pageSize,
    margin: 48,
    brand: options.brand,
    brandOptions: options.brandOptions,
  })

  drawHeading(ctx, options.title || 'Text Messages', 20)
  if (options.sourceLabel) {
    drawMuted(ctx, options.sourceLabel, 12)
  }
  drawRule(ctx)

  const senders = [...new Set(options.messages.map((message) => message.sender))]
  const maxBubble = (ctx.width - ctx.margin * 2) * 0.82

  for (const message of options.messages) {
    const senderIndex = Math.max(0, senders.indexOf(message.sender))
    const mine = senderIndex === 0
    const color = SENDER_COLORS[senderIndex % SENDER_COLORS.length]

    if (options.layout === 'transcript') {
      ensureSpace(ctx, 56)
      drawWrappedText(ctx, `${message.sender}${message.timestamp ? `  ·  ${message.timestamp}` : ''}`, {
        size: 11,
        font: fonts.bold,
        color,
      })
      drawWrappedText(ctx, message.body || ' ', { size: 13, lineGap: 6 })
      ctx.y -= 16
      continue
    }

    const header = `${message.sender}${message.timestamp ? `  ·  ${message.timestamp}` : ''}`
    const lines = wrapBubbleLines(
      message.body || ' ',
      (value) => fonts.regular.widthOfTextAtSize(value, 12),
      maxBubble - 18,
    )
    const bubbleHeight = lines.length * 17 + 16
    ensureSpace(ctx, bubbleHeight + 32)

    const headerWidth = fonts.bold.widthOfTextAtSize(header, 10)
    ctx.page.drawText(header, {
      x: mine ? ctx.margin : Math.max(ctx.margin, ctx.width - ctx.margin - headerWidth),
      y: ctx.y - 11,
      size: 10,
      font: fonts.bold,
      color,
    })
    ctx.y -= 18

    const bubbleX = mine ? ctx.margin : ctx.width - ctx.margin - maxBubble
    ctx.page.drawRectangle({
      x: bubbleX,
      y: ctx.y - bubbleHeight,
      width: maxBubble,
      height: bubbleHeight,
      color: mine ? BUBBLE_ME : BUBBLE_THEM,
    })
    let textY = ctx.y - 16
    for (const line of lines) {
      if (line) {
        ctx.page.drawText(line, {
          x: bubbleX + 8,
          y: textY,
          size: 12,
          font: fonts.regular,
          color: NAVY,
        })
      }
      textY -= 17
    }
    ctx.y -= bubbleHeight + 16
  }

  drawPageNumbers(pdfDoc, fonts, options.pageNumbers)
  return savePdf(pdfDoc)
}

export async function generateScreenshotPdf(options: ScreenshotPdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.title || 'Screenshots')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Helvetica')

  const shots = options.shots.length
    ? options.shots
    : [{ id: 'empty', name: 'empty', dataUrl: '', caption: 'No screenshots were added.' }]

  for (const [index, shot] of shots.entries()) {
    const ctx = await createDrawContext({
      pdfDoc,
      fonts,
      pageSize: options.pageSize,
      margin: 42,
      brand: options.brand,
      brandOptions: options.brandOptions,
    })
    if (index === 0) {
      drawHeading(ctx, options.title || 'Text Message Screenshots', 20)
      drawRule(ctx)
    } else {
      drawMuted(ctx, options.title || 'Text Message Screenshots', 11)
      ctx.y -= 10
    }

    if (!shot.dataUrl) {
      drawMuted(ctx, shot.caption || 'No screenshots were added.', 12)
      continue
    }

    const image = await embedDataUrlImage(pdfDoc, shot.dataUrl)
    const caption = [shot.caption, shot.timestamp].filter(Boolean).join('  ·  ') || shot.name
    const captionSpace = 28
    const maxW = ctx.width - ctx.margin * 2
    const maxH = Math.max(120, ctx.y - ctx.contentBottom - captionSpace)
    const scale = Math.min(maxW / image.width, maxH / image.height)
    const w = image.width * scale
    const h = image.height * scale
    const x = ctx.margin + (maxW - w) / 2
    ctx.page.drawImage(image, {
      x,
      y: ctx.y - h,
      width: w,
      height: h,
    })
    ctx.y -= h + 16
    drawMuted(ctx, caption, 11)
  }

  drawPageNumbers(pdfDoc, fonts, options.pageNumbers)
  return savePdf(pdfDoc)
}

export async function generateImportedPdfDocument(options: ImportedPdfOptions): Promise<Uint8Array> {
  const source = await PDFDocument.load(options.pdfBytes)
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.title || 'Imported PDF')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Helvetica')
  const cover = await createDrawContext({
    pdfDoc,
    fonts,
    pageSize: options.pageSize,
    margin: 54,
    brand: options.brand,
    brandOptions: options.brandOptions,
  })
  drawHeading(cover, options.title || 'Imported document', 20)
  drawMuted(cover, options.sourceLabel, 12)
  drawRule(cover)
  drawWrappedText(
    cover,
    `${source.getPageCount()} page${source.getPageCount() === 1 ? '' : 's'} imported on this device.`,
    { size: 12 },
  )

  const copied = await pdfDoc.copyPages(source, source.getPageIndices())
  for (const page of copied) {
    pdfDoc.addPage(page)
  }

  drawPageNumbers(pdfDoc, fonts, options.pageNumbers)
  return savePdf(pdfDoc)
}

export async function generateStitchedPdf(options: StitchedPdfOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(options.title || 'Text Messages')
  pdfDoc.setCreator('Text2PDF')
  const fonts = await embedFonts(pdfDoc, 'Helvetica')
  const pages = options.pages.length ? options.pages : []

  for (const [index, dataUrl] of pages.entries()) {
    const ctx = await createDrawContext({
      pdfDoc,
      fonts,
      pageSize: options.pageSize,
      margin: 42,
      brand: options.brand,
      brandOptions: options.brandOptions,
    })

    if (index === 0) {
      if (options.logoDataUrl) {
        try {
          const logo = await embedDataUrlImage(pdfDoc, options.logoDataUrl)
          const maxW = 78
          const scale = Math.min(maxW / logo.width, 78 / logo.height)
          const w = logo.width * scale
          const h = logo.height * scale
          ctx.page.drawImage(logo, {
            x: ctx.margin,
            y: ctx.y - h,
            width: w,
            height: h,
          })
          ctx.y -= h + 10
        } catch {
          // Keep going if the logo cannot be embedded.
        }
      }
      drawHeading(ctx, options.title || 'Text Messages', 20)
      if (options.subtitle) drawMuted(ctx, options.subtitle, 12)
      drawRule(ctx)
    } else {
      drawMuted(ctx, options.title || 'Text Messages', 11)
      ctx.y -= 8
    }

    const image = await embedDataUrlImage(pdfDoc, dataUrl)
    const maxW = ctx.width - ctx.margin * 2
    const maxH = Math.max(160, ctx.y - ctx.contentBottom - 8)
    const scale = Math.min(maxW / image.width, maxH / image.height)
    const w = image.width * scale
    const h = image.height * scale
    ctx.page.drawImage(image, {
      x: ctx.margin + (maxW - w) / 2,
      y: ctx.y - h,
      width: w,
      height: h,
    })
  }

  if (!pages.length) {
    const ctx = await createDrawContext({
      pdfDoc,
      fonts,
      pageSize: options.pageSize,
      margin: 42,
      brand: options.brand,
      brandOptions: options.brandOptions,
    })
    drawHeading(ctx, options.title || 'Text Messages', 20)
    drawMuted(ctx, 'No stitched pages were created.', 12)
  }

  drawPageNumbers(pdfDoc, fonts, options.pageNumbers)
  return savePdf(pdfDoc)
}
