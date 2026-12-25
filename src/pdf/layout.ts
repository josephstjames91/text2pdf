import {
  PDFDocument,
  PDFFont,
  PDFImage,
  PDFPage,
  StandardFonts,
  rgb,
  type RGB,
} from 'pdf-lib'
import type { BrandKit, BrandOptions, FontFamily, PageSizeName } from './types'
import { PAGE_SIZES } from './types'

const NAVY = rgb(0.07, 0.12, 0.22)
const MUTED = rgb(0.35, 0.4, 0.48)
const RULE = rgb(0.78, 0.82, 0.88)
const GOLD = rgb(0.72, 0.55, 0.12)

export interface FontSet {
  regular: PDFFont
  bold: PDFFont
}

export interface DrawContext {
  pdfDoc: PDFDocument
  page: PDFPage
  fonts: FontSet
  pageSize: PageSizeName
  margin: number
  y: number
  width: number
  height: number
  contentBottom: number
  brand?: BrandKit
  brandOptions?: BrandOptions
  logo?: PDFImage
  signature?: PDFImage
}

export function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl)
  if (!match) {
    throw new Error('Expected a base64 data URL')
  }
  const mime = match[1].toLowerCase()
  const binary = atob(match[2])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return { mime, bytes }
}

function asStandaloneBytes(bytes: Uint8Array): Uint8Array {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes
  }
  return bytes.slice()
}

export async function embedDataUrlImage(pdfDoc: PDFDocument, dataUrl: string): Promise<PDFImage> {
  const { mime, bytes } = dataUrlToBytes(dataUrl)
  const standalone = asStandaloneBytes(bytes)
  if (mime.includes('png')) {
    return pdfDoc.embedPng(standalone)
  }
  return pdfDoc.embedJpg(standalone)
}

export async function embedFonts(pdfDoc: PDFDocument, family: FontFamily): Promise<FontSet> {
  if (family === 'Times') {
    return {
      regular: await pdfDoc.embedFont(StandardFonts.TimesRoman),
      bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    }
  }
  if (family === 'Courier') {
    return {
      regular: await pdfDoc.embedFont(StandardFonts.Courier),
      bold: await pdfDoc.embedFont(StandardFonts.CourierBold),
    }
  }
  return {
    regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
  }
}

export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n')
  const lines: string[] = []

  for (const paragraph of paragraphs) {
    if (paragraph.trim() === '') {
      lines.push('')
      continue
    }
    const words = paragraph.split(/\s+/)
    let current = ''
    for (const word of words) {
      const next = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        current = next
        continue
      }
      if (current) {
        lines.push(current)
      }
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word
        continue
      }
      let chunk = ''
      for (const char of word) {
        const trial = chunk + char
        if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
          chunk = trial
        } else {
          if (chunk) lines.push(chunk)
          chunk = char
        }
      }
      current = chunk
    }
    if (current) {
      lines.push(current)
    }
  }

  return lines
}

function brandHeaderHeight(ctx: Pick<DrawContext, 'brand' | 'brandOptions' | 'logo'>): number {
  const options = ctx.brandOptions
  const brand = ctx.brand
  if (!brand || !options) return 0
  const showHeader = options.includeHeader && Boolean(brand.name || brand.headerLine || brand.contactDetails)
  const showLogo = options.includeLogo && Boolean(ctx.logo)
  if (!showHeader && !showLogo) return 0
  return showLogo ? 62 : 48
}

function signatureReserve(ctx: Pick<DrawContext, 'brand' | 'brandOptions' | 'signature'>): number {
  if (ctx.brandOptions?.includeSignature && ctx.signature) return 72
  return 28
}

export async function createDrawContext(options: {
  pdfDoc: PDFDocument
  fonts: FontSet
  pageSize: PageSizeName
  margin: number
  brand?: BrandKit
  brandOptions?: BrandOptions
}): Promise<DrawContext> {
  const { width, height } = PAGE_SIZES[options.pageSize]
  let logo: PDFImage | undefined
  let signature: PDFImage | undefined

  if (options.brandOptions?.includeLogo && options.brand?.logoDataUrl) {
    try {
      logo = await embedDataUrlImage(options.pdfDoc, options.brand.logoDataUrl)
    } catch {
      logo = undefined
    }
  }
  if (options.brandOptions?.includeSignature && options.brand?.signatureDataUrl) {
    try {
      signature = await embedDataUrlImage(options.pdfDoc, options.brand.signatureDataUrl)
    } catch {
      signature = undefined
    }
  }

  const page = options.pdfDoc.addPage([width, height])
  const ctx: DrawContext = {
    pdfDoc: options.pdfDoc,
    page,
    fonts: options.fonts,
    pageSize: options.pageSize,
    margin: options.margin,
    y: height - options.margin,
    width,
    height,
    contentBottom: options.margin,
    brand: options.brand,
    brandOptions: options.brandOptions,
    logo,
    signature,
  }
  paintPageChrome(ctx)
  return ctx
}

