import { useEffect, useState } from 'react'
import { PdfPreview } from '../components/PdfPreview'
import { safeFilename, sharePdf } from '../lib/share'
import {
  base64ToBytes,
  bytesToBase64,
  deleteDocument,
  listDocuments,
  newId,
  saveDocument,
  type LibraryDoc,
} from '../storage/library'

interface LibraryTabProps {
  onOpen: (doc: LibraryDoc) => void
  active: boolean
}

export function LibraryTab({ onOpen, active }: LibraryTabProps) {
  const [docs, setDocs] = useState<LibraryDoc[]>([])
  const [preview, setPreview] = useState<Uint8Array | null>(null)
  const [status, setStatus] = useState('')

  const refresh = async () => {
    setDocs(await listDocuments())
  }

  useEffect(() => {
    if (active) void refresh()
  }, [active])

  return (
    <section className="panel">
      <header className="panel-head">
        <p className="eyebrow">Library</p>
        <h1>Saved documents</h1>
        <p>Reopen, duplicate, delete, or re-export PDFs offline.</p>
      </header>

      {docs.length === 0 ? <div className="preview empty">No saved documents yet.</div> : null}

      <div className="stack">
        {docs.map((doc) => (
          <article key={doc.id} className="card">
            <div className="card-top">
              <strong>{doc.title}</strong>
              <span>{doc.kind}</span>
            </div>
            <p className="muted">{new Date(doc.updatedAt).toLocaleString()}</p>
            <div className="row-actions">
              <button type="button" className="btn primary" onClick={() => onOpen(doc)}>
                Open
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setPreview(base64ToBytes(doc.pdfBase64))}
              >
                Preview
              </button>
              <button
                type="button"
                className="btn gold"
                onClick={() => void sharePdf(base64ToBytes(doc.pdfBase64), safeFilename(doc.title))}
              >
                Export
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  void saveDocument({
                    ...doc,
                    id: newId(),
                    title: `${doc.title} copy`,
                    updatedAt: Date.now(),
                    pdfBase64: bytesToBase64(base64ToBytes(doc.pdfBase64)),
                  }).then(() => refresh())
                }}
              >
                Duplicate
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  void deleteDocument(doc.id).then(() => {
                    setStatus('Deleted')
                    return refresh()
                  })
                }}
              >
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>
      {status ? <p className="status">{status}</p> : null}
      {preview ? <PdfPreview bytes={preview} /> : null}
    </section>
  )
}
