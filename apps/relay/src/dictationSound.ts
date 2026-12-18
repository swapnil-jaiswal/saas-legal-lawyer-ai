// Reads the real length of the sound the relay's own recorder sends, from the bytes themselves, with no package.
// Supported: the three containers apps/web/src/features/dictation/recorder.ts picks (WebM/Opus, MP4/AAC or Opus,
// Ogg/Opus). A container that cannot be measured, is damaged, or does not match its stated base type is refused.

export const DICTATION_SOUND_MIMES = ['audio/webm', 'audio/mp4', 'audio/ogg'] as const

const B64 = (() => {
  const table = new Int16Array(128).fill(-1)
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  for (let i = 0; i < alphabet.length; i += 1) table[alphabet.charCodeAt(i)] = i
  return table
})()

/** Strict base64 to bytes; null for anything that is not well-formed padded base64. */
export function decodeBase64Audio(value: string): Uint8Array | null {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0) return null
  let padding = 0
  if (value.charCodeAt(value.length - 1) === 61) padding += 1
  if (value.charCodeAt(value.length - 2) === 61) padding += 1
  if (padding === 2 && value.charCodeAt(value.length - 3) === 61) return null
  const out = new Uint8Array((value.length / 4) * 3 - padding)
  let o = 0
  for (let i = 0; i < value.length; i += 4) {
    const c0 = value.charCodeAt(i)
    const c1 = value.charCodeAt(i + 1)
    const c2 = value.charCodeAt(i + 2)
    const c3 = value.charCodeAt(i + 3)
    const last = i + 4 === value.length
    if (c0 >= 128 || c1 >= 128) return null
    const v0 = B64[c0] ?? -1
    const v1 = B64[c1] ?? -1
    if (v0 < 0 || v1 < 0) return null
    let v2 = 0
    let v3 = 0
    if (c2 === 61) {
      if (!last || c3 !== 61) return null
    } else {
      if (c2 >= 128) return null
      v2 = B64[c2] ?? -1
      if (v2 < 0) return null
      if (c3 === 61) {
        if (!last) return null
      } else {
        if (c3 >= 128) return null
        v3 = B64[c3] ?? -1
        if (v3 < 0) return null
      }
    }
    out[o] = (v0 << 2) | (v1 >> 4)
    o += 1
    if (o < out.length) {
      out[o] = ((v1 & 0x0f) << 4) | (v2 >> 2)
      o += 1
    }
    if (o < out.length) {
      out[o] = ((v2 & 0x03) << 6) | v3
      o += 1
    }
  }
  return out
}

/** The longest sound the relay will charge for: 48,000 samples a second is the highest Opus/AAC rate. */
const SAMPLES_PER_MS = 48

/** Largest of the header length and the length counted from the packets; refuse either over the limit. */
function settleLength(headerMs: number | null, countedMs: number | null, maxMs: number): number | null {
  const header = headerMs !== null && Number.isFinite(headerMs) && headerMs > 0 ? headerMs : null
  const counted = countedMs !== null && Number.isFinite(countedMs) && countedMs > 0 ? countedMs : null
  if (header !== null && header > maxMs) return null
  if (counted !== null && counted > maxMs) return null
  if (header === null && counted === null) return null
  return Math.max(header ?? 0, counted ?? 0)
}

/** Length in milliseconds the decoder would play: the larger of what the header states and what the packets hold. */
export function measureSoundMs(baseMime: string, bytes: Uint8Array, maxMs = 35_000): number | null {
  if (!Number.isFinite(maxMs) || maxMs <= 0) return null
  let ms: number | null = null
  if (baseMime === 'audio/webm') ms = webmDurationMs(bytes, maxMs)
  else if (baseMime === 'audio/ogg') ms = oggDurationMs(bytes, maxMs)
  else if (baseMime === 'audio/mp4') ms = mp4DurationMs(bytes, maxMs)
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return null
  // 64 kbit/s holds 8 bytes for every measured millisecond and 128 kbit/s (Safari AAC in audio/mp4) holds 16;
  // allow 2 KB of container overhead in both.
  const bytesPerMs = baseMime === 'audio/mp4' ? 16 : 8
  if (bytes.length > ms * bytesPerMs + 2048) return null
  return ms
}

// ---------------------------------------------------------------- Opus packets

/** Samples at 48 kHz a single Opus frame of each configuration (0..31) holds. */
const OPUS_FRAME_SAMPLES: readonly number[] = (() => {
  const silk = [480, 960, 1920, 2880] // 10, 20, 40, 60 ms
  const hybrid = [480, 960] // 10, 20 ms
  const celt = [120, 240, 480, 960] // 2.5, 5, 10, 20 ms
  const table: number[] = []
  for (let config = 0; config < 32; config += 1) {
    if (config < 12) table.push(silk[config % 4] as number)
    else if (config < 16) table.push(hybrid[config % 2] as number)
    else table.push(celt[config % 4] as number)
  }
  return table
})()

/** Samples at 48 kHz the Opus packet whose first (and maybe second) byte is given plays, from its TOC byte. */
function opusPacketSamples(first: number | null, second: number | null, length: number): number | null {
  if (first === null || length <= 0) return null
  const config = first >> 3
  const code = first & 3
  let frames: number
  if (code === 0) frames = 1
  else if (code === 1 || code === 2) frames = 2
  else {
    if (length < 2 || second === null) return null
    frames = second & 0x3f
    if (frames < 1) return null
  }
  const perFrame = OPUS_FRAME_SAMPLES[config]
  if (perFrame === undefined) return null
  return frames * perFrame
}

// ---------------------------------------------------------------- Ogg / Opus

const readU64LE = (bytes: Uint8Array, pos: number): number => {
  const view = new DataView(bytes.buffer, bytes.byteOffset + pos, 8)
  const lo = view.getUint32(0, true)
  const hi = view.getUint32(4, true)
  return hi * 4_294_967_296 + lo
}

