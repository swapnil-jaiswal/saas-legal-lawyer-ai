import { describe, expect, it } from 'vitest'
import { sha256Hex, sha256Mark } from './hash'

// Published SHA-256 test vectors (FIPS 180-4, and the widely published empty-string and fox digests).
const VECTORS: [string, string][] = [
  ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ['The quick brown fox jumps over the lazy dog', 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592'],
  // One million "a" characters: a long message over many blocks.
  ['a'.repeat(1_000_000), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0'],
]

describe('sha256Hex', () => {
  it('matches the published vectors', () => {
    for (const [input, digest] of VECTORS) expect(sha256Hex(input)).toBe(digest)
  })

  it('hashes UTF-8, not code units', () => {
    // Digest of "naïve café 1" in UTF-8, checked against Node's crypto (OpenSSL).
    expect(sha256Hex('naïve café 1')).toBe('d595c19e7f3db9dbf06d8f0cd330a3ae7a6a8dbe8209fc51f3c1ce1829cb05ea')
    expect(sha256Hex('naïve café 1')).toBe(sha256Hex('naïve café ' + String.fromCharCode(49)))
  })

  it('is a full 64 hex characters', () => {
    expect(sha256Hex('abc')).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('sha256Mark', () => {
  it('cuts the digest to 32 hex characters (128 bits)', () => {
    const mark = sha256Mark('abc')
    expect(mark).toBe('ba7816bf8f01cfea414140de5dae2223')
    expect(mark).toMatch(/^[0-9a-f]{32}$/)
  })

  it('is stable and separates inputs that differ only in order', () => {
    expect(sha256Mark('ab')).toBe(sha256Mark('ab'))
    expect(sha256Mark('ab')).not.toBe(sha256Mark('ba'))
  })
})
