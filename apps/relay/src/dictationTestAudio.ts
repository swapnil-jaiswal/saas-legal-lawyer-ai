// Invented sound containers for the dictation tests: tiny valid WebM/Opus, Ogg/Opus and MP4/AAC headers carrying
// a chosen length. No real audio, no network, no package.

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  let length = 0
  for (const part of parts) length += part.length
  const out = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

const bytesOf = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0))

const uintBytes = (value: number, minLength = 1): Uint8Array => {
  const out: number[] = []
  let v = Math.max(0, Math.floor(value))
  while (v > 0) {
    out.unshift(v % 256)
    v = Math.floor(v / 256)
  }
  while (out.length < minLength) out.unshift(0)
  return Uint8Array.from(out)
}

const float64 = (value: number): Uint8Array => {
  const out = new Uint8Array(8)
  new DataView(out.buffer).setFloat64(0, value, false)
  return out
}

const idBytes = (id: number): Uint8Array => {
  const out: number[] = []
  let v = id
  while (v > 0) {
    out.unshift(v % 256)
    v = Math.floor(v / 256)
  }
  return Uint8Array.from(out)
}

const ebmlSize = (value: number): Uint8Array => {
  let length = 1
  while (value >= 2 ** (7 * length) - 1) length += 1
  const out = new Uint8Array(length)
  let v = value
  for (let i = length - 1; i >= 1; i -= 1) {
    out[i] = v % 256
    v = Math.floor(v / 256)
  }
  out[0] = (1 << (8 - length)) | v
  return out
}

const ebml = (id: number, data: Uint8Array): Uint8Array =>
  concat([idBytes(id), ebmlSize(data.length), data])

const ebmlUint = (id: number, value: number): Uint8Array => ebml(id, uintBytes(value))

const UNKNOWN_SIZE = Uint8Array.of(0xff)

const ebmlUnknown = (id: number, data: Uint8Array): Uint8Array =>
  concat([idBytes(id), UNKNOWN_SIZE, data])

const simpleBlock = (track: number, relativeMs: number): Uint8Array => {
  const out = new Uint8Array(6)
  out[0] = 0x80 | track
  new DataView(out.buffer).setInt16(1, relativeMs, false)
  out[3] = 0x80
  out[4] = 0xaa
  out[5] = 0xbb
  return out
}

export interface WebmOptions {
  durationMs: number
  /** Put Duration in Info (container length) instead of, or as well as, the clusters. */
  containerDurationMs?: number
  /** Omit clusters and rely on the container Duration only. */
  noClusters?: boolean
  defaultDurationMs?: number
  codec?: string
  docType?: string
  unknownClusterSize?: boolean
}

export function buildWebm(options: WebmOptions): Uint8Array {
  const header = ebml(0x1a45dfa3, ebml(0x4282, bytesOf(options.docType ?? 'webm')))
  const infoParts: Uint8Array[] = [ebmlUint(0x2ad7b1, 1_000_000)]
  if (options.containerDurationMs !== undefined) infoParts.push(ebml(0x4489, float64(options.containerDurationMs)))
  const info = ebml(0x1549a966, concat(infoParts))

  const trackParts: Uint8Array[] = [
    ebmlUint(0xd7, 1),
    ebmlUint(0x83, 2),
    ebml(0x86, bytesOf(options.codec ?? 'A_OPUS')),
  ]
  if (options.defaultDurationMs !== undefined) {
    trackParts.push(ebmlUint(0x23e383, options.defaultDurationMs * 1_000_000))
  }
  const tracks = ebml(0x1654ae6b, ebml(0xae, concat(trackParts)))

  const clusterParts: Uint8Array[] = []
  if (options.noClusters !== true) {
    const frame = options.defaultDurationMs ?? 20
    const lastTs = Math.max(0, options.durationMs - frame)
    const chunkMs = 30_000
    for (let start = 0; start <= lastTs; start += chunkMs) {
      const clusterEnd = Math.min(lastTs, start + chunkMs - 1)
      const blocks: Uint8Array[] = []
      for (let ts = start; ts <= clusterEnd; ts += Math.max(1, frame)) {
        blocks.push(ebml(0xa3, simpleBlock(1, ts - start)))
      }
      if (blocks.length === 0) blocks.push(ebml(0xa3, simpleBlock(1, 0)))
      const body = concat([ebmlUint(0xe7, start), ...blocks])
      clusterParts.push(options.unknownClusterSize ? ebmlUnknown(0x1f43b675, body) : ebml(0x1f43b675, body))
      if (clusterEnd >= lastTs) break
    }
  }
  const segment = ebml(0x18538067, concat([info, tracks, ...clusterParts]))
  return concat([header, segment])
}

