export type SourceId = 'recording' | 'paste' | 'screenshots' | 'export' | 'type'

export interface SourceOption {
  id: SourceId
  label: string
  hint: string
  icon: string
  accept: string
  paste: boolean
  photos: boolean
}

export const SOURCE_OPTIONS: SourceOption[] = [
  {
    id: 'recording',
    label: 'Import Screen Recording',
    hint: 'Import Screen Recording',
    icon: '🎥',
    accept: 'video/*',
    paste: false,
    photos: false,
  },
  {
    id: 'paste',
    label: 'Paste Text Message Thread',
    hint: 'Paste Text Message Thread',
    icon: '💬',
    accept: '',
    paste: true,
    photos: false,
  },
  {
    id: 'screenshots',
    label: 'Upload Text Message Screenshots',
    hint: 'Upload Text Message Screenshots',
    icon: '🖼️',
    accept: 'image/png,image/jpeg,image/jpg',
    paste: false,
    photos: true,
  },
  {
    id: 'export',
    label: 'Import Text Export File',
    hint: 'Import Text Export File',
    icon: '📄',
    accept: '.txt,.csv,.html,text/plain,text/csv,text/html',
    paste: false,
    photos: false,
  },
  {
    id: 'type',
    label: 'Type Directly',
    hint: 'Type Directly',
    icon: '✎',
    accept: '',
    paste: true,
    photos: false,
  },
]

export function sourceById(id: SourceId): SourceOption {
  return SOURCE_OPTIONS.find((item) => item.id === id) ?? SOURCE_OPTIONS[0]
}
