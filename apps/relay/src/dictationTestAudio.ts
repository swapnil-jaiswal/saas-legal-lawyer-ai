// Invented sound containers for the dictation tests: tiny valid WebM/Opus, Ogg/Opus and MP4/AAC or Opus headers
// carrying a chosen length. No real audio, no network, no package.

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

/** A single-frame Opus TOC byte for a frame of this length. */
const packetTocFor = (ms: number): number => {
  if (ms === 2.5) return 16 << 3
  if (ms === 5) return 17 << 3
  if (ms === 10) return 18 << 3
  if (ms === 20) return 31 << 3
  if (ms === 40) return 2 << 3
  if (ms === 60) return 3 << 3
  return 31 << 3
}

const simpleBlock = (track: number, relativeMs: number, packetMs: number, laced = false): Uint8Array => {
  const out = new Uint8Array(7)
  out[0] = 0x80 | track
  new DataView(out.buffer).setInt16(1, relativeMs, false)
  out[3] = laced ? 0x82 : 0x80
  out[4] = packetTocFor(packetMs)
  out[5] = 0xaa
  out[6] = 0xbb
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
  /** Every block says time 0 while still holding its packet (the header lies low). */
  forgeTimecodes?: boolean
  /** Add a second Opus sound track (the relay refuses it). */
  extraSoundTrack?: boolean
  /** Put the clusters before the Tracks element. */
  clustersBeforeTracks?: boolean
  /** Repeat the Tracks element. */
  secondTracks?: boolean
  /** Mark every block as laced (lacing is not read). */
  laced?: boolean
  /** End the first cluster with a truncated, unreadable element. */
  brokenClusterTail?: boolean
  /** Add a Void element of this many bytes inside the segment. */
  paddingBytes?: number
}