const oggPage = (headerType: number, granule: number, sequence: number, body: Uint8Array): Uint8Array => {
  const lacing: number[] = []
  let remaining = body.length
  while (remaining >= 255) {
    lacing.push(255)
    remaining -= 255
  }
  lacing.push(remaining)
  const header = new Uint8Array(27 + lacing.length)
  header.set(bytesOf('OggS'), 0)
  header[4] = 0
  header[5] = headerType
  const granuleView = new DataView(header.buffer)
  const low = granule % 4_294_967_296
  const high = Math.floor(granule / 4_294_967_296)
  granuleView.setUint32(6, low, true)
  granuleView.setUint32(10, high, true)
  granuleView.setUint32(14, 1, true)
  granuleView.setUint32(18, sequence, true)
  header[26] = lacing.length
  for (let i = 0; i < lacing.length; i += 1) header[27 + i] = lacing[i] as number
  return concat([header, body])
}

export interface OggOptions {
  durationMs: number
  preSkip?: number
  magic?: string
}

export function buildOgg(options: OggOptions): Uint8Array {
  const head = new Uint8Array(19)
  head.set(bytesOf(options.magic ?? 'OpusHead'), 0)
  head[8] = 1
  head[9] = 1
  const preSkip = options.preSkip ?? 312
  head[10] = preSkip & 0xff
  head[11] = (preSkip >> 8) & 0xff
  head[12] = 0x80
  head[13] = 0x3e
  head[14] = 0x00
  head[15] = 0x00
  const samples = preSkip + Math.round((options.durationMs * 48_000) / 1000)
  const audio = new Uint8Array(40).fill(0x55)
  return concat([
    oggPage(0x02, 0, 0, head),
    oggPage(0x00, samples, 1, audio),
  ])
}

const box = (type: string, payload: Uint8Array): Uint8Array => {
  const out = new Uint8Array(8 + payload.length)
  new DataView(out.buffer).setUint32(0, out.length, false)
  out.set(bytesOf(type), 4)
  out.set(payload, 8)
  return out
}

const fullBox = (version: number, flags: number, rest: Uint8Array): Uint8Array =>
  concat([Uint8Array.of(version, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff), rest])

export interface Mp4Options {
  durationMs: number
  timescale?: number
  brand?: string
  /** Fragmented: mvhd and mdhd lengths are 0 and a moof carries the samples. */
  fragmented?: boolean
  format?: string
  handler?: string
}

export function buildMp4(options: Mp4Options): Uint8Array {
  const timescale = options.timescale ?? 1000
  const units = Math.round((options.durationMs * timescale) / 1000)
  const duration = options.fragmented === true ? 0 : units
  const brand = options.brand ?? 'mp42'
  const compatible = options.brand === undefined ? 'isommp42' : brand + brand
  const ftyp = box('ftyp', concat([bytesOf(brand), new Uint8Array(4), bytesOf(compatible)]))
  const fixedZero = (length: number): Uint8Array => new Uint8Array(length)
  const mvhd = box('mvhd', fullBox(0, 0, concat([
    fixedZero(8), uintBytes(timescale, 4), uintBytes(duration, 4), fixedZero(80),
  ])))
  const tkhdPayload = concat([fixedZero(8), uintBytes(1, 4), fixedZero(12)])
  const tkhd = box('tkhd', fullBox(0, 0, tkhdPayload))
  const mdhd = box('mdhd', fullBox(0, 0, concat([
    fixedZero(8), uintBytes(timescale, 4), uintBytes(duration, 4), fixedZero(4),
  ])))
  const hdlr = box('hdlr', fullBox(0, 0, concat([
    fixedZero(4), bytesOf(options.handler ?? 'soun'), fixedZero(13),
  ])))
  const sampleEntry = box(options.format ?? 'mp4a', new Uint8Array(8))
  const stsd = box('stsd', fullBox(0, 0, concat([uintBytes(1, 4), sampleEntry])))
  const stbl = box('stbl', stsd)
  const minf = box('minf', stbl)
  const mdia = box('mdia', concat([mdhd, hdlr, minf]))
  const trak = box('trak', concat([tkhd, mdia]))
  const moov = box('moov', concat([mvhd, trak]))

  const parts: Uint8Array[] = [ftyp, moov]
  if (options.fragmented === true) {
    const mfhd = box('mfhd', fullBox(0, 0, uintBytes(1, 4)))
    const tfhd = box('tfhd', fullBox(0, 0x000008, concat([uintBytes(1, 4), uintBytes(Math.round(timescale / 10), 4)])))
    const tfdt = box('tfdt', fullBox(0, 0, uintBytes(0, 4)))
    const count = Math.max(1, Math.round(units / Math.max(1, Math.round(timescale / 10))))
    const trun = box('trun', fullBox(0, 0, uintBytes(count, 4)))
    const traf = box('traf', concat([tfhd, tfdt, trun]))
    parts.push(box('moof', concat([mfhd, traf])))
    parts.push(box('mdat', new Uint8Array(0)))
  }
  return concat(parts)
}
