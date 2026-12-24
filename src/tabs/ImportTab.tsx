import { useEffect, useState } from 'react'
import { BrandToggles } from '../components/BrandToggles'
import { PdfPreview } from '../components/PdfPreview'
import { fileToResizedDataUrl, isImageFile, isTextFile } from '../lib/files'
import { safeFilename, sharePdf } from '../lib/share'
import { generateImportPdf } from '../pdf/generate'
import type { BrandKit, BrandOptions, ImportItem, PageSizeName } from '../pdf/types'
import { bytesToBase64, newId, saveDocument } from '../storage/library'

export interface ImportDraft {
  title: string
  pageSize: PageSizeName
  margin: number
  pageNumbers: boolean
  items: ImportItem[]
}

const DEFAULT_DRAFT: ImportDraft = {
  title: 'Imported packet',
  pageSize: 'letter',
  margin: 48,
  pageNumbers: true,
  items: [],
}

interface ImportTabProps {
  brand: BrandKit
  brandOptions: BrandOptions
  onBrandOptions: (next: BrandOptions) => void
  initial?: ImportDraft | null
}

export function ImportTab({ brand, brandOptions, onBrandOptions, initial }: ImportTabProps) {
  const [draft, setDraft] = useState<ImportDraft>(initial ?? DEFAULT_DRAFT)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (initial) setDraft(initial)
  }, [initial])

  const addFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return
    const next: ImportItem[] = []
    for (const file of Array.from(fileList)) {
      if (isImageFile(file)) {
        next.push({
          id: newId(),
          kind: 'image',
          name: file.name,
          dataUrl: await fileToResizedDataUrl(file, 1400, 0.84),
        })
      } else if (isTextFile(file)) {
        next.push({
          id: newId(),
          kind: 'text',
          name: file.name,
          text: await file.text(),
        })
      }
    }
    setDraft((current) => ({ ...current, items: [...current.items, ...next] }))
  }

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= draft.items.length) return
    const items = [...draft.items]
    const [removed] = items.splice(index, 1)
    items.splice(target, 0, removed)
    setDraft({ ...draft, items })
  }

  const updateItem = (id: string, patch: Partial<ImportItem>) => {
    setDraft({
      ...draft,
      items: draft.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })
  }

  const generate = async () => {
    setBusy(true)
    setStatus('')
    try {
      const pdf = await generateImportPdf({ ...draft, brand, brandOptions })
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
      title: draft.title || 'Imported packet',
      kind: 'import',
      updatedAt: Date.now(),
      source: draft,
      pdfBase64: bytesToBase64(pdf),
    })
    setStatus('Saved to Library')
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <p className="eyebrow">Import</p>
        <h1>Photos & files</h1>
        <p>Combine PNG, JPG, TXT, and Markdown into one multi-page PDF.</p>
      </header>

      <label className="field">
        Document title
        <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      </label>

      <label className="drop">
        <input
          type="file"
          accept="image/png,image/jpeg,image/jpg,.txt,.md,text/plain,text/markdown"
          multiple
          onChange={(e) => {
            void addFiles(e.target.files)
            e.target.value = ''
          }}
        />
        Tap to add photos or text files
      </label>

      <div className="stack">
        {draft.items.map((item, index) => (
          <article key={item.id} className="card">
            <div className="card-top">
              <strong>{item.name}</strong>
              <span>{item.kind}</span>
            </div>
            {item.kind === 'image' && item.dataUrl ? <img src={item.dataUrl} alt={item.name} /> : null}
            {item.kind === 'text' ? <pre>{item.text?.slice(0, 280)}</pre> : null}
            <label className="field">
              Caption
              <input
                value={item.caption ?? ''}
                onChange={(e) => updateItem(item.id, { caption: e.target.value })}
              />
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={Boolean(item.pageBreakAfter)}
                onChange={(e) => updateItem(item.id, { pageBreakAfter: e.target.checked })}
              />
              Page break after this item
            </label>
            <div className="row-actions">
              <button type="button" className="btn ghost" onClick={() => move(index, -1)}>
                Up
              </button>
              <button type="button" className="btn ghost" onClick={() => move(index, 1)}>
                Down
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setDraft({ ...draft, items: draft.items.filter((entry) => entry.id !== item.id) })}
              >
                Remove
              </button>
            </div>
          </article>
        ))}
      </div>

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
