import { useEffect, useMemo, useRef, useState } from 'react'
import { BrandToggles } from '../components/BrandToggles'
import { PdfPreview } from '../components/PdfPreview'
import { SourceImportPanel } from '../components/SourceImportPanel'
import { SourceSheet } from '../components/SourceSheet'
import type { ImportedContent } from '../lib/importContent'
import { downloadPdf, printPdf, safeFilename, sharePdf } from '../lib/share'
import type { SourceId } from '../lib/sources'
import { generateConversationPdf, generateScreenshotPdf, generateTextPdf } from '../pdf/generate'
import type { ChatMessage } from '../pdf/messages'
import type { BrandKit, BrandOptions, FontFamily, PageSizeName, ScreenshotItem, TextPdfOptions } from '../pdf/types'
import { bytesToBase64, newId, saveDocument } from '../storage/library'

export interface TextDraft extends TextPdfOptions {
  shots?: ScreenshotItem[]
  messages?: ChatMessage[]
  importKind?: 'text' | 'conversation' | 'screenshots'
}

const DEFAULT_DRAFT: TextDraft = {
  title: 'Untitled document',
  subtitle: '',
  body: '',
  fontFamily: 'Helvetica',
  fontSize: 13,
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
  const [sheetOpen, setSheetOpen] = useState(false)
  const [importSource, setImportSource] = useState<SourceId | null>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const skipEmptySheet = useRef(false)

  useEffect(() => {
    if (initial) setDraft(initial)
  }, [initial])

  const payload = useMemo(
    () => ({ ...draft, brand, brandOptions }),
    [draft, brand, brandOptions],
  )

  const pickSource = (source: SourceId) => {
    setSheetOpen(false)
    if (source === 'type') {
      skipEmptySheet.current = true
      window.setTimeout(() => bodyRef.current?.focus(), 40)
      return
    }
    setImportSource(source)
  }

  const applyImport = (content: ImportedContent) => {
    setDraft((current) => ({
      ...current,
      title: content.title || current.title,
      body: [current.body.trim(), content.body].filter(Boolean).join('\n\n'),
      messages: content.messages.length ? content.messages : current.messages,
      shots: content.shots.length ? [...(current.shots ?? []), ...content.shots] : current.shots,
      importKind: content.shots.length ? 'screenshots' : content.messages.length ? 'conversation' : 'text',
    }))
    setImportSource(null)
    setStatus('Imported into document')
  }

  const moveShot = (index: number, direction: -1 | 1) => {
    const shots = [...(draft.shots ?? [])]
    const target = index + direction
    if (target < 0 || target >= shots.length) return
    const [removed] = shots.splice(index, 1)
    shots.splice(target, 0, removed)
    setDraft({ ...draft, shots })
  }

  const generate = async () => {
    setBusy(true)
    setStatus('')
    try {
      let pdf: Uint8Array
      if (draft.importKind === 'screenshots' && draft.shots?.length) {
        pdf = await generateScreenshotPdf({
          title: draft.title,
          pageSize: draft.pageSize,
          pageNumbers: draft.pageNumbers,
          shots: draft.shots,
          brand,
          brandOptions,
        })
      } else if (draft.importKind === 'conversation' && draft.messages?.length) {
        pdf = await generateConversationPdf({
          title: draft.title,
          sourceLabel: draft.subtitle || 'Text Messages',
          layout: 'transcript',
          pageSize: draft.pageSize,
          pageNumbers: draft.pageNumbers,
          messages: draft.messages,
          brand,
          brandOptions,
        })
      } else {
        pdf = await generateTextPdf(payload)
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

  const exportPdf = async () => {
    const pdf = bytes ?? (await generate())
    if (!pdf) return
    await sharePdf(pdf, safeFilename(draft.title))
  }

  const saveToFiles = async () => {
    const pdf = bytes ?? (await generate())
    if (!pdf) return
    downloadPdf(pdf, safeFilename(draft.title))
  }

  const print = async () => {
    const pdf = bytes ?? (await generate())
    if (!pdf) return
    printPdf(pdf)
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
        <p>Name the document, then paste a text thread, add screenshots, import an export, or type directly.</p>
      </header>

      <label className="field">
        Title
        <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      </label>
      <label className="field">
        Subtitle
        <input value={draft.subtitle ?? ''} onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })} />
      </label>

      <div className="field">
        <div className="body-head">
          <span>Body</span>
          <button type="button" className="btn ghost compact" onClick={() => setSheetOpen(true)}>
            Import Text Messages
          </button>
        </div>
        <textarea
          ref={bodyRef}
          rows={10}
          value={draft.body}
          placeholder="Tap to import text messages or type directly…"
          onFocus={() => {
            if (skipEmptySheet.current) {
              skipEmptySheet.current = false
              return
            }
            if (!draft.body.trim()) setSheetOpen(true)
          }}
          onChange={(e) =>
            setDraft({
              ...draft,
              body: e.target.value,
              importKind: draft.importKind === 'screenshots' ? 'screenshots' : 'text',
            })
          }
        />
      </div>

      {draft.shots?.length ? (
        <div className="stack">
          {draft.shots.map((shot, index) => (
            <article key={shot.id} className="card">
              <div className="card-top">
                <strong>{shot.name}</strong>
                <span>{index + 1}</span>
              </div>
              <img src={shot.dataUrl} alt={shot.name} />
              <div className="row-actions">
                <button type="button" className="btn ghost" onClick={() => moveShot(index, -1)}>
                  Up
                </button>
                <button type="button" className="btn ghost" onClick={() => moveShot(index, 1)}>
                  Down
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      shots: draft.shots?.filter((item) => item.id !== shot.id),
                    })
                  }
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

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
            onChange={(e) => setDraft({ ...draft, fontSize: Number(e.target.value) || 13 })}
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
          Share
        </button>
        <button type="button" className="btn ghost" onClick={() => void saveToFiles()} disabled={busy}>
          Save to Files
        </button>
        <button type="button" className="btn ghost" onClick={() => void print()} disabled={busy}>
          Print
        </button>
        <button type="button" className="btn ghost" onClick={() => void save()} disabled={busy}>
          Save
        </button>
      </div>
      {status ? <p className="status">{status}</p> : null}
      <PdfPreview bytes={bytes} />

      <SourceSheet open={sheetOpen} onClose={() => setSheetOpen(false)} onPick={pickSource} />
      {importSource ? (
        <SourceImportPanel
          source={importSource}
          onCancel={() => setImportSource(null)}
          onImported={applyImport}
        />
      ) : null}
    </section>
  )
}