const isOggPage = (bytes: Uint8Array, pos: number): boolean =>
  pos + 27 <= bytes.length &&
  bytes[pos] === 0x4f && bytes[pos + 1] === 0x67 && bytes[pos + 2] === 0x67 && bytes[pos + 3] === 0x53

function oggDurationMs(bytes: Uint8Array, maxMs: number): number | null {
  if (bytes.length < 27 || !isOggPage(bytes, 0)) return null
  let offset = 0
  let sawOpusHead = false
  let preSkip = 0
  let maxGranule = -1
  let headerPackets = 0
  let packetOpen = false
  let packetLen = 0
  let packetFirst: number | null = null
  let packetSecond: number | null = null
  let countedSamples = 0
  const maxSamples = SAMPLES_PER_MS * maxMs
  while (offset < bytes.length) {
    if (!isOggPage(bytes, offset)) return null
    if (bytes[offset + 4] !== 0) return null
    const granuleLow = new DataView(bytes.buffer, bytes.byteOffset + offset + 6, 4).getUint32(0, true)
    const granuleHigh = new DataView(bytes.buffer, bytes.byteOffset + offset + 10, 4).getUint32(0, true)
    const unknownGranule = granuleLow === 0xffffffff && granuleHigh === 0xffffffff
    const granule = unknownGranule ? -1 : readU64LE(bytes, offset + 6)
    const continued = ((bytes[offset + 5] ?? 0) & 0x01) !== 0
    if (continued !== packetOpen) return null
    const segments = bytes[offset + 26] ?? 0
    const headerEnd = offset + 27 + segments
    if (headerEnd > bytes.length) return null
    let bodyPos = headerEnd
    const pageEnd = (() => {
      let bodyLength = 0
      for (let i = 0; i < segments; i += 1) bodyLength += bytes[offset + 27 + i] ?? 0
      return headerEnd + bodyLength
    })()
    if (pageEnd > bytes.length) return null
    if (!sawOpusHead) {
      const body = bytes.subarray(headerEnd, pageEnd)
      if (body.length < 19) return null
      const magic = new TextDecoder().decode(body.subarray(0, 8))
      if (magic !== 'OpusHead') return null
      preSkip = (body[10] ?? 0) | ((body[11] ?? 0) << 8)
      sawOpusHead = true
    }
    for (let i = 0; i < segments; i += 1) {
      const segLen = bytes[offset + 27 + i] ?? 0
      if (segLen > pageEnd - bodyPos) return null
      if (segLen > 0) {
        if (packetLen === 0) {
          packetFirst = bytes[bodyPos] ?? null
          if (segLen >= 2) packetSecond = bytes[bodyPos + 1] ?? null
        } else if (packetLen === 1 && packetSecond === null) {
          packetSecond = bytes[bodyPos] ?? null
        }
      }
      packetLen += segLen
      bodyPos += segLen
      if (segLen < 255) {
        // A packet ends here.
        if (headerPackets < 2) {
          const head = bytes.subarray(bodyPos - packetLen, bodyPos)
          const magic = packetLen >= 8 ? new TextDecoder().decode(head.subarray(0, 8)) : ''
          if (headerPackets === 0 && magic !== 'OpusHead') return null
          if (headerPackets === 1 && magic !== 'OpusTags') return null
          headerPackets += 1
        } else {
          const samples = opusPacketSamples(packetFirst, packetSecond, packetLen)
          if (samples === null) return null
          countedSamples += samples
          if (countedSamples > maxSamples) return null
        }
        packetLen = 0
        packetFirst = null
        packetSecond = null
        packetOpen = false
      } else {
        packetOpen = true
      }
    }
    if (sawOpusHead && granule > maxGranule) maxGranule = granule
    if (pageEnd <= offset) return null
    offset = pageEnd
  }
  if (!sawOpusHead || headerPackets < 2 || packetOpen) return null
  const headerSamples = maxGranule - preSkip
  const headerMs = headerSamples > 0 ? (headerSamples * 1000) / 48_000 : null
  const played = countedSamples - preSkip
  const countedMs = played > 0 ? (played * 1000) / 48_000 : null
  return settleLength(headerMs, countedMs, maxMs)
}

// ---------------------------------------------------------------- WebM / EBML

const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3]
const ID_EBML = 0x1a45dfa3
const ID_DOCTYPE = 0x4282
const ID_SEGMENT = 0x18538067
const ID_INFO = 0x1549a966
const ID_TIMECODESCALE = 0x2ad7b1
const ID_DURATION = 0x4489
const ID_TRACKS = 0x1654ae6b
const ID_TRACKENTRY = 0xae
const ID_TRACKNUMBER = 0xd7
const ID_TRACKTYPE = 0x83
const ID_CODECID = 0x86
const ID_DEFAULTDURATION = 0x23e383
const ID_CLUSTER = 0x1f43b675
const ID_TIMECODE = 0xe7
const ID_SIMPLEBLOCK = 0xa3
const ID_BLOCKGROUP = 0xa0
const ID_BLOCK = 0xa1
const ID_BLOCKDURATION = 0x9b

const CLUSTER_CHILD_IDS = new Set([ID_TIMECODE, ID_SIMPLEBLOCK, ID_BLOCKGROUP, 0xa7, 0xab, 0xaf, 0x5854])

interface Vint { value: number; length: number; unknown: boolean }

function readVint(bytes: Uint8Array, pos: number, limit: number, keepMarker: boolean): Vint | null {
  if (pos >= limit) return null
  const first = bytes[pos] as number
  if (first === 0) return null
  let mask = 0x80
  let length = 1
  while ((first & mask) === 0) {
    mask >>= 1
    length += 1
    if (length > 8) return null
  }
  if (pos + length > limit) return null
  if (keepMarker) {
    let value = first
    for (let i = 1; i < length; i += 1) value = value * 256 + (bytes[pos + i] as number)
    return { value, length, unknown: false }
  }
  let value = first & (mask - 1)
  let allOnes = value === mask - 1
  for (let i = 1; i < length; i += 1) {
    const b = bytes[pos + i] as number
    if (b !== 0xff) allOnes = false
    value = value * 256 + b
  }
  return { value, length, unknown: allOnes }
}

