// A small, readable SHA-256 (FIPS 180-4). Synchronous, no package, no crypto subtle call, so a merge can
// name the same entry on every device without awaiting anything.

const CHUNK_BYTES = 64
const DIGEST_BYTES = 32

// The first 32 bits of the fractional parts of the cube roots of the first 64 primes.
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

// The first 32 bits of the fractional parts of the square roots of the first eight primes.
const H0 = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
])

const rotr = (value: number, bits: number): number => (value >>> bits) | (value << (32 - bits))

/** The full digest of the UTF-8 bytes of `text`, as 64 lower-case hex characters. */
export const sha256Hex = (text: string): string => {
  const bytes = new TextEncoder().encode(text)
  const bitLength = bytes.length * 8

  // One 0x80 byte, then zeros up to 56 bytes into the last chunk, then the length in bits as 64 bits.
  const paddedLength = Math.ceil((bytes.length + 9) / CHUNK_BYTES) * CHUNK_BYTES
  const padded = new Uint8Array(paddedLength)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x1_0000_0000))
  view.setUint32(paddedLength - 4, bitLength >>> 0)

  const state = Uint32Array.from(H0)
  const schedule = new Uint32Array(64)

  for (let offset = 0; offset < paddedLength; offset += CHUNK_BYTES) {
    for (let i = 0; i < 16; i += 1) schedule[i] = view.getUint32(offset + i * 4)
    for (let i = 16; i < 64; i += 1) {
      const first = schedule[i - 15]!
      const second = schedule[i - 2]!
      const small0 = rotr(first, 7) ^ rotr(first, 18) ^ (first >>> 3)
      const small1 = rotr(second, 17) ^ rotr(second, 19) ^ (second >>> 10)
      schedule[i] = (schedule[i - 16]! + small0 + schedule[i - 7]! + small1) >>> 0
    }

    let a = state[0]!
    let b = state[1]!
    let c = state[2]!
    let d = state[3]!
    let e = state[4]!
    let f = state[5]!
    let g = state[6]!
    let h = state[7]!

    for (let i = 0; i < 64; i += 1) {
      const big1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const choose = (e & f) ^ (~e & g)
      const temp1 = (h + big1 + choose + K[i]! + schedule[i]!) >>> 0
      const big0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (big0 + majority) >>> 0
      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    state[0] = (state[0]! + a) >>> 0
    state[1] = (state[1]! + b) >>> 0
    state[2] = (state[2]! + c) >>> 0
    state[3] = (state[3]! + d) >>> 0
    state[4] = (state[4]! + e) >>> 0
    state[5] = (state[5]! + f) >>> 0
    state[6] = (state[6]! + g) >>> 0
    state[7] = (state[7]! + h) >>> 0
  }

  let hex = ''
  for (let i = 0; i < DIGEST_BYTES / 4; i += 1) hex += state[i]!.toString(16).padStart(8, '0')
  return hex
}

/** The first 128 bits of the digest, as 32 lower-case hex characters. */
export const sha256Mark = (text: string): string => sha256Hex(text).slice(0, 32)
