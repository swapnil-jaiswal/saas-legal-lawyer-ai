// Speed of the comparison on a full paper of about sixty pages: 1500 paragraphs and 25 000 words,
// once against itself with fifty changes, and once against another paper of the same size.
import { describe, expect, it } from 'vitest'
import { compareWord } from './compare'
import { readWordParts } from './reader'
import { doc, para, seeded, writeDoc } from './testKit'
import type { DocSpec } from './testKit'
import type { PackageParts, WordRead } from './types'

const WORDS = [
  'order', 'notice', 'hearing', 'record', 'decree', 'plaintiff', 'defendant', 'petition',
  'court', 'counsel', 'document', 'annexure', 'receipt', 'payment', 'amount', 'dated',
  'served', 'verified', 'affidavit', 'objection', 'written', 'statement', 'grounds', 'relief',
]

const OTHER_WORDS = [
  'licence', 'machine', 'warehouse', 'delivery', 'invoice', 'ledger', 'partner', 'contract',
  'clause', 'notice', 'period', 'balance', 'auditor', 'report', 'meeting', 'minute', 'letter',
  'receipt', 'account', 'branch', 'manager', 'stock', 'register', 'entry',
]

const buildPaper = (seed: number, vocabulary: readonly string[]): DocSpec => {
  const random = seeded(seed)
  const blocks = []
  for (let n = 0; n < 1500; n += 1) {
    const words: string[] = []
    for (let w = 0; w < 17; w += 1) {
      const pick = vocabulary[Math.floor(random() * vocabulary.length)] ?? 'order'
      words.push(pick)
    }
    words[0] = `Para${seed}x${n}`
    blocks.push(para(`${words.join(' ')}.`))
  }
  return doc(...blocks)
}

const changed = (spec: DocSpec): DocSpec => {
  const copy = JSON.parse(JSON.stringify(spec)) as DocSpec
  const blocks = copy.sections[0]?.blocks ?? []
  for (let n = 0; n < blocks.length; n += 30) {
    const block = blocks[n]
    if (block === undefined || !('runs' in block)) continue
    const first = block.runs[0]
    if (typeof first === 'string') block.runs[0] = `${first} amended`
  }
  return copy
}

const read = (parts: PackageParts): WordRead & { ok: true } => {
  const result = readWordParts(parts)
  if (!result.ok) throw new Error(`not read: ${result.reason}`)
  return result
}

describe('speed on a sixty-page paper', () => {
  it('against itself with fifty changes compares in under 1.5 s', () => {
    const original = buildPaper(11, WORDS)
    const draft = read(writeDoc(original))
    const file = read(writeDoc(changed(original)))
    const started = performance.now()
    const result = compareWord(draft, file)
    const took = performance.now() - started
    expect(result.state).toBe('differences')
    expect(took).toBeLessThan(1500)
  }, 20000)

  it('against another paper of the same size compares in under 4 s', () => {
    const draft = read(writeDoc(buildPaper(11, WORDS)))
    const file = read(writeDoc(buildPaper(29, OTHER_WORDS)))
    const started = performance.now()
    const result = compareWord(draft, file)
    const took = performance.now() - started
    expect(result.state).toBe('differences')
    expect(took).toBeLessThan(4000)
  }, 20000)
})