interface Element {
  id: number
  headerLen: number
  dataStart: number
  dataEnd: number
  unknown: boolean
}

function readElement(bytes: Uint8Array, pos: number, limit: number): Element | null {
  const id = readVint(bytes, pos, limit, true)
  if (id === null || id.value > 0xffffffff) return null
  const size = readVint(bytes, pos + id.length, limit, false)
  if (size === null) return null
  const headerLen = id.length + size.length
  const dataStart = pos + headerLen
  if (dataStart > limit) return null
  if (size.unknown) return { id: id.value, headerLen, dataStart, dataEnd: limit, unknown: true }
  if (size.value > limit - dataStart) return null
  return { id: id.value, headerLen, dataStart, dataEnd: dataStart + size.value, unknown: false }
}

function readUIntBE(bytes: Uint8Array, start: number, end: number): number | null {
  if (end < start || end - start > 6) return null
  let value = 0
  for (let i = start; i < end; i += 1) value = value * 256 + (bytes[i] as number)
  return value
}

function readFloatBE(bytes: Uint8Array, start: number, end: number): number | null {
  const length = end - start
  if (length !== 4 && length !== 8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, length)
  return length === 4 ? view.getFloat32(0, false) : view.getFloat64(0, false)
}

const readString = (bytes: Uint8Array, start: number, end: number): string =>
  new TextDecoder().decode(bytes.subarray(start, end))

function parseInfo(bytes: Uint8Array, start: number, end: number): { scaleNs: number; durationUnits: number | null } | null {
  let scaleNs = 1_000_000
  let durationUnits: number | null = null
  let pos = start
  while (pos < end) {
    const el = readElement(bytes, pos, end)
    if (el === null || el.dataEnd <= pos) return null
    if (el.id === ID_TIMECODESCALE) {
      const value = readUIntBE(bytes, el.dataStart, el.dataEnd)
      if (value !== null && value > 0) scaleNs = value
    } else if (el.id === ID_DURATION) {
      const value = readFloatBE(bytes, el.dataStart, el.dataEnd)
      if (value !== null && value > 0) durationUnits = value
    }
    pos = el.dataEnd
  }
  return { scaleNs, durationUnits }
}

interface WebmTracks {
  audioTracks: Map<number, string>
  defaultDurationMs: number
}

function parseTracks(bytes: Uint8Array, start: number, end: number): WebmTracks | null {
  const result: WebmTracks = { audioTracks: new Map(), defaultDurationMs: 0 }
  let pos = start
  while (pos < end) {
    const entry = readElement(bytes, pos, end)
    if (entry === null || entry.dataEnd <= pos) return null
    if (entry.id === ID_TRACKENTRY) {
      let number: number | null = null
      let type: number | null = null
      let codec = ''
      let defaultNs: number | null = null
      let p = entry.dataStart
      while (p < entry.dataEnd) {
        const child = readElement(bytes, p, entry.dataEnd)
        if (child === null || child.dataEnd <= p) return null
        if (child.id === ID_TRACKNUMBER) number = readUIntBE(bytes, child.dataStart, child.dataEnd)
        else if (child.id === ID_TRACKTYPE) type = readUIntBE(bytes, child.dataStart, child.dataEnd)
        else if (child.id === ID_CODECID) codec = readString(bytes, child.dataStart, child.dataEnd)
        else if (child.id === ID_DEFAULTDURATION) defaultNs = readUIntBE(bytes, child.dataStart, child.dataEnd)
        p = child.dataEnd
      }
      if (type === 2 && number !== null) {
        result.audioTracks.set(number, codec)
        if (defaultNs !== null && defaultNs > 0) result.defaultDurationMs = defaultNs / 1_000_000
      }
    }
    pos = entry.dataEnd
  }
  return result
}

interface BlockInfo {
  track: number
  relative: number
  frameStart: number
  frameLength: number
  lacing: number
}

function blockInfo(bytes: Uint8Array, start: number, end: number): BlockInfo | null {
  const track = readVint(bytes, start, end, false)
  if (track === null) return null
  const at = start + track.length
  if (at + 3 > end) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, 2)
  const flags = bytes[at + 2] ?? 0
  return {
    track: track.value,
    relative: view.getInt16(0, false),
    frameStart: at + 3,
    frameLength: end - (at + 3),
    lacing: (flags >> 1) & 3,
  }
}

interface WebmState {
  maxUnits: number
  sawBlock: boolean
  hasExplicitDuration: boolean
  countedSamples: number
  invalid: boolean
}

function countBlockPacket(bytes: Uint8Array, info: BlockInfo, state: WebmState): void {
  if (info.lacing !== 0) {
    state.invalid = true
    return
  }
  const samples = opusPacketSamples(
    info.frameLength > 0 ? bytes[info.frameStart] ?? null : null,
    info.frameLength > 1 ? bytes[info.frameStart + 1] ?? null : null,
    info.frameLength,
  )
  if (samples === null) {
    state.invalid = true
    return
  }
  state.countedSamples += samples
}

