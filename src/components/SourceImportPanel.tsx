import { useRef, useState } from 'react'
import { importFiles, parseSourceText, type ImportedContent } from '../lib/importContent'
import { sourceById, type SourceId } from '../lib/sources'

interface SourceImportPanelProps {
  source: SourceId
  onCancel: () => void
  onImported: (content: ImportedContent) => void
}

export function SourceImportPanel({ source, onCancel, onImported }: SourceImportPanelProps) {
  const option = sourceById(source)
  const fileRef = useRef<HTMLInputElement>(null)
  const [paste, setPaste] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  const applyPaste = () => {
    if (!paste.trim()) return
    onImported(parseSourceText(source, paste))
  }

  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy(true)
    setStatus('')
    try {
      onImported(await importFiles(source, Array.from(list)))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not import those messages')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sheet-root" role="dialog" aria-modal="true" aria-label={option.hint}>
      <button type="button" className="sheet-backdrop" aria-label="Dismiss import" onClick={onCancel} />
      <div className="sheet">
        <div className="sheet-handle" />
        <div className="sheet-head">
          <strong>
            {option.icon} {option.hint}
          </strong>
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <p className="tip">{tipFor(source)}</p>
        {option.paste ? (
          <label className="field">
            {source === 'type' ? 'Type or paste text' : 'Paste text message thread'}
            <textarea
              rows={7}
              value={paste}
              placeholder={
                source === 'type'
                  ? 'Type or paste freely…'
                  : 'Paste the copied conversation here…'
              }
              onChange={(e) => setPaste(e.target.value)}
            />
          </label>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          hidden
          multiple
          accept={option.accept}
          onChange={(e) => {
            void onFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <div className="row-actions">
          {option.paste ? (
            <button type="button" className="btn primary" onClick={applyPaste} disabled={!paste.trim()}>
              Add to document
            </button>
          ) : null}
          {option.accept ? (
            <button type="button" className="btn gold" onClick={() => fileRef.current?.click()} disabled={busy}>
              {option.photos ? 'Choose screenshots' : 'Choose export file'}
            </button>
          ) : null}
        </div>
        {status ? <p className="status">{status}</p> : null}
      </div>
    </div>
  )
}

function tipFor(source: SourceId): string {
  if (source === 'paste') {
    return 'Copy the thread from Messages, then paste it here. Sender names and timestamps are parsed automatically.'
  }
  if (source === 'screenshots') {
    return 'Select screenshots of the text thread in order. You can reorder them before exporting.'
  }
  if (source === 'export') {
    return 'Import a .txt, .csv, or .html export from Text2PDF Desktop or a Messages backup tool.'
  }
  return 'Type or paste any text. This stays a free-form document.'
}
