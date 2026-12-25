export interface ZipEntry {
  name: string
  bytes: Uint8Array
}

function readU16(view: DataView, offset: number): number {
  return view.getUint16(offset, true)
}

function readU32(view: DataView, offset: number): number {
  return view.getUint32(offset, true)
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This device cannot unzip compressed archives.')
  }
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function unzipEntries(buffer: ArrayBuffer | Uint8Array): Promise<ZipEntry[]> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= 0; i -= 1) {
    if (readU32(view, i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) {
    throw new Error('Not a valid zip archive')
  }

  const entries = readU16(view, eocd + 10)
  let offset = readU32(view, eocd + 16)
  const files: ZipEntry[] = []

  for (let i = 0; i < entries; i += 1) {
    if (readU32(view, offset) !== 0x02014b50) break
    const method = readU16(view, offset + 10)
    const compressedSize = readU32(view, offset + 20)
    const nameLen = readU16(view, offset + 28)
    const extraLen = readU16(view, offset + 30)
    const commentLen = readU16(view, offset + 32)
    const localOffset = readU32(view, offset + 42)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLen))

    const localNameLen = readU16(view, localOffset + 26)
    const localExtraLen = readU16(view, localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize)
    let content: Uint8Array
    if (method === 0) {
      content = compressed
    } else if (method === 8) {
      content = await inflateRaw(compressed)
    } else {
      offset += 46 + nameLen + extraLen + commentLen
      continue
    }
    files.push({ name, bytes: content })
    offset += 46 + nameLen + extraLen + commentLen
  }

  return files
}

export function findZipEntry(entries: ZipEntry[], candidates: string[]): ZipEntry | undefined {
  const lowered = candidates.map((name) => name.toLowerCase())
  return entries.find((entry) => lowered.includes(entry.name.replace(/\\/g, '/').toLowerCase()))
}
