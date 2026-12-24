import { useEffect, useMemo, useState } from 'react'
import { BrandToggles } from '../components/BrandToggles'
import { PdfPreview } from '../components/PdfPreview'
import { safeFilename, sharePdf } from '../lib/share'
import { generateTextPdf } from '../pdf/generate'
import type { BrandKit, BrandOptions, FontFamily, PageSizeName, TextPdfOptions } from '../pdf/types'
import { bytesToBase64, newId, saveDocument } from '../storage/library'

export interface TextDraft extends TextPdfOptions {}

const DEFAULT_DRAFT: TextDraft = {
  title: 'Untitled document',
  subtitle: '',
  body: '',
  fontFamily: 'Helvetica',
  fontSize: 12,
  margin: 54,
  pageSize: 'letter',
  pageNumbers: true,
}

interface CreateTabProps {
  brand: BrandKit
  brandOptions: BrandOptions
  onBrandOptions: (next: BrandOptions) => void
  initial?: TextDraft | null
}

export function CreateTab({ brand, brandOptions, onBrandOptions, initial }: CreateTabProps) {
  const [draft, setDraft] = useState<TextDraft>(initial ?? DEFAULT_DRAFT)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (initial) setDraft(initial)
  }, [initial])

  const payload = useMemo(
    () => ({ ...draft, brand, brandOptions }),
    [draft, brand, brandOptions],
  )

  const generate = async () => {
    setBusy(true)
    setStatus('')
    try {
      const pdf = await generateTextPdf(payload)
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

  const exportPdf = async () => {
    const pdf = bytes ?? (await generate())
    if (!pdf) return
    await sharePdf(pdf, safeFilename(draft.title))
  }

  const save = async () => {
    const pdf = bytes ?? (await generate())
    if (!pdf) return
    await saveDocument({
      id: newId(),
      title: draft.title || 'Untitled document',
      kind: 'text',
      updatedAt: Date.now(),
      source: draft,
      pdfBase64: bytesToBase64(pdf),
    })
    setStatus('Saved to Library')
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <p className="eyebrow">Create</p>
        <h1>Text to PDF</h1>
        <p>Type or paste, preview instantly, then export a branded PDF on this device.</p>
      </header>

      <label className="field">
        Title
        <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      </label>
      <label className="field">
        Subtitle
        <input value={draft.subtitle ?? ''} onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })} />
      </label>
      <label className="field">
        Body
        <textarea
          rows={10}
          value={draft.body}
          placeholder="Paste or type your document…"
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
        />
      </label>

      <div className="grid-2">
        <label className="field">
          Font
          <select
            value={draft.fontFamily}
            onChange={(e) => setDraft({ ...draft, fontFamily: e.target.value as FontFamily })}
          >
            <option>Helvetica</option>
            <option>Times</option>
            <option>Courier</option>
          </select>
        </label>
        <label className="field">
          Size
          <input
            type="number"
            min={9}
            max={28}
            value={draft.fontSize}
            onChange={(e) => setDraft({ ...draft, fontSize: Number(e.target.value) || 12 })}
          />
        </label>
        <label className="field">
          Margins
          <input
            type="number"
            min={24}
            max={96}
            value={draft.margin}
            onChange={(e) => setDraft({ ...draft, margin: Number(e.target.value) || 54 })}
          />
        </label>
        <label className="field">
          Page size
          <select
            value={draft.pageSize}
            onChange={(e) => setDraft({ ...draft, pageSize: e.target.value as PageSizeName })}
          >
            <option value="letter">US Letter</option>
            <option value="a4">A4</option>
          </select>
        </label>
      </div>

      <label className="toggle">
        <input
          type="checkbox"
          checked={draft.pageNumbers}
          onChange={(e) => setDraft({ ...draft, pageNumbers: e.target.checked })}
        />
        Page numbers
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
