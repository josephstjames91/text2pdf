import { useEffect, useState } from 'react'
import { pdfBlob } from '../lib/share'

interface PdfPreviewProps {
  bytes: Uint8Array | null
}

export function PdfPreview({ bytes }: PdfPreviewProps) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!bytes) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(pdfBlob(bytes))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [bytes])

  if (!url) {
    return <div className="preview empty">Generate a PDF to preview it here.</div>
  }

  return (
    <div className="preview">
      <iframe title="PDF preview" src={url} />
      <a className="preview-link" href={url} target="_blank" rel="noreferrer">
        Open preview in a new view
      </a>
    </div>
  )
}
