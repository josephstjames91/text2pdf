import { useEffect, useMemo, useState } from 'react'
import { BrandToggles } from '../components/BrandToggles'
import { PdfPreview } from '../components/PdfPreview'
import { safeFilename, sharePdf } from '../lib/share'
import { generateInvoicePdf, generateLetterPdf, generateMemoPdf } from '../pdf/generate'
import { calculateInvoiceTotals, formatMoney } from '../pdf/invoice'
import type {
  BrandKit,
  BrandOptions,
  InvoiceLine,
  InvoicePdfOptions,
  LetterPdfOptions,
  MemoPdfOptions,
  PageSizeName,
} from '../pdf/types'
import { bytesToBase64, newId, saveDocument, type DocKind } from '../storage/library'

type TemplateKind = 'letter' | 'memo' | 'invoice'

export interface TemplateDraft {
  kind: TemplateKind
  letter: LetterPdfOptions
  memo: MemoPdfOptions
  invoice: InvoicePdfOptions
}

const today = () =>
  new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

const DEFAULT_DRAFT: TemplateDraft = {
  kind: 'letter',
  letter: {
    date: today(),
    senderName: '',
    senderDetails: '',
    recipientName: '',
    recipientDetails: '',
    subject: '',
    body: '',
    closing: 'Sincerely,',
    pageSize: 'letter',
  },
  memo: {
    title: 'Meeting notes',
    date: today(),
    attendees: '',
    tags: '',
    body: '',
    pageSize: 'letter',
  },
  invoice: {
    invoiceNumber: 'INV-1001',
    dueDate: '',
    issueDate: today(),
    businessName: '',
    businessDetails: '',
    clientName: '',
    clientDetails: '',
    lines: [{ description: 'Services', qty: 1, unitPrice: 0 }],
    taxPercent: 0,
    paymentNotes: '',
    pageSize: 'letter',
  },
}

interface TemplatesTabProps {
  brand: BrandKit
  brandOptions: BrandOptions
  onBrandOptions: (next: BrandOptions) => void
  initial?: TemplateDraft | null
}

