// Cost estimate for reading a document: one call per part, plus a join when there is more than one part.
// Money is whole micro-USD, rounded up; all inputs are plain numbers and damaged ones count as zero.

export interface ReadingPart { chars: number; bytes: number }
export interface ReadingEstimateRequest { parts: ReadingPart[]; referenceBytes: number }
export interface ReadingModel {
  systemBytes: number; toolBytes: number; ceilingTokens: number; maxOutputTokens: number
}
export interface ReadingRate { inPerMillion: number; outPerMillion: number }
export interface ReadingEstimate { aboutMicroUsd: number; atMostMicroUsd: number }

const MAX_SAFE = Number.MAX_SAFE_INTEGER
/** About this many bytes of text to one token in the cautious estimate. */
const BYTES_PER_TOKEN = 3
/** Fixed overhead per call, counted as tokens in the upper bound. */
const CALL_OVERHEAD_TOKENS = 1000

/** A damaged number (not a finite, non-negative number) counts as 0. */
const clean = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

/** Round a money value up to a whole micro-USD, never past the safe integer range and never NaN or infinite. */
const money = (value: number): number => {
  if (!Number.isFinite(value) || value <= 0) return value === Infinity ? MAX_SAFE : 0
  const rounded = Math.ceil(value)
  if (!Number.isFinite(rounded) || rounded > MAX_SAFE) return MAX_SAFE
  return rounded
}

/**
 * Estimates one document read in micro-USD. Every part is one call; two or more parts add one join call whose input
 * is every part's maximum output. atMost uses the cautious token count (all bytes + 1000, capped by the ceiling);
 * about uses bytes / 3 and half the output, never above atMost. No parts gives 0 and 0.
 */
export function estimateReading(req: ReadingEstimateRequest, model: ReadingModel, rate: ReadingRate):
  ReadingEstimate {
  const parts = Array.isArray(req.parts) ? req.parts : []
  if (parts.length === 0) return { aboutMicroUsd: 0, atMostMicroUsd: 0 }

  const systemBytes = clean(model.systemBytes)
  const toolBytes = clean(model.toolBytes)
  const referenceBytes = clean(req.referenceBytes)
  const ceiling = clean(model.ceilingTokens)
  const maxOutput = clean(model.maxOutputTokens)
  const baseBytes = systemBytes + toolBytes
  const inRate = clean(rate.inPerMillion)
  const outRate = clean(rate.outPerMillion)

  let atMostIn = 0
  let atMostOut = 0
  let aboutIn = 0
  let aboutOut = 0

  const addCall = (atMostInput: number, aboutInput: number): void => {
    const cappedAtMost = Math.min(ceiling, atMostInput)
    const cappedAbout = Math.min(cappedAtMost, aboutInput)
    atMostIn += cappedAtMost
    atMostOut += maxOutput
    aboutIn += cappedAbout
    aboutOut += maxOutput / 2
  }

  for (const part of parts) {
    const partBytes = clean(part?.bytes)
    const callBytes = baseBytes + referenceBytes + partBytes
    addCall(callBytes + CALL_OVERHEAD_TOKENS, callBytes / BYTES_PER_TOKEN)
  }

  if (parts.length > 1) {
    // The join call reads the output of every part, so its content is the parts' maximum outputs in bytes.
    const maxOutputBytes = parts.length * maxOutput * BYTES_PER_TOKEN
    const joinBytes = baseBytes + maxOutputBytes
    addCall(joinBytes + CALL_OVERHEAD_TOKENS, joinBytes / BYTES_PER_TOKEN)
  }

  const atMostMicroUsd = money(atMostIn * inRate + atMostOut * outRate)
  const aboutMicroUsd = Math.min(atMostMicroUsd, money(aboutIn * inRate + aboutOut * outRate))
  return { aboutMicroUsd, atMostMicroUsd }
}

export interface LimitRoom { limit: number; used: number }

/**
 * The smallest room left across the limits. A limit of 0 (or any damaged limit) is skipped; null when no limit is
 * left to look at. Room is never below 0, and damaged usage counts as 0 unless it is infinite, which is over.
 */
export function leftOf(limits: LimitRoom[]): number | null {
  if (!Array.isArray(limits)) return null
  let smallest: number | null = null
  for (const entry of limits) {
    const limit = entry?.limit
    if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) continue
    const rawUsed = entry.used
    const used = rawUsed === Infinity ? limit : clean(rawUsed)
    const room = Math.max(0, Math.min(MAX_SAFE, Math.floor(limit - used)))
    if (smallest === null || room < smallest) smallest = room
  }
  return smallest
}
