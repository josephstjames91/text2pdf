export function pdfBlob(bytes: Uint8Array): Blob {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy], { type: 'application/pdf' })
}

export function downloadPdf(bytes: Uint8Array, filename: string): void {
  const url = URL.createObjectURL(pdfBlob(bytes))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function printPdf(bytes: Uint8Array): void {
  const url = URL.createObjectURL(pdfBlob(bytes))
  const frame = document.createElement('iframe')
  frame.style.position = 'fixed'
  frame.style.right = '0'
  frame.style.bottom = '0'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  frame.src = url
  document.body.appendChild(frame)
  frame.onload = () => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    window.setTimeout(() => {
      frame.remove()
      URL.revokeObjectURL(url)
    }, 1500)
  }
}

export async function sharePdf(bytes: Uint8Array, filename: string): Promise<'shared' | 'downloaded'> {
  const file = new File([pdfBlob(bytes)], filename, { type: 'application/pdf' })
  const canShareFiles =
    typeof navigator.share === 'function' &&
    (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }))

  if (canShareFiles) {
    try {
      await navigator.share({ files: [file], title: filename, text: filename })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'shared'
      }
    }
  }

  downloadPdf(bytes, filename)
  return 'downloaded'
}

export function safeFilename(title: string): string {
  const base = title.trim() || 'Text2PDF'
  return `${base.replace(/[^\w.-]+/g, '_').slice(0, 60)}.pdf`
}