export function TemplatesTab({ brand, brandOptions, onBrandOptions, initial }: TemplatesTabProps) {
  const [draft, setDraft] = useState<TemplateDraft>(initial ?? DEFAULT_DRAFT)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (initial) setDraft(initial)
  }, [initial])

  useEffect(() => {
    if (!brand.name) return
    setDraft((current) => ({
      ...current,
      letter: {
        ...current.letter,
        senderName: current.letter.senderName || brand.name,
        senderDetails: current.letter.senderDetails || brand.contactDetails,
      },
      invoice: {
        ...current.invoice,
        businessName: current.invoice.businessName || brand.name,
        businessDetails: current.invoice.businessDetails || brand.contactDetails,
      },
    }))
  }, [brand.name, brand.contactDetails])

  const totals = useMemo(
    () => calculateInvoiceTotals(draft.invoice.lines, draft.invoice.taxPercent),
    [draft.invoice.lines, draft.invoice.taxPercent],
  )

  const generate = async () => {
    setBusy(true)
    setStatus('')
    try {
      let pdf: Uint8Array
      if (draft.kind === 'letter') {
        pdf = await generateLetterPdf({ ...draft.letter, brand, brandOptions })
      } else if (draft.kind === 'memo') {
        pdf = await generateMemoPdf({ ...draft.memo, brand, brandOptions })
      } else {
        pdf = await generateInvoicePdf({ ...draft.invoice, brand, brandOptions })
      }
      setBytes(pdf)
      setStatus('PDF ready')
      return pdf
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not generate PDF')
      return null
    } finally {
      setBusy(false)
    }
  }

  const title =
    draft.kind === 'letter'
      ? draft.letter.subject || 'Business letter'
      : draft.kind === 'memo'
        ? draft.memo.title
        : `Invoice ${draft.invoice.invoiceNumber}`

  const exportPdf = async () => {
    const pdf = bytes ?? (await generate())
    if (!pdf) return
    await sharePdf(pdf, safeFilename(title))
  }

  const save = async () => {
    const pdf = bytes ?? (await generate())
    if (!pdf) return
    await saveDocument({
      id: newId(),
      title,
      kind: draft.kind as DocKind,
      updatedAt: Date.now(),
      source: draft,
      pdfBase64: bytesToBase64(pdf),
    })
    setStatus('Saved to Library')
  }

  const setLine = (index: number, patch: Partial<InvoiceLine>) => {
    const lines = draft.invoice.lines.map((line, i) => (i === index ? { ...line, ...patch } : line))
    setDraft({ ...draft, invoice: { ...draft.invoice, lines } })
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <p className="eyebrow">Templates</p>
        <h1>Ready-made documents</h1>
        <p>Letters, memos, and invoices with live totals and your brand kit.</p>
      </header>

      <div className="segmented">
        {(['letter', 'memo', 'invoice'] as TemplateKind[]).map((kind) => (
          <button
            key={kind}
            type="button"
            className={draft.kind === kind ? 'active' : ''}
            onClick={() => setDraft({ ...draft, kind })}
          >
            {kind === 'letter' ? 'Letter' : kind === 'memo' ? 'Memo' : 'Invoice'}
          </button>
        ))}
      </div>

      {draft.kind === 'letter' ? (
        <>
          <label className="field">
            Date
            <input
              value={draft.letter.date}
              onChange={(e) => setDraft({ ...draft, letter: { ...draft.letter, date: e.target.value } })}
            />
          </label>
          <label className="field">
            Sender name
            <input
              value={draft.letter.senderName}
              onChange={(e) => setDraft({ ...draft, letter: { ...draft.letter, senderName: e.target.value } })}
            />
          </label>
          <label className="field">
            Sender details
            <textarea
              rows={3}
              value={draft.letter.senderDetails}
              onChange={(e) => setDraft({ ...draft, letter: { ...draft.letter, senderDetails: e.target.value } })}
            />
          </label>
          <label className="field">
            Recipient name
            <input
              value={draft.letter.recipientName}
              onChange={(e) => setDraft({ ...draft, letter: { ...draft.letter, recipientName: e.target.value } })}
            />
          </label>
          <label className="field">
            Recipient details
            <textarea
              rows={3}
              value={draft.letter.recipientDetails}
              onChange={(e) =>
                setDraft({ ...draft, letter: { ...draft.letter, recipientDetails: e.target.value } })
              }
            />
          </label>
          <label className="field">
            Subject
            <input
              value={draft.letter.subject}
              onChange={(e) => setDraft({ ...draft, letter: { ...draft.letter, subject: e.target.value } })}
            />
          </label>
          <label className="field">
            Body
            <textarea
              rows={8}
              value={draft.letter.body}
              onChange={(e) => setDraft({ ...draft, letter: { ...draft.letter, body: e.target.value } })}
            />
          </label>
          <label className="field">
            Closing
            <input
              value={draft.letter.closing}
              onChange={(e) => setDraft({ ...draft, letter: { ...draft.letter, closing: e.target.value } })}
            />
          </label>
        </>
      ) : null}

      {draft.kind === 'memo' ? (
        <>
          <label className="field">
            Title
            <input
              value={draft.memo.title}
              onChange={(e) => setDraft({ ...draft, memo: { ...draft.memo, title: e.target.value } })}
            />
          </label>
          <label className="field">
            Date
            <input
              value={draft.memo.date}
              onChange={(e) => setDraft({ ...draft, memo: { ...draft.memo, date: e.target.value } })}
            />
          </label>
          <label className="field">
            Attendees
            <input
              value={draft.memo.attendees}
              onChange={(e) => setDraft({ ...draft, memo: { ...draft.memo, attendees: e.target.value } })}
            />
          </label>
          <label className="field">
            Tags
            <input
              value={draft.memo.tags}
              onChange={(e) => setDraft({ ...draft, memo: { ...draft.memo, tags: e.target.value } })}
            />
          </label>
          <label className="field">
            Notes
            <textarea
              rows={10}
              value={draft.memo.body}
              placeholder={'Use paragraphs or bullets:\n- First item\n- Second item'}
              onChange={(e) => setDraft({ ...draft, memo: { ...draft.memo, body: e.target.value } })}
            />
          </label>
        </>
      ) : null}

      {draft.kind === 'invoice' ? (
        <>
          <div className="grid-2">
            <label className="field">
              Invoice #
              <input
                value={draft.invoice.invoiceNumber}
                onChange={(e) =>
                  setDraft({ ...draft, invoice: { ...draft.invoice, invoiceNumber: e.target.value } })
                }
              />
            </label>
            <label className="field">
              Tax %
              <input
                type="number"
                min={0}
                step="0.01"
                value={draft.invoice.taxPercent}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    invoice: { ...draft.invoice, taxPercent: Number(e.target.value) || 0 },
                  })
                }
              />
            </label>
            <label className="field">
              Issue date
              <input
                value={draft.invoice.issueDate}
                onChange={(e) =>
                  setDraft({ ...draft, invoice: { ...draft.invoice, issueDate: e.target.value } })
                }
              />
            </label>
            <label className="field">
              Due date
              <input
                value={draft.invoice.dueDate}
                onChange={(e) => setDraft({ ...draft, invoice: { ...draft.invoice, dueDate: e.target.value } })}
              />
            </label>
          </div>
          <label className="field">
            Business name
            <input
              value={draft.invoice.businessName}
              onChange={(e) =>
                setDraft({ ...draft, invoice: { ...draft.invoice, businessName: e.target.value } })
              }
            />
          </label>
          <label className="field">
            Business details
            <textarea
              rows={3}
              value={draft.invoice.businessDetails}
              onChange={(e) =>
                setDraft({ ...draft, invoice: { ...draft.invoice, businessDetails: e.target.value } })
              }
            />
          </label>
          <label className="field">
            Client name
            <input
              value={draft.invoice.clientName}
              onChange={(e) => setDraft({ ...draft, invoice: { ...draft.invoice, clientName: e.target.value } })}
            />
          </label>
          <label className="field">
            Client details
            <textarea
              rows={3}
              value={draft.invoice.clientDetails}
              onChange={(e) =>
                setDraft({ ...draft, invoice: { ...draft.invoice, clientDetails: e.target.value } })
              }
            />
          </label>

          <div className="stack">
            {draft.invoice.lines.map((line, index) => (
              <article key={index} className="card">
                <label className="field">
                  Description
                  <input
                    value={line.description}
                    onChange={(e) => setLine(index, { description: e.target.value })}
                  />
                </label>
                <div className="grid-2">
                  <label className="field">
                    Qty
                    <input
                      type="number"
                      min={0}
                      value={line.qty}
                      onChange={(e) => setLine(index, { qty: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="field">
                    Unit price
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(e) => setLine(index, { unitPrice: Number(e.target.value) || 0 })}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      invoice: {
                        ...draft.invoice,
                        lines: draft.invoice.lines.filter((_, i) => i !== index),
                      },
                    })
                  }
                >
                  Remove line
                </button>
              </article>
            ))}
          </div>
          <button
            type="button"
            className="btn ghost"
            onClick={() =>
              setDraft({
                ...draft,
                invoice: {
                  ...draft.invoice,
                  lines: [...draft.invoice.lines, { description: '', qty: 1, unitPrice: 0 }],
                },
              })
            }
          >
            Add line item
          </button>
          <div className="totals">
            <div>
              <span>Subtotal</span>
              <strong>{formatMoney(totals.subtotal)}</strong>
            </div>
            <div>
              <span>Tax</span>
              <strong>{formatMoney(totals.tax)}</strong>
            </div>
            <div>
              <span>Total</span>
              <strong>{formatMoney(totals.total)}</strong>
            </div>
          </div>
          <label className="field">
            Payment notes
            <textarea
              rows={3}
              value={draft.invoice.paymentNotes}
              onChange={(e) =>
                setDraft({ ...draft, invoice: { ...draft.invoice, paymentNotes: e.target.value } })
              }
            />
          </label>
        </>
      ) : null}

      <label className="field">
        Page size
        <select
          value={
            draft.kind === 'letter'
              ? draft.letter.pageSize
              : draft.kind === 'memo'
                ? draft.memo.pageSize
                : draft.invoice.pageSize
          }
          onChange={(e) => {
            const pageSize = e.target.value as PageSizeName
            if (draft.kind === 'letter') setDraft({ ...draft, letter: { ...draft.letter, pageSize } })
            else if (draft.kind === 'memo') setDraft({ ...draft, memo: { ...draft.memo, pageSize } })
            else setDraft({ ...draft, invoice: { ...draft.invoice, pageSize } })
          }}
        >
          <option value="letter">US Letter</option>
          <option value="a4">A4</option>
        </select>
      </label>

      <BrandToggles value={brandOptions} onChange={onBrandOptions} />
      <div className="row-actions">
        <button type="button" className="btn primary" onClick={() => void generate()} disabled={busy}>
          Preview PDF
        </button>
        <button type="button" className="btn gold" onClick={() => void exportPdf()} disabled={busy}>
          Export / Share
        </button>
        <button type="button" className="btn ghost" onClick={() => void save()} disabled={busy}>
          Save
        </button>
      </div>
      {status ? <p className="status">{status}</p> : null}
      <PdfPreview bytes={bytes} />
    </section>
  )
}
