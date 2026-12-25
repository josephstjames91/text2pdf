import { useEffect, useMemo, useState } from 'react'
import { BrandToggles } from '../components/BrandToggles'
import { PdfPreview } from '../components/PdfPreview'
import { RecordingImportPanel } from '../components/RecordingImportPanel'
import { SourceImportPanel } from '../components/SourceImportPanel'
import { SourceSheet } from '../components/SourceSheet'
import { fileToResizedDataUrl, isImageFile } from '../lib/files'
import { parseSourceText } from '../lib/importContent'
import { downloadPdf, printPdf, safeFilename, sharePdf } from '../lib/share'
import type { SourceId } from '../lib/sources'
import { extractDocumentText, parseConversation, type ChatMessage } from '../pdf/messages'
import { generateConversationPdf, generateScreenshotPdf, generateStitchedPdf } from '../pdf/generate'
import type { BrandKit, BrandOptions, PageSizeName, ScreenshotItem } from '../pdf/types'
import { bytesToBase64, newId, saveDocument } from '../storage/library'

export interface MessagesDraft {
  title: string
  subtitle: string
  paste: string
  pageSize: PageSizeName
  messages: ChatMessage[]
  shots: ScreenshotItem[]
  stitchedPages?: string[]
  stitchedPreview?: string
}

const DEFAULT_DRAFT: MessagesDraft = {
  title: 'Text Messages',
  subtitle: '',
  paste: '',
  pageSize: 'letter',
  messages: [],
  shots: [],
}

interface MessagesTabProps {
  brand: BrandKit
  brandOptions: BrandOptions
  onBrandOptions: (next: BrandOptions) => void
  initial?: MessagesDraft | null
}