export function buildWebm(options: WebmOptions): Uint8Array {
  const header = ebml(0x1a45dfa3, ebml(0x4282, bytesOf(options.docType ?? 'webm')))
  const infoParts: Uint8Array[] = [ebmlUint(0x2ad7b1, 1_000_000)]
  if (options.containerDurationMs !== undefined) infoParts.push(ebml(0x4489, float64(options.containerDurationMs)))
  const info = ebml(0x1549a966, concat(infoParts))

  const frame = options.defaultDurationMs ?? 20
  const trackParts = (number: number): Uint8Array => {
    const parts: Uint8Array[] = [
      ebmlUint(0xd7, number),
      ebmlUint(0x83, 2),
      ebml(0x86, bytesOf(options.codec ?? 'A_OPUS')),
    ]
    if (options.defaultDurationMs !== undefined) {
      parts.push(ebmlUint(0x23e383, options.defaultDurationMs * 1_000_000))
    }
    return ebml(0xae, concat(parts))
  }
  const entries = [trackParts(1)]
  if (options.extraSoundTrack === true) entries.push(trackParts(2))
  const tracks = ebml(0x1654ae6b, concat(entries))

  const clusterParts: Uint8Array[] = []
  if (options.noClusters !== true) {
    const lastTs = Math.max(0, options.durationMs - frame)
    const chunkMs = 30_000
    for (let start = 0; start <= lastTs; start += chunkMs) {
      const clusterEnd = Math.min(lastTs, start + chunkMs - 1)
      const blocks: Uint8Array[] = []
      for (let ts = start; ts <= clusterEnd; ts += Math.max(1, frame)) {
        const relative = options.forgeTimecodes === true ? 0 : ts - start
        blocks.push(ebml(0xa3, simpleBlock(1, relative, frame, options.laced === true)))
      }
      if (blocks.length === 0) blocks.push(ebml(0xa3, simpleBlock(1, 0, frame, options.laced === true)))
      if (clusterParts.length === 0 && options.brokenClusterTail === true) {
        // A SimpleBlock id whose size claims 127 bytes that are not there.
        blocks.push(Uint8Array.of(0xa3, 0x7f))
      }
      const body = concat([ebmlUint(0xe7, start), ...blocks])
      clusterParts.push(options.unknownClusterSize ? ebmlUnknown(0x1f43b675, body) : ebml(0x1f43b675, body))
      if (clusterEnd >= lastTs) break
    }
  }
  const segmentParts: Uint8Array[] = options.clustersBeforeTracks === true
    ? [info, ...clusterParts, tracks]
    : [info, tracks, ...clusterParts]
  if (options.secondTracks === true) segmentParts.push(tracks)
  if (options.paddingBytes !== undefined && options.paddingBytes > 0) {
    segmentParts.push(ebml(0xec, new Uint8Array(options.paddingBytes)))
  }
  const segment = ebml(0x18538067, concat(segmentParts))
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

/** One Ogg page carrying several whole Opus packets, each shorter than 255 bytes. */
const oggPacketPage = (granule: number, sequence: number, packets: readonly Uint8Array[]): Uint8Array => {
  const body = concat(packets)
  const header = new Uint8Array(27 + packets.length)
  header.set(bytesOf('OggS'), 0)
  header[4] = 0
  header[5] = 0
  const view = new DataView(header.buffer)
  view.setUint32(6, granule % 4_294_967_296, true)
  view.setUint32(10, Math.floor(granule / 4_294_967_296), true)
  view.setUint32(14, 1, true)
  view.setUint32(18, sequence, true)
  header[26] = packets.length
  for (let i = 0; i < packets.length; i += 1) header[27 + i] = packets[i]?.length ?? 0
  return concat([header, body])
}

export interface OggOptions {
  durationMs: number
  preSkip?: number
  magic?: string
  /** Rewrite every audio page's granule to this many milliseconds (the header lies low). */
  forgeGranuleMs?: number
  /** Add this many zero bytes to the OpusTags comment packet. */
  tagsPadding?: number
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
  const tags = new Uint8Array(Math.max(16, 8 + (options.tagsPadding ?? 0)))
  tags.set(bytesOf('OpusTags'), 0)
  const packetMs = 20
  const packetSamples = 960
  const packetCount = Math.max(1, Math.round(options.durationMs / packetMs))
  const packet = (): Uint8Array => {
    const out = new Uint8Array(10).fill(0x55)
    out[0] = packetTocFor(packetMs)
    return out
  }
  const pages: Uint8Array[] = [
    oggPage(0x02, 0, 0, head),
    oggPage(0x00, 0, 1, tags),
  ]
  const perPage = 50
  let sequence = 2
  for (let start = 0; start < packetCount; start += perPage) {
    const count = Math.min(perPage, packetCount - start)
    const packets = Array.from({ length: count }, packet)
    const samples = (start + count) * packetSamples
    const granule = options.forgeGranuleMs !== undefined
      ? preSkip + Math.round((options.forgeGranuleMs * 48_000) / 1000)
      : preSkip + samples
    pages.push(oggPacketPage(granule, sequence, packets))
    sequence += 1
  }
  return concat(pages)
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

const AAC_FREQ_INDEX: Record<number, number> = {
  96_000: 0, 88_200: 1, 64_000: 2, 48_000: 3, 44_100: 4, 32_000: 5,
  24_000: 6, 22_050: 7, 16_000: 8, 12_000: 9, 11_025: 10, 8_000: 11,
}

/** An esds box whose AudioSpecificConfig names this AAC sample rate. */
const makeEsds = (rate: number): Uint8Array => {
  const index = AAC_FREQ_INDEX[rate] ?? 3
  const bits = (2 << 11) | (index << 7) | (1 << 3)
  const asc = Uint8Array.of((bits >> 8) & 0xff, bits & 0xff)
  const dsi = concat([Uint8Array.of(0x05, asc.length), asc])
  const dcdBody = concat([Uint8Array.of(0x40, 0x15, 0x00, 0x00, 0x00), new Uint8Array(8), dsi])
  const dcd = concat([Uint8Array.of(0x04, dcdBody.length), dcdBody])
  const esBody = concat([new Uint8Array(2), Uint8Array.of(0), dcd])
  const esDesc = concat([Uint8Array.of(0x03, esBody.length), esBody])
  return box('esds', concat([fullBox(0, 0, new Uint8Array(0)), esDesc]))
}

export interface Mp4Options {
  durationMs: number
  timescale?: number
  brand?: string
  /** Fragmented: mvhd and mdhd lengths are 0 and a moof carries the samples. */
  fragmented?: boolean
  format?: string
  handler?: string
  sampleRate?: number
  /** The container and sample headers state this length while the samples hold the real one. */
  forgeHeaderMs?: number
  /** Fragmented: sample defaults only in moov/mvex/trex; tfhd and trun leave them out. */
  trexOnly?: boolean
  /** Add a second sound track (the relay refuses it). */
  extraSoundTrack?: boolean
  /** Repeat the moov box. */
  secondMoov?: boolean
  /** Fragmented: add a second traf naming a track id that is not the sound track. */
  extraUnknownTraf?: boolean
  /** Fragmented: make the stsz table claim this many samples alongside the moof fragments. */
  fragmentedStszCount?: number
  /** Take this many bytes away from the mdat payload the samples claim. */
  mdatShortfall?: number
  /** How the codec config (esds) inside the sample entry relates to the sample entry rate. */
  esds?: 'match' | 'mismatch' | 'missing'
  /** Add a free box of this many bytes at the end of the file. */
  paddingBytes?: number
}

export function buildMp4(options: Mp4Options): Uint8Array {
  const format = options.format ?? 'mp4a'
  const opus = format === 'Opus' || format === 'opus'
  const fragmented = options.fragmented === true
  const sampleRate = options.sampleRate ?? 48_000
  const timescale = options.timescale ?? sampleRate
  const headerMs = options.forgeHeaderMs ?? options.durationMs
  const headerUnits = (ms: number): number => Math.max(0, Math.round((ms * timescale) / 1000))
  const duration = fragmented ? (options.forgeHeaderMs === undefined ? 0 : headerUnits(headerMs)) : headerUnits(headerMs)
  const brand = options.brand ?? 'mp42'
  const compatible = options.brand === undefined ? 'isommp42' : brand + brand
  const ftyp = box('ftyp', concat([bytesOf(brand), new Uint8Array(4), bytesOf(compatible)]))
  const fixedZero = (length: number): Uint8Array => new Uint8Array(length)
  const mvhd = box('mvhd', fullBox(0, 0, concat([
    fixedZero(8), uintBytes(timescale, 4), uintBytes(duration, 4), fixedZero(80),
  ])))

  const sampleCount = opus
    ? Math.max(1, Math.round(options.durationMs / 60))
    : Math.max(1, Math.round((options.durationMs * sampleRate) / 1000 / 1024))
  const entryPayload = new Uint8Array(28)
  const entryView = new DataView(entryPayload.buffer)
  entryView.setUint16(16, 1, false)
  entryView.setUint16(18, 16, false)
  entryView.setUint32(24, (sampleRate * 65_536) >>> 0, false)
  const esdsMode = options.esds ?? 'match'
  let esdsBytes: Uint8Array = new Uint8Array(0)
  if (!opus && esdsMode !== 'missing') {
    esdsBytes = makeEsds(esdsMode === 'mismatch' ? (sampleRate === 48_000 ? 44_100 : 48_000) : sampleRate)
  }
  const sampleEntry = box(opus ? 'Opus' : format, concat([entryPayload, esdsBytes]))
  const stsd = box('stsd', fullBox(0, 0, concat([uintBytes(1, 4), sampleEntry])))
  const stszSampleSize = fragmented ? (options.fragmentedStszCount !== undefined ? 64 : 0) : 64
  const stszCount = fragmented ? (options.fragmentedStszCount ?? 0) : sampleCount
  const stsz = box('stsz', fullBox(0, 0, concat([uintBytes(stszSampleSize, 4), uintBytes(stszCount, 4)])))
  const stbl = box('stbl', concat([stsd, stsz]))
  const minf = box('minf', stbl)

  const makeTrak = (id: number): Uint8Array => {
    const tkhdPayload = concat([fixedZero(8), uintBytes(id, 4), fixedZero(12)])
    const tkhd = box('tkhd', fullBox(0, 0, tkhdPayload))
    const mdhd = box('mdhd', fullBox(0, 0, concat([
      fixedZero(8), uintBytes(timescale, 4), uintBytes(duration, 4), fixedZero(4),
    ])))
    const hdlr = box('hdlr', fullBox(0, 0, concat([
      fixedZero(4), bytesOf(options.handler ?? 'soun'), fixedZero(13),
    ])))
    const mdia = box('mdia', concat([mdhd, hdlr, minf]))
    return box('trak', concat([tkhd, mdia]))
  }
  const tracks = [makeTrak(1)]
  if (options.extraSoundTrack === true) tracks.push(makeTrak(2))

  const shortfall = options.mdatShortfall ?? 0
  const shorten = (payload: Uint8Array): Uint8Array =>
    shortfall > 0 ? payload.subarray(0, Math.max(0, payload.length - shortfall)) : payload

  let mvexPayload: Uint8Array | null = null
  const parts: Uint8Array[] = [ftyp]
  if (fragmented) {
    const sampleDuration = opus ? 2880 : 1024
    const sampleSize = opus ? 21 : 32
    const mfhd = box('mfhd', fullBox(0, 0, uintBytes(1, 4)))
    const tfdt = box('tfdt', fullBox(0, 0, uintBytes(0, 4)))
    const unknownTraf = options.extraUnknownTraf === true
      ? box('traf', concat([
          box('tfhd', fullBox(0, 0x020000, uintBytes(2, 4))),
          box('trun', fullBox(0, 0, uintBytes(sampleCount, 4))),
        ]))
      : new Uint8Array(0)
    let traf: Uint8Array
    let mdatPayload: Uint8Array
    if (opus) {
      const packets = Array.from({ length: sampleCount }, () => {
        const out = new Uint8Array(21).fill(0x55)
        out[0] = 0xff
        out[1] = 0x03
        return out
      })
      mdatPayload = shorten(concat(packets))
      const buildTraf = (dataOffset: number): Uint8Array => {
        const perDuration = options.forgeHeaderMs !== undefined
          ? Math.max(1, Math.round((options.forgeHeaderMs * timescale) / 1000 / sampleCount))
          : sampleDuration
        let trunPayload: Uint8Array
        let tfhdFlags: number
        if (options.trexOnly === true) {
          tfhdFlags = 0x020000
          trunPayload = fullBox(0, 0x000001, concat([uintBytes(sampleCount, 4), uintBytes(dataOffset, 4)]))
        } else {
          tfhdFlags = 0x020000
          const samples: Uint8Array[] = []
          for (let i = 0; i < sampleCount; i += 1) {
            samples.push(uintBytes(perDuration, 4), uintBytes(21, 4))
          }
          trunPayload = fullBox(0, 0x000301, concat([uintBytes(sampleCount, 4), uintBytes(dataOffset, 4), ...samples]))
        }
        const tfhd = box('tfhd', fullBox(0, tfhdFlags, uintBytes(1, 4)))
        const trun = box('trun', trunPayload)
        return box('traf', concat([tfhd, tfdt, trun]))
      }
      const probeTraf = buildTraf(0)
      const moofSize = 8 + mfhd.length + probeTraf.length + unknownTraf.length
      const dataOffset = moofSize + 8
      traf = buildTraf(dataOffset)
      const moof = box('moof', concat([mfhd, traf, unknownTraf]))
      const mdat = box('mdat', mdatPayload)
      mvexPayload = concat([uintBytes(1, 4), uintBytes(0, 4), uintBytes(sampleDuration, 4), uintBytes(sampleSize, 4), uintBytes(0, 4)])
      parts.push(moof, mdat)
    } else {
      mdatPayload = shorten(new Uint8Array(sampleCount * sampleSize))
      const buildTraf = (): Uint8Array => {
        let tfhd: Uint8Array
        let trun: Uint8Array
        if (options.trexOnly === true) {
          tfhd = box('tfhd', fullBox(0, 0x020000, uintBytes(1, 4)))
          trun = box('trun', fullBox(0, 0, uintBytes(sampleCount, 4)))
        } else if (options.forgeHeaderMs !== undefined) {
          const perDuration = Math.max(1, Math.round((options.forgeHeaderMs * timescale) / 1000 / sampleCount))
          tfhd = box('tfhd', fullBox(0, 0x020000, uintBytes(1, 4)))
          const samples: Uint8Array[] = []
          for (let i = 0; i < sampleCount; i += 1) samples.push(uintBytes(perDuration, 4))
          trun = box('trun', fullBox(0, 0x000100, concat([uintBytes(sampleCount, 4), ...samples])))
        } else {
          tfhd = box('tfhd', fullBox(0, 0x020008, concat([uintBytes(1, 4), uintBytes(sampleDuration, 4)])))
          trun = box('trun', fullBox(0, 0, uintBytes(sampleCount, 4)))
        }
        return box('traf', concat([tfhd, tfdt, trun]))
      }
      const trafBox = buildTraf()
      parts.push(box('moof', concat([mfhd, trafBox, unknownTraf])), box('mdat', mdatPayload))
      mvexPayload = concat([uintBytes(1, 4), uintBytes(0, 4), uintBytes(sampleDuration, 4), uintBytes(sampleSize, 4), uintBytes(0, 4)])
    }
  }
  const moovParts: Uint8Array[] = [mvhd, ...tracks]
  if (mvexPayload !== null) {
    const trex = box('trex', fullBox(0, 0, mvexPayload))
    moovParts.push(box('mvex', trex))
  }
  const moov = box('moov', concat(moovParts))
  const tail: Uint8Array[] = []
  if (!fragmented) {
    const perSample = opus ? 21 : 64
    tail.push(box('mdat', shorten(new Uint8Array(sampleCount * perSample))))
  }
  if (options.secondMoov === true) tail.unshift(moov)
  if (options.paddingBytes !== undefined && options.paddingBytes > 0) {
    tail.push(box('free', new Uint8Array(options.paddingBytes)))
  }
  return concat([ftyp, moov, ...tail, ...parts.slice(1)])
}

/** A tiny sound-carrying MP4 with one traf whose trun names a huge count and no per-sample fields. */
export function buildHostileMp4(options: { sampleCount: number; extraTrafs?: number }): Uint8Array {
  const ftyp = box('ftyp', concat([bytesOf('isom'), new Uint8Array(4), bytesOf('isommp42')]))
  const mvhd = box('mvhd', fullBox(0, 0, concat([new Uint8Array(8), uintBytes(1_000, 4), uintBytes(1_000, 4), new Uint8Array(80)])))
  const tkhd = box('tkhd', fullBox(0, 0, concat([new Uint8Array(8), uintBytes(1, 4), new Uint8Array(12)])))
  const mdhd = box('mdhd', fullBox(0, 0, concat([new Uint8Array(8), uintBytes(48_000, 4), uintBytes(48_000, 4), new Uint8Array(4)])))
  const hdlr = box('hdlr', fullBox(0, 0, concat([new Uint8Array(4), bytesOf('soun'), new Uint8Array(13)])))
  const entry = new Uint8Array(28)
  new DataView(entry.buffer).setUint32(24, (48_000 * 65_536) >>> 0, false)
  const stsd = box('stsd', fullBox(0, 0, concat([uintBytes(1, 4), box('mp4a', concat([entry, makeEsds(48_000)]))])))
  const stsz = box('stsz', fullBox(0, 0, concat([uintBytes(64, 4), uintBytes(0, 4)])))
  const stbl = box('stbl', concat([stsd, stsz]))
  const mdia = box('mdia', concat([mdhd, hdlr, box('minf', stbl)]))
  const moov = box('moov', concat([mvhd, box('trak', concat([tkhd, mdia]))]))
  const traf = (): Uint8Array => {
    const tfhd = box('tfhd', fullBox(0, 0x020000, uintBytes(1, 4)))
    const tfdt = box('tfdt', fullBox(0, 0, uintBytes(0, 4)))
    const trun = box('trun', fullBox(0, 0, uintBytes(options.sampleCount, 4)))
    return box('traf', concat([tfhd, tfdt, trun]))
  }
  const trafs = Array.from({ length: options.extraTrafs ?? 1 }, traf)
  const moof = box('moof', concat([box('mfhd', fullBox(0, 0, uintBytes(1, 4))), ...trafs]))
  return concat([ftyp, moov, moof])
}
