import { fileToResizedDataUrl, isImageFile } from './files'
import type { SourceId } from './sources'
import { extractDocumentText, parseConversation, type ChatMessage } from '../pdf/messages'
import type { ScreenshotItem } from '../pdf/types'
import { newId } from '../storage/library'

export interface ImportedContent {
  title?: string
  body: string
  messages: ChatMessage[]
  shots: ScreenshotItem[]
}

export function formatMessages(messages: ChatMessage[]): string {
  return messages
    .map((message) => {
      const stamp = message.timestamp ? ` · ${message.timestamp}` : ''
      return `${message.sender}${stamp}\n${message.body}`.trim()
    })
    .join('\n\n')
}

export function parseSourceText(source: SourceId, text: string): ImportedContent {
  if (source === 'type') {
    return { body: text, messages: [], shots: [] }
  }
  const messages = parseConversation(text)
  return {
    body: messages.length ? formatMessages(messages) : text,
    messages,
    shots: [],
  }
}

async function readBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer())
}

export async function importFiles(source: SourceId, files: File[]): Promise<ImportedContent> {
  const shots: ScreenshotItem[] = []
  let title: string | undefined
  let body = ''
  let messages: ChatMessage[] = []

  for (const file of files) {
    if (isImageFile(file)) {
      shots.push({
        id: newId(),
        name: file.name,
        dataUrl: await fileToResizedDataUrl(file, 1400, 0.84),
      })
      continue
    }

    const raw = await readBytes(file)
    const text = await extractDocumentText(raw, file.name)
    const parsed = parseSourceText(source === 'export' ? 'paste' : source, text)
    title = title || file.name.replace(/\.[^.]+$/, '')
    body = [body, parsed.body].filter(Boolean).join('\n\n')
    messages = [...messages, ...parsed.messages]
  }

  if (shots.length && !body) {
    body = shots.map((shot, index) => `Screenshot ${index + 1}: ${shot.name}`).join('\n')
  }

  return { title, body, messages, shots }
}