export function MessagesTab({ brand, brandOptions, onBrandOptions, initial }: MessagesTabProps) {
  const [draft, setDraft] = useState<MessagesDraft>(initial ?? DEFAULT_DRAFT)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [importSource, setImportSource] = useState<SourceId | null>(null)
  const [recordingOpen, setRecordingOpen] = useState(false)

  useEffect(() => {
    if (initial) setDraft(initial)
  }, [initial])

  const parsedPreview = useMemo(() => {
    if (draft.messages.length) return draft.messages
    if (!draft.paste.trim()) return []
    return parseConversation(draft.paste)
  }, [draft.messages, draft.paste])

  const applyPaste = (text: string) => {
    const parsed = parseSourceText('paste', text)
    setDraft((current) => ({
      ...current,
      paste: text,
      messages: parsed.messages,
    }))
  }

  const onFiles = async (fileList: FileList | null, screenshotsOnly: boolean) => {
    if (!fileList?.length) return
    const shots: ScreenshotItem[] = []
    let text = ''
    for (const file of Array.from(fileList)) {
      if (isImageFile(file)) {
        shots.push({
          id: newId(),
          name: file.name,
          dataUrl: await fileToResizedDataUrl(file, 1400, 0.84),
        })
        continue
      }
      if (!screenshotsOnly) {
        text = [text, await extractDocumentText(new Uint8Array(await file.arrayBuffer()), file.name)]
          .filter(Boolean)
          .join('\n\n')
      }
    }
    if (shots.length) {
      setDraft((current) => ({ ...current, shots: [...current.shots, ...shots] }))
    }
    if (text) applyPaste(text)
  }

  const moveShot = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= draft.shots.length) return
    const shots = [...draft.shots]
    const [removed] = shots.splice(index, 1)
    shots.splice(target, 0, removed)
    setDraft({ ...draft, shots })
  }

  const generate = async () => {
    setBusy(true)
    setStatus('')
    try {
      const pdf =
        draft.stitchedPages?.length
          ? await generateStitchedPdf({
              title: draft.title,
              subtitle: draft.subtitle,
              pageSize: draft.pageSize,
              pageNumbers: true,
              pages: draft.stitchedPages,
              brand,
              brandOptions,
            })
          : draft.shots.length && !parsedPreview.length
          ? await generateScreenshotPdf({
              title: draft.title,
              pageSize: draft.pageSize,
              pageNumbers: true,
              shots: draft.shots,
              brand,
              brandOptions,
            })
          : await generateConversationPdf({
              title: draft.title,
              sourceLabel: draft.subtitle || 'Text Messages',
              layout: 'transcript',
              pageSize: draft.pageSize,
              pageNumbers: true,
              messages: parsedPreview,
              brand,
              brandOptions,
            })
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

  return (
    <section className="panel">
      <header className="panel-head">
        <p className="eyebrow">Text Messages</p>
        <h1>Messages to PDF</h1>
        <p>Paste a thread, add screenshots, or import a .txt/.csv/.html export. Everything stays on this iPhone.</p>
      </header>

      <button type="button" className="btn gold" onClick={() => setSheetOpen(true)}>
        Import Text Messages
      </button>

      <label className="field">
        Title
        <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      </label>
      <label className="field">
        Subtitle
        <input value={draft.subtitle} onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })} />
      </label>
      <label className="field">
        Paste Text Message Thread
        <textarea
          rows={8}
          value={draft.paste}
          placeholder="Paste the copied conversation here…"
          onChange={(e) => applyPaste(e.target.value)}
        />
      </label>

      <label className="drop">
        <input
          type="file"
          accept="image/png,image/jpeg,image/jpg"
          multiple
          onChange={(e) => {
            void onFiles(e.target.files, true)
            e.target.value = ''
          }}
        />
        Upload Text Message Screenshots
      </label>
      <label className="drop">
        <input
          type="file"
          accept=".txt,.csv,.html,text/plain,text/csv,text/html"
          multiple
          onChange={(e) => {
            void onFiles(e.target.files, false)
            e.target.value = ''
          }}
        />
        Import Text Export File
      </label>

      {parsedPreview.length ? (
        <div className="stack">
          {parsedPreview.slice(0, 10).map((message, index) => (
            <article key={`${message.sender}-${index}`} className="card">
              <div className="card-top">
                <strong>{message.sender}</strong>
                <span>{message.timestamp || 'Message'}</span>
              </div>
              <p className="muted">{message.body}</p>
            </article>
          ))}
          {parsedPreview.length > 10 ? <p className="muted">{parsedPreview.length} messages parsed</p> : null}
        </div>
      ) : null}

      {draft.shots.length ? (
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
                  onClick={() => setDraft({ ...draft, shots: draft.shots.filter((item) => item.id !== shot.id) })}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      <BrandToggles value={brandOptions} onChange={onBrandOptions} />
      <div className="row-actions">
        <button type="button" className="btn primary" onClick={() => void generate()} disabled={busy}>
          Preview PDF
        </button>
        <button type="button" className="btn gold" onClick={() => void exportPdf()} disabled={busy}>
          Share
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            void generate().then((pdf) => {
              if (pdf) downloadPdf(pdf, safeFilename(draft.title))
            })
          }}
          disabled={busy}
        >
          Save to Files
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            void generate().then((pdf) => {
              if (pdf) printPdf(pdf)
            })
          }}
          disabled={busy}
        >
          Print
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            void generate().then(async (pdf) => {
              if (!pdf) return
              await saveDocument({
                id: newId(),
                title: draft.title,
                kind: 'messages',
                updatedAt: Date.now(),
                source: draft,
                pdfBase64: bytesToBase64(pdf),
              })
              setStatus('Saved to Library')
            })
          }}
          disabled={busy}
        >
          Save
        </button>
      </div>
      {status ? <p className="status">{status}</p> : null}
      <PdfPreview bytes={bytes} />

      <SourceSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onPick={(source) => {
          setSheetOpen(false)
          if (source === 'type') return
          if (source === 'recording') {
            setRecordingOpen(true)
            return
          }
          setImportSource(source)
        }}
      />
      {importSource ? (
        <SourceImportPanel
          source={importSource}
          onCancel={() => setImportSource(null)}
          onImported={(content) => {
            setDraft((current) => ({
              ...current,
              title: content.title || current.title,
              paste: content.body || current.paste,
              messages: content.messages.length ? content.messages : current.messages,
              shots: content.shots.length ? [...current.shots, ...content.shots] : current.shots,
            }))
            setImportSource(null)
            setStatus(content.messages.length ? 'Thread imported' : 'Imported')
          }}
        />
      ) : null}
      {recordingOpen ? (
        <RecordingImportPanel
          onCancel={() => setRecordingOpen(false)}
          onImported={(result) => {
            setDraft((current) => ({
              ...current,
              stitchedPages: result.pages,
              stitchedPreview: result.preview,
            }))
            setRecordingOpen(false)
            setStatus('Screen recording stitched')
          }}
        />
      ) : null}
    </section>
  )
}