function parseCluster(
  bytes: Uint8Array,
  start: number,
  limit: number,
  unknown: boolean,
  knownEnd: number,
  state: WebmState,
  tracks: WebmTracks,
): { nextPos: number } {
  let pos = start
  let clusterTimecode = 0
  const end = unknown ? limit : Math.min(knownEnd, limit)
  while (pos < end) {
    const el = readElement(bytes, pos, end)
    if (el === null || el.dataEnd <= pos) {
      state.invalid = true
      return { nextPos: pos }
    }
    if (unknown && !CLUSTER_CHILD_IDS.has(el.id)) break
    if (el.id === ID_TIMECODE) {
      const value = readUIntBE(bytes, el.dataStart, el.dataEnd)
      if (value !== null) clusterTimecode = value
    } else if (el.id === ID_SIMPLEBLOCK) {
      const info = blockInfo(bytes, el.dataStart, el.dataEnd)
      if (info === null) {
        state.invalid = true
        return { nextPos: pos }
      }
      if (tracks.audioTracks.has(info.track)) {
        const ts = clusterTimecode + info.relative
        if (!state.sawBlock || ts > state.maxUnits) state.maxUnits = ts
        state.sawBlock = true
        countBlockPacket(bytes, info, state)
        if (state.invalid) return { nextPos: pos }
      }
    } else if (el.id === ID_BLOCKGROUP) {
      let blockTs: number | null = null
      let blockDur: number | null = null
      let block: BlockInfo | null = null
      let p = el.dataStart
      while (p < el.dataEnd) {
        const child = readElement(bytes, p, el.dataEnd)
        if (child === null || child.dataEnd <= p) {
          state.invalid = true
          return { nextPos: pos }
        }
        if (child.id === ID_BLOCK) {
          const info = blockInfo(bytes, child.dataStart, child.dataEnd)
          if (info === null) {
            state.invalid = true
            return { nextPos: pos }
          }
          if (tracks.audioTracks.has(info.track)) {
            blockTs = clusterTimecode + info.relative
            block = info
          }
        } else if (child.id === ID_BLOCKDURATION) {
          blockDur = readUIntBE(bytes, child.dataStart, child.dataEnd)
        }
        p = child.dataEnd
      }
      if (blockTs !== null && block !== null) {
        const endUnits = blockTs + (blockDur ?? 0)
        if (!state.sawBlock || endUnits > state.maxUnits) state.maxUnits = endUnits
        state.sawBlock = true
        if (blockDur !== null) state.hasExplicitDuration = true
        countBlockPacket(bytes, block, state)
        if (state.invalid) return { nextPos: pos }
      }
    }
    pos = el.dataEnd
  }
  if (!unknown && pos !== end) state.invalid = true
  return { nextPos: pos }
}

function webmDurationMs(bytes: Uint8Array, maxMs: number): number | null {
  if (bytes.length < 4) return null
  for (let i = 0; i < 4; i += 1) if (bytes[i] !== EBML_MAGIC[i]) return null
  const header = readElement(bytes, 0, bytes.length)
  if (header === null || header.id !== ID_EBML || header.unknown) return null
  let docType = ''
  let p = header.dataStart
  while (p < header.dataEnd) {
    const el = readElement(bytes, p, header.dataEnd)
    if (el === null || el.dataEnd <= p) return null
    if (el.id === ID_DOCTYPE) docType = readString(bytes, el.dataStart, el.dataEnd)
    p = el.dataEnd
  }
  if (docType !== 'webm') return null

  let segment: Element | null = null
  let top = header.dataEnd
  while (top < bytes.length) {
    const el = readElement(bytes, top, bytes.length)
    if (el === null || el.dataEnd <= top) return null
    if (el.id === ID_SEGMENT) {
      segment = el
      break
    }
    top = el.dataEnd
  }
  if (segment === null) return null
  const segEnd = segment.unknown ? bytes.length : segment.dataEnd

  let scaleNs = 1_000_000
  let durationUnits: number | null = null
  let tracks: WebmTracks = { audioTracks: new Map(), defaultDurationMs: 0 }
  let tracksSeen = false
  const state: WebmState = {
    maxUnits: 0, sawBlock: false, hasExplicitDuration: false, countedSamples: 0, invalid: false,
  }
  let pos = segment.dataStart
  while (pos < segEnd) {
    const el = readElement(bytes, pos, segEnd)
    if (el === null || el.dataEnd <= pos) return null
    if (el.id === ID_INFO) {
      const info = parseInfo(bytes, el.dataStart, el.dataEnd)
      if (info === null) return null
      scaleNs = info.scaleNs
      if (info.durationUnits !== null) durationUnits = info.durationUnits
    } else if (el.id === ID_TRACKS) {
      if (tracksSeen) return null
      const parsedTracks = parseTracks(bytes, el.dataStart, el.dataEnd)
      if (parsedTracks === null) return null
      tracks = parsedTracks
      tracksSeen = true
    } else if (el.id === ID_CLUSTER) {
      if (!tracksSeen) return null
      const cluster = parseCluster(bytes, el.dataStart, segEnd, el.unknown, el.dataEnd, state, tracks)
      if (state.invalid || cluster.nextPos <= pos) return null
      pos = el.unknown ? cluster.nextPos : el.dataEnd
      continue
    }
    pos = el.dataEnd
  }
  if (!tracksSeen || state.invalid) return null
  // Exactly one sound track, and it must be Opus.
  if (tracks.audioTracks.size !== 1) return null
  const codec = [...tracks.audioTracks.values()][0] ?? ''
  if (codec !== 'A_OPUS' && !codec.startsWith('A_OPUS/')) return null
  // A declared duration is only trusted when sound blocks back it up.
  if (durationUnits !== null && !state.sawBlock) return null

  const candidates: number[] = []
  if (durationUnits !== null && durationUnits > 0) candidates.push((durationUnits * scaleNs) / 1_000_000)
  if (state.sawBlock) {
    const defaultUnits = state.hasExplicitDuration ? 0 : tracks.defaultDurationMs / (scaleNs / 1_000_000)
    candidates.push(((state.maxUnits + defaultUnits) * scaleNs) / 1_000_000)
  }
  const headerMs = candidates.length > 0 ? Math.max(...candidates) : null
  const countedMs = state.countedSamples > 0 ? (state.countedSamples * 1000) / 48_000 : null
  return settleLength(headerMs, countedMs, maxMs)
}

// ---------------------------------------------------------------- MP4 / ISO BMFF

interface Box {
  start: number
  type: string
  payloadStart: number
  end: number
}

