export type FontFamily = 'Helvetica' | 'Times' | 'Courier'
export type PageSizeName = 'letter' | 'a4'

export interface BrandKit {
  name: string
  headerLine: string
  contactDetails: string
  logoDataUrl?: string
  signatureDataUrl?: string
}

export interface BrandOptions {
  includeHeader: boolean
  includeLogo: boolean
  includeSignature: boolean
}

export interface TextPdfOptions {
  title: string
  subtitle?: string
  body: string
  fontFamily: FontFamily
  fontSize: number
  margin: number
  pageSize: PageSizeName
  pageNumbers: boolean
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface ImportItem {
  id: string
  kind: 'image' | 'text'
  name: string
  dataUrl?: string
  text?: string
  caption?: string
  pageBreakAfter?: boolean
}

export interface ImportPdfOptions {
  title: string
  pageSize: PageSizeName
  margin: number
  pageNumbers: boolean
  items: ImportItem[]
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface InvoiceLine {
  description: string
  qty: number
  unitPrice: number
}

export interface InvoiceTotals {
  subtotal: number
  tax: number
  total: number
}

export interface InvoicePdfOptions {
  invoiceNumber: string
  dueDate: string
  issueDate: string
  businessName: string
  businessDetails: string
  clientName: string
  clientDetails: string
  lines: InvoiceLine[]
  taxPercent: number
  paymentNotes: string
  pageSize: PageSizeName
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface LetterPdfOptions {
  date: string
  senderName: string
  senderDetails: string
  recipientName: string
  recipientDetails: string
  subject: string
  body: string
  closing: string
  pageSize: PageSizeName
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface MemoPdfOptions {
  title: string
  date: string
  attendees: string
  tags: string
  body: string
  pageSize: PageSizeName
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface ChatMessage {
  sender: string
  timestamp: string
  body: string
}

export interface ConversationPdfOptions {
  title: string
  sourceLabel: string
  layout: 'chat' | 'transcript'
  pageSize: PageSizeName
  pageNumbers: boolean
  messages: ChatMessage[]
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface ScreenshotItem {
  id: string
  name: string
  dataUrl: string
  caption?: string
  timestamp?: string
}

export interface ScreenshotPdfOptions {
  title: string
  pageSize: PageSizeName
  pageNumbers: boolean
  shots: ScreenshotItem[]
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface StitchedPdfOptions {
  title: string
  subtitle?: string
  pageSize: PageSizeName
  pageNumbers: boolean
  pages: string[]
  logoDataUrl?: string
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export interface ImportedPdfOptions {
  title: string
  sourceLabel: string
  pdfBytes: Uint8Array
  pageSize: PageSizeName
  pageNumbers: boolean
  brand?: BrandKit
  brandOptions?: BrandOptions
}

export const PAGE_SIZES: Record<PageSizeName, { width: number; height: number }> = {
  letter: { width: 612, height: 792 },
  a4: { width: 595.28, height: 841.89 },
}

export const DEFAULT_BRAND_OPTIONS: BrandOptions = {
  includeHeader: true,
  includeLogo: true,
  includeSignature: true,
}

export const EMPTY_BRAND: BrandKit = {
  name: '',
  headerLine: '',
  contactDetails: '',
}