export function paintPageChrome(ctx: DrawContext): void {
  const headerH = brandHeaderHeight(ctx)
  const footerH = signatureReserve(ctx)
  ctx.contentBottom = ctx.margin + footerH
  ctx.y = ctx.height - ctx.margin

  if (headerH > 0 && ctx.brand && ctx.brandOptions) {
    const top = ctx.height - ctx.margin
    let textX = ctx.margin
    if (ctx.brandOptions.includeLogo && ctx.logo) {
      const maxH = 36
      const scale = Math.min(maxH / ctx.logo.height, 90 / ctx.logo.width)
      const w = ctx.logo.width * scale
      const h = ctx.logo.height * scale
      ctx.page.drawImage(ctx.logo, {
        x: ctx.margin,
        y: top - h,
        width: w,
        height: h,
      })
      textX = ctx.margin + w + 10
    }
    if (ctx.brandOptions.includeHeader) {
      if (ctx.brand.name) {
        ctx.page.drawText(ctx.brand.name, {
          x: textX,
          y: top - 14,
          size: 12,
          font: ctx.fonts.bold,
          color: NAVY,
        })
      }
      if (ctx.brand.headerLine) {
        ctx.page.drawText(ctx.brand.headerLine, {
          x: textX,
          y: top - 28,
          size: 9,
          font: ctx.fonts.regular,
          color: MUTED,
        })
      }
      if (ctx.brand.contactDetails) {
        ctx.page.drawText(ctx.brand.contactDetails, {
          x: textX,
          y: top - 40,
          size: 8,
          font: ctx.fonts.regular,
          color: MUTED,
        })
      }
    }
    ctx.page.drawLine({
      start: { x: ctx.margin, y: top - headerH + 8 },
      end: { x: ctx.width - ctx.margin, y: top - headerH + 8 },
      thickness: 1,
      color: GOLD,
    })
    ctx.y = top - headerH
  }

  if (ctx.brandOptions?.includeSignature && ctx.signature) {
    const maxW = 140
    const maxH = 42
    const scale = Math.min(maxW / ctx.signature.width, maxH / ctx.signature.height)
    const w = ctx.signature.width * scale
    const h = ctx.signature.height * scale
    ctx.page.drawImage(ctx.signature, {
      x: ctx.width - ctx.margin - w,
      y: ctx.margin + 10,
      width: w,
      height: h,
    })
    ctx.page.drawText('Authorized signature', {
      x: ctx.width - ctx.margin - w,
      y: ctx.margin,
      size: 8,
      font: ctx.fonts.regular,
      color: MUTED,
    })
  }
}

export function addPage(ctx: DrawContext): void {
  const { width, height } = PAGE_SIZES[ctx.pageSize]
  ctx.page = ctx.pdfDoc.addPage([width, height])
  paintPageChrome(ctx)
}

export function ensureSpace(ctx: DrawContext, needed: number): void {
  if (ctx.y - needed < ctx.contentBottom) {
    addPage(ctx)
  }
}

export function drawWrappedText(
  ctx: DrawContext,
  text: string,
  options: {
    size: number
    font?: PDFFont
    color?: RGB
    lineGap?: number
    indent?: number
  },
): void {
  const font = options.font ?? ctx.fonts.regular
  const size = options.size
  const lineGap = options.lineGap ?? 4
  const indent = options.indent ?? 0
  const maxWidth = ctx.width - ctx.margin * 2 - indent
  const lines = wrapText(text, font, size, maxWidth)
  const lineHeight = size + lineGap

  for (const line of lines) {
    ensureSpace(ctx, lineHeight)
    if (line) {
      ctx.page.drawText(line, {
        x: ctx.margin + indent,
        y: ctx.y - size,
        size,
        font,
        color: options.color ?? NAVY,
      })
    }
    ctx.y -= lineHeight
  }
}

export function drawHeading(ctx: DrawContext, text: string, size = 20): void {
  ensureSpace(ctx, size + 12)
  ctx.page.drawText(text || 'Untitled', {
    x: ctx.margin,
    y: ctx.y - size,
    size,
    font: ctx.fonts.bold,
    color: NAVY,
  })
  ctx.y -= size + 10
}

export function drawMuted(ctx: DrawContext, text: string, size = 11): void {
  if (!text) return
  drawWrappedText(ctx, text, { size, color: MUTED })
}

export function drawRule(ctx: DrawContext): void {
  ensureSpace(ctx, 12)
  ctx.page.drawLine({
    start: { x: ctx.margin, y: ctx.y },
    end: { x: ctx.width - ctx.margin, y: ctx.y },
    thickness: 0.6,
    color: RULE,
  })
  ctx.y -= 12
}

export function drawPageNumbers(pdfDoc: PDFDocument, fonts: FontSet, enabled: boolean): void {
  if (!enabled) return
  const pages = pdfDoc.getPages()
  pages.forEach((page, index) => {
    const { width } = page.getSize()
    const label = `${index + 1} / ${pages.length}`
    const size = 9
    const textWidth = fonts.regular.widthOfTextAtSize(label, size)
    page.drawText(label, {
      x: (width - textWidth) / 2,
      y: 18,
      size,
      font: fonts.regular,
      color: MUTED,
    })
  })
}

export function renderMarkdownish(ctx: DrawContext, text: string, bodySize: number): void {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      ctx.y -= bodySize * 0.6
      continue
    }
    if (line.startsWith('# ')) {
      drawHeading(ctx, line.slice(2), bodySize + 6)
      continue
    }
    if (line.startsWith('## ')) {
      drawHeading(ctx, line.slice(3), bodySize + 3)
      continue
    }
    if (/^[-*]\s+/.test(line)) {
      drawWrappedText(ctx, `• ${line.replace(/^[-*]\s+/, '')}`, { size: bodySize, indent: 8 })
      continue
    }
    drawWrappedText(ctx, line, { size: bodySize })
  }
}

export async function savePdf(pdfDoc: PDFDocument): Promise<Uint8Array> {
  return pdfDoc.save()
}