function readBox(bytes: Uint8Array, pos: number, limit: number): Box | null {
  if (pos + 8 > limit) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset + pos, limit - pos)
  let size = view.getUint32(0, false)
  const type = String.fromCharCode(bytes[pos + 4] ?? 0, bytes[pos + 5] ?? 0, bytes[pos + 6] ?? 0, bytes[pos + 7] ?? 0)
  let header = 8
  if (size === 1) {
    if (pos + 16 > limit) return null
    const hi = view.getUint32(8, false)
    const lo = view.getUint32(12, false)
    if (hi > 0) return null
    size = lo
    header = 16
  } else if (size === 0) {
    size = limit - pos
  }
  if (size < header || pos + size > limit) return null
  return { start: pos, type, payloadStart: pos + header, end: pos + size }
}

function eachBox(bytes: Uint8Array, start: number, end: number, visit: (box: Box) => boolean | void): boolean {
  let pos = start
  while (pos < end) {
    const box = readBox(bytes, pos, end)
    if (box === null) return false
    if (visit(box) === false) return false
    pos = box.end
  }
  return pos === end
}

const boxText = (bytes: Uint8Array, box: Box): string =>
  String.fromCharCode(
    bytes[box.payloadStart] ?? 0, bytes[box.payloadStart + 1] ?? 0,
    bytes[box.payloadStart + 2] ?? 0, bytes[box.payloadStart + 3] ?? 0,
  )

const MP4_BRANDS = new Set(['isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'M4A ', 'M4B ', 'f4a '])

type Mp4Codec = 'aac' | 'opus'

interface Mp4Track {
  id: number
  audio: boolean
  codec: Mp4Codec | null
  unknownFormat: boolean
  sampleRate: number
  timescale: number
  duration: number
  fragmentEnd: number
  stszCount: number | null
  stszBytes: number | null
  trexDuration: number | null
  trexSize: number | null
}

function readTimedBox(bytes: Uint8Array, box: Box): { timescale: number; duration: number } | null {
  if (box.payloadStart + 4 > box.end) return null
  const version = bytes[box.payloadStart] ?? 0
  if (version === 0) {
    if (box.payloadStart + 20 > box.end) return null
    const view = new DataView(bytes.buffer, bytes.byteOffset + box.payloadStart, 20)
    return { timescale: view.getUint32(12, false), duration: view.getUint32(16, false) }
  }
  if (version === 1) {
    if (box.payloadStart + 32 > box.end) return null
    const view = new DataView(bytes.buffer, bytes.byteOffset + box.payloadStart, 32)
    const timescale = view.getUint32(20, false)
    const hi = view.getUint32(24, false)
    const lo = view.getUint32(28, false)
    return { timescale, duration: hi * 4_294_967_296 + lo }
  }
  return null
}

const AAC_SAMPLE_RATES = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000, 7_350]

function readDescriptorLength(bytes: Uint8Array, pos: number, end: number): { length: number; next: number } | null {
  let length = 0
  for (let i = 0; i < 4; i += 1) {
    if (pos >= end) return null
    const b = bytes[pos] as number
    pos += 1
    length = length * 128 + (b & 0x7f)
    if ((b & 0x80) === 0) return { length, next: pos }
  }
  return null
}

/** Sample rate from an AudioSpecificConfig (the payload of descriptor tag 5). */
function ascSampleRate(bytes: Uint8Array, start: number, end: number): number | null {
  let bit = 0
  const readBits = (count: number): number | null => {
    let value = 0
    for (let i = 0; i < count; i += 1) {
      const bytePos = start + Math.floor(bit / 8)
      if (bytePos >= end) return null
      const b = bytes[bytePos] as number
      value = value * 2 + ((b >> (7 - (bit % 8))) & 1)
      bit += 1
    }
    return value
  }
  const objectType = readBits(5)
  if (objectType === null) return null
  if (objectType === 31 && readBits(6) === null) return null
  const index = readBits(4)
  if (index === null) return null
  if (index === 15) return readBits(24)
  return AAC_SAMPLE_RATES[index] ?? null
}

function descriptorRate(bytes: Uint8Array, start: number, end: number, depth: number): number | null {
  if (depth > 4) return null
  let pos = start
  while (pos < end) {
    const tag = bytes[pos] as number
    pos += 1
    const head = readDescriptorLength(bytes, pos, end)
    if (head === null) return null
    pos = head.next
    const payloadStart = pos
    const payloadEnd = payloadStart + head.length
    if (payloadEnd > end) return null
    if (tag === 0x03) {
      if (head.length < 3) return null
      const flags = bytes[payloadStart + 2] as number
      let p = payloadStart + 3
      if (flags & 0x80) p += 2
      if (flags & 0x40) {
        if (p >= payloadEnd) return null
        p += 1 + (bytes[p] as number)
      }
      if (flags & 0x20) p += 2
      if (p > payloadEnd) return null
      const found = descriptorRate(bytes, p, payloadEnd, depth + 1)
      if (found !== null) return found
    } else if (tag === 0x04) {
      if (head.length < 13) return null
      const found = descriptorRate(bytes, payloadStart + 13, payloadEnd, depth + 1)
      if (found !== null) return found
    } else if (tag === 0x05) {
      return ascSampleRate(bytes, payloadStart, payloadEnd)
    }
    pos = payloadEnd
  }
  return null
}

function parseEsdsRate(bytes: Uint8Array, box: Box): number | null {
  if (box.payloadStart + 4 > box.end) return null
  if (bytes[box.payloadStart] !== 0) return null
  return descriptorRate(bytes, box.payloadStart + 4, box.end, 0)
}

function parseStsd(bytes: Uint8Array, box: Box, track: Mp4Track): void {
  if (box.payloadStart + 8 > box.end) {
    track.unknownFormat = true
    return
  }
  const count = new DataView(bytes.buffer, bytes.byteOffset + box.payloadStart + 4, 4).getUint32(0, false)
  let pos = box.payloadStart + 8
  let found = 0
  for (let i = 0; i < count; i += 1) {
    const sample = readBox(bytes, pos, box.end)
    if (sample === null) {
      track.unknownFormat = true
      return
    }
    found += 1
    let codec: Mp4Codec | null = null
    if (sample.type === 'mp4a') {
      codec = 'aac'
      if (sample.payloadStart + 28 > sample.end) {
        track.unknownFormat = true
        return
      }
      const version = new DataView(bytes.buffer, bytes.byteOffset + sample.payloadStart + 8, 2).getUint16(0, false)
      if (version !== 0 && version !== 1) {
        track.unknownFormat = true
        return
      }
      const rateField = new DataView(bytes.buffer, bytes.byteOffset + sample.payloadStart + 24, 4).getUint32(0, false)
      const hz = Math.floor(rateField / 65_536)
      if (hz !== 44_100 && hz !== 48_000) {
        track.unknownFormat = true
        return
      }
      const childStart = sample.payloadStart + 28 + (version === 1 ? 16 : 0)
      if (childStart > sample.end) {
        track.unknownFormat = true
        return
      }
      const esdsBoxes: Box[] = []
      const childrenOk = eachBox(bytes, childStart, sample.end, (child) => {
        if (child.type === 'esds') esdsBoxes.push(child)
      })
      if (!childrenOk || esdsBoxes.length !== 1) {
        track.unknownFormat = true
        return
      }
      const configRate = parseEsdsRate(bytes, esdsBoxes[0] as Box)
      if (configRate === null || configRate !== hz) {
        track.unknownFormat = true
        return
      }
      track.sampleRate = hz
    } else if (sample.type === 'Opus' || sample.type === 'opus') {
      codec = 'opus'
      track.sampleRate = 48_000
    }
    if (codec === null) {
      track.unknownFormat = true
      return
    }
    if (track.codec !== null && track.codec !== codec) {
      track.unknownFormat = true
      return
    }
    track.codec = codec
    pos = sample.end
  }
  if (found === 0 || found !== count || pos !== box.end) track.unknownFormat = true
}

function parseStsz(bytes: Uint8Array, box: Box, track: Mp4Track): void {
  if (box.payloadStart + 12 > box.end) {
    track.unknownFormat = true
    return
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset + box.payloadStart, box.end - box.payloadStart)
  const sampleSize = view.getUint32(4, false)
  const count = view.getUint32(8, false)
  if (sampleSize === 0) {
    if (count * 4 > box.end - (box.payloadStart + 12)) {
      // A table larger than the box is damage, not a real sample count.
      track.unknownFormat = true
      return
    }
    let total = 0
    for (let i = 0; i < count; i += 1) total += view.getUint32(12 + i * 4, false)
    track.stszBytes = total
  } else {
    track.stszBytes = count * sampleSize
  }
  track.stszCount = count
}

function parseTrak(bytes: Uint8Array, box: Box): Mp4Track {
  const track: Mp4Track = {
    id: 0, audio: false, codec: null, unknownFormat: false, sampleRate: 0, timescale: 0, duration: 0,
    fragmentEnd: 0, stszCount: null, stszBytes: null, trexDuration: null, trexSize: null,
  }
  if (!eachBox(bytes, box.payloadStart, box.end, (child) => {
    if (child.type === 'tkhd') {
      if (child.payloadStart + 4 > child.end) return
      const version = bytes[child.payloadStart] ?? 0
      const off = child.payloadStart + 4 + (version === 1 ? 16 : 8)
      if (off + 4 <= child.end) track.id = new DataView(bytes.buffer, bytes.byteOffset + off, 4).getUint32(0, false)
    } else if (child.type === 'mdia') {
      if (!eachBox(bytes, child.payloadStart, child.end, (mdia) => {
        if (mdia.type === 'mdhd') {
          const timed = readTimedBox(bytes, mdia)
          if (timed !== null) {
            track.timescale = timed.timescale
            track.duration = timed.duration
          }
        } else if (mdia.type === 'hdlr') {
          if (mdia.payloadStart + 12 <= mdia.end) {
            track.audio = boxText(bytes, { start: mdia.start, type: '', payloadStart: mdia.payloadStart + 8, end: mdia.end }) === 'soun'
          }
        } else if (mdia.type === 'minf') {
          if (!eachBox(bytes, mdia.payloadStart, mdia.end, (minf) => {
            if (minf.type !== 'stbl') return
            if (!eachBox(bytes, minf.payloadStart, minf.end, (stbl) => {
              if (stbl.type === 'stsd') parseStsd(bytes, stbl, track)
              else if (stbl.type === 'stsz') parseStsz(bytes, stbl, track)
            })) track.unknownFormat = true
          })) track.unknownFormat = true
        }
      })) track.unknownFormat = true
    }
  })) track.unknownFormat = true
  return track
}

interface TrexDefaults {
  duration: number
  size: number
}

function parseMoov(bytes: Uint8Array, box: Box): { movieMs: number | null; tracks: Mp4Track[] } | null {
  const tracks: Mp4Track[] = []
  const trex = new Map<number, TrexDefaults>()
  let movieMs: number | null = null
  let ok = true
  if (!eachBox(bytes, box.payloadStart, box.end, (child) => {
    if (child.type === 'mvhd') {
      const timed = readTimedBox(bytes, child)
      if (timed !== null && timed.timescale > 0 && timed.duration > 0) {
        movieMs = (timed.duration / timed.timescale) * 1000
      }
    } else if (child.type === 'trak') {
      tracks.push(parseTrak(bytes, child))
    } else if (child.type === 'mvex') {
      if (!eachBox(bytes, child.payloadStart, child.end, (mvex) => {
        if (mvex.type !== 'trex' || mvex.payloadStart + 24 > mvex.end) return
        const view = new DataView(bytes.buffer, bytes.byteOffset + mvex.payloadStart + 4, 20)
        const id = view.getUint32(0, false)
        trex.set(id, { duration: view.getUint32(8, false), size: view.getUint32(12, false) })
      })) ok = false
    }
  })) ok = false
  if (!ok) return null
  for (const track of tracks) {
    const defaults = trex.get(track.id)
    if (defaults !== undefined) {
      track.trexDuration = defaults.duration
      track.trexSize = defaults.size
    }
  }
  return { movieMs, tracks }
}

interface FragmentCount {
  aacFrames: number
  opusSamples: number
  sampleBytes: number
  refused: boolean
}

interface MdatRange {
  start: number
  end: number
}

function inMdat(mdats: readonly MdatRange[], start: number, length: number): boolean {
  return mdats.some((mdat) => start >= mdat.start && start + length <= mdat.end)
}

function parseTraf(
  bytes: Uint8Array,
  box: Box,
  moofStart: number,
  track: Mp4Track,
  acc: FragmentCount,
  maxMs: number,
  mdats: readonly MdatRange[],
  totalMdatBytes: number,
): void {
  const children: Box[] = []
  if (!eachBox(bytes, box.payloadStart, box.end, (child) => {
    children.push(child)
  })) {
    acc.refused = true
    return
  }
  let trackId = 0
  let tfhdDefaultDuration: number | null = null
  let tfhdDefaultSize: number | null = null
  let baseDataOffset: number | null = null
  let baseTime: number | null = null
  for (const child of children) {
    if (child.type === 'tfhd') {
      if (child.payloadStart + 8 > child.end) {
        acc.refused = true
        return
      }
      const flags = ((bytes[child.payloadStart + 1] ?? 0) << 16)
        | ((bytes[child.payloadStart + 2] ?? 0) << 8) | (bytes[child.payloadStart + 3] ?? 0)
      let off = child.payloadStart + 4
      trackId = new DataView(bytes.buffer, bytes.byteOffset + off, 4).getUint32(0, false)
      off += 4
      if (flags & 0x000001) {
        if (off + 8 > child.end) {
          acc.refused = true
          return
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset + off, 8)
        baseDataOffset = view.getUint32(0, false) * 4_294_967_296 + view.getUint32(4, false)
        off += 8
      }
      if (flags & 0x000002) {
        if (off + 4 > child.end) {
          acc.refused = true
          return
        }
        off += 4
      }
      if (flags & 0x000008) {
        if (off + 4 > child.end) {
          acc.refused = true
          return
        }
        tfhdDefaultDuration = new DataView(bytes.buffer, bytes.byteOffset + off, 4).getUint32(0, false)
        off += 4
      }
      if (flags & 0x000010) {
        if (off + 4 > child.end) {
          acc.refused = true
          return
        }
        tfhdDefaultSize = new DataView(bytes.buffer, bytes.byteOffset + off, 4).getUint32(0, false)
      }
    } else if (child.type === 'tfdt') {
      if (child.payloadStart + 4 > child.end) return
      const version = bytes[child.payloadStart] ?? 0
      if (version === 0 && child.payloadStart + 8 <= child.end) {
        baseTime = new DataView(bytes.buffer, bytes.byteOffset + child.payloadStart + 4, 4).getUint32(0, false)
      } else if (version === 1 && child.payloadStart + 12 <= child.end) {
        const view = new DataView(bytes.buffer, bytes.byteOffset + child.payloadStart + 4, 8)
        baseTime = view.getUint32(0, false) * 4_294_967_296 + view.getUint32(4, false)
      }
    }
  }
  if (acc.refused) return
  if (trackId !== track.id) {
    acc.refused = true
    return
  }

  let durationSum = 0
  let durationKnown = true
  const maxSamples = SAMPLES_PER_MS * maxMs
  const defaultDuration = tfhdDefaultDuration ?? track.trexDuration
  const defaultSize = tfhdDefaultSize ?? track.trexSize

  for (const child of children) {
    if (child.type !== 'trun') continue
    if (child.payloadStart + 8 > child.end) {
      acc.refused = true
      return
    }
    const version = bytes[child.payloadStart] ?? 0
    const flags = ((bytes[child.payloadStart + 1] ?? 0) << 16)
      | ((bytes[child.payloadStart + 2] ?? 0) << 8) | (bytes[child.payloadStart + 3] ?? 0)
    let off = child.payloadStart + 4
    const count = new DataView(bytes.buffer, bytes.byteOffset + off, 4).getUint32(0, false)
    off += 4
    let dataOffset: number | null = null
    if (flags & 0x1) {
      if (off + 4 > child.end) {
        acc.refused = true
        return
      }
      dataOffset = new DataView(bytes.buffer, bytes.byteOffset + off, 4).getInt32(0, false)
      off += 4
    }
    if (flags & 0x4) {
      if (off + 4 > child.end) {
        acc.refused = true
        return
      }
      off += 4
    }
    const hasDuration = (flags & 0x100) !== 0
    const hasSize = (flags & 0x200) !== 0
    const hasFlags = (flags & 0x400) !== 0
    const hasCto = (flags & 0x800) !== 0
    const ctoBytes = version === 0 ? 4 : 8
    const perSample = (hasDuration ? 4 : 0) + (hasSize ? 4 : 0) + (hasFlags ? 4 : 0) + (hasCto ? ctoBytes : 0)
    // Never trust a count the bytes cannot hold, and never loop over one.
    if (count > maxSamples) {
      acc.refused = true
      return
    }
    if (perSample > 0 && count * perSample > child.end - off) {
      acc.refused = true
      return
    }
    if (track.codec === 'aac') {
      acc.aacFrames += count
      if (acc.aacFrames * 1024 > maxSamples) {
        acc.refused = true
        return
      }
      if (count > 0) {
        let sampleBytes = 0
        if (!hasSize) {
          if (defaultSize === null || defaultSize <= 0) {
            acc.refused = true
            return
          }
          sampleBytes = count * defaultSize
        } else {
          let cur = off + (hasDuration ? 4 : 0)
          for (let i = 0; i < count; i += 1) {
            const size = new DataView(bytes.buffer, bytes.byteOffset + cur, 4).getUint32(0, false)
            if (size <= 0) {
              acc.refused = true
              return
            }
            sampleBytes += size
            cur += perSample
          }
        }
        if (sampleBytes > totalMdatBytes - acc.sampleBytes) {
          acc.refused = true
          return
        }
        if (dataOffset !== null) {
          const start = (baseDataOffset ?? moofStart) + dataOffset
          if (start < 0 || !inMdat(mdats, start, sampleBytes)) {
            acc.refused = true
            return
          }
        }
        acc.sampleBytes += sampleBytes
      }
      if (hasDuration) {
        let cur = off
        for (let i = 0; i < count; i += 1) {
          durationSum += new DataView(bytes.buffer, bytes.byteOffset + cur, 4).getUint32(0, false)
          cur += perSample
        }
      } else if (defaultDuration !== null) {
        durationSum += count * defaultDuration
      } else if (count > 0) {
        durationKnown = false
      }
      continue
    }
    if (track.codec !== 'opus') {
      acc.refused = true
      return
    }
    if (dataOffset === null) {
      acc.refused = true
      return
    }
    const start = (baseDataOffset ?? moofStart) + dataOffset
    if (start < 0 || start > bytes.length) {
      acc.refused = true
      return
    }
    if (!hasSize && (defaultSize === null || defaultSize <= 0)) {
      acc.refused = true
      return
    }
    if (!hasDuration && defaultDuration === null && count > 0) durationKnown = false
    else if (!hasDuration) durationSum += count * (defaultDuration as number)
    let cur = off
    let dataPos = start
    for (let i = 0; i < count; i += 1) {
      let size = defaultSize
      if (hasSize) size = new DataView(bytes.buffer, bytes.byteOffset + cur + (hasDuration ? 4 : 0), 4).getUint32(0, false)
      if (hasDuration) durationSum += new DataView(bytes.buffer, bytes.byteOffset + cur, 4).getUint32(0, false)
      cur += perSample
      if (size === null || size <= 0 || !inMdat(mdats, dataPos, size)) {
        acc.refused = true
        return
      }
      const samples = opusPacketSamples(
        bytes[dataPos] ?? null,
        size > 1 ? bytes[dataPos + 1] ?? null : null,
        size,
      )
      if (samples === null || acc.opusSamples + samples > maxSamples) {
        acc.refused = true
        return
      }
      acc.opusSamples += samples
      dataPos += size
    }
  }
  if (acc.refused) return
  if (durationKnown && durationSum > 0) {
    const base = baseTime ?? track.fragmentEnd
    const end = base + durationSum
    if (end > track.fragmentEnd) track.fragmentEnd = end
  }
}

function mp4DurationMs(bytes: Uint8Array, maxMs: number): number | null {
  let ftypBrands: string[] | null = null
  let ftypSeen = false
  let moov: { movieMs: number | null; tracks: Mp4Track[] } | null = null
  let moovSeen = false
  const moofs: Box[] = []
  const mdats: MdatRange[] = []
  const topOk = eachBox(bytes, 0, bytes.length, (box) => {
    if (box.type === 'ftyp') {
      if (ftypSeen) return false
      ftypSeen = true
      if (box.payloadStart + 8 > box.end) return false
      const brands: string[] = [boxText(bytes, box)]
      const minorEnd = box.payloadStart + 8
      for (let p = minorEnd; p + 4 <= box.end; p += 4) {
        brands.push(String.fromCharCode(
          bytes[p] ?? 0, bytes[p + 1] ?? 0, bytes[p + 2] ?? 0, bytes[p + 3] ?? 0,
        ))
      }
      ftypBrands = brands
    } else if (box.type === 'moov') {
      if (moovSeen) return false
      moovSeen = true
      const parsed = parseMoov(bytes, box)
      if (parsed === null) return false
      moov = parsed
    } else if (box.type === 'moof') {
      moofs.push(box)
    } else if (box.type === 'mdat') {
      mdats.push({ start: box.payloadStart, end: box.end })
    }
  })
  if (!topOk || ftypBrands === null || moov === null) return null
  const brands = ftypBrands as string[]
  if (!brands.some((brand) => MP4_BRANDS.has(brand))) return null
  const parsedMoov = moov as { movieMs: number | null; tracks: Mp4Track[] }

  const soundTracks = parsedMoov.tracks.filter((track) => track.audio)
  if (soundTracks.length !== 1) return null
  const track = soundTracks[0] as Mp4Track
  if (track.codec === null || track.unknownFormat) return null
  // A file cannot both describe its samples in a sample table and deliver them in fragments.
  if (moofs.length > 0 && ((track.stszCount ?? 0) > 0 || (track.stszBytes ?? 0) > 0)) return null

  let totalMdatBytes = 0
  for (const mdat of mdats) totalMdatBytes += mdat.end - mdat.start

  const acc: FragmentCount = { aacFrames: 0, opusSamples: 0, sampleBytes: 0, refused: false }
  for (const moof of moofs) {
    const ok = eachBox(bytes, moof.payloadStart, moof.end, (child) => {
      if (child.type !== 'traf') return
      parseTraf(bytes, child, moof.start, track, acc, maxMs, mdats, totalMdatBytes)
    })
    if (!ok || acc.refused) return null
  }

  const headerCandidates: number[] = []
  if (parsedMoov.movieMs !== null) headerCandidates.push(parsedMoov.movieMs)
  if (track.timescale > 0 && track.duration > 0) headerCandidates.push((track.duration / track.timescale) * 1000)
  if (track.timescale > 0 && track.fragmentEnd > 0) headerCandidates.push((track.fragmentEnd / track.timescale) * 1000)
  const headerMs = headerCandidates.length > 0 ? Math.max(...headerCandidates) : null

  if (track.codec === 'aac') {
    let frames: number
    if (moofs.length > 0) {
      frames = acc.aacFrames
    } else {
      if (track.stszCount === null || track.stszBytes === null) return null
      if (track.stszBytes > totalMdatBytes) return null
      frames = track.stszCount
    }
    if (frames <= 0) return null
    const totalSamples = frames * 1024
    if (totalSamples > SAMPLES_PER_MS * maxMs) return null
    const rate = track.sampleRate
    if (rate !== 44_100 && rate !== 48_000) return null
    return settleLength(headerMs, (totalSamples * 1000) / rate, maxMs)
  }
  if (acc.opusSamples <= 0) return null
  return settleLength(headerMs, (acc.opusSamples * 1000) / 48_000, maxMs)
}
