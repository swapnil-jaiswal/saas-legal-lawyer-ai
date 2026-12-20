// docs/SETUP_RELAY.md lists every prompt name the relay reads. The four reading prompts are fixed in
// apps/relay/src/signaturesReading.ts: a guide that leaves them out leaves a fresh deploy answering every reading
// call with 503 not_configured. Names and their tier only: no prompt text lives here or in the guide.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { READING_PROMPTS } from '../apps/relay/src/signaturesReading'

const flat = (text: string): string => text.replace(/\s+/g, ' ')
const setup = readFileSync('docs/SETUP_RELAY.md', 'utf8')
const section6 = setup.slice(setup.indexOf('## 6. '), setup.indexOf('## 7. '))
const namesBlock = section6.slice(
  section6.indexOf('The names the relay reads are:'),
  section6.indexOf('Each value is one JSON object:'),
)

const EXPECTED_NAMES = ['reading.summary', 'reading.review', 'reading.followup', 'reading.join'] as const

describe('docs/SETUP_RELAY.md, section 6, the reading prompts', () => {
  it('pins the four reading prompt names the relay reads', () => {
    expect(Object.values(READING_PROMPTS).sort()).toEqual([...EXPECTED_NAMES].sort())
    expect(READING_PROMPTS.reading_join).toBe('reading.join')
  })

  it('lists each reading prompt name, with its prompt: prefix, in the names block', () => {
    expect(namesBlock.length).toBeGreaterThan(0)
    for (const name of Object.values(READING_PROMPTS)) {
      expect(namesBlock, `${name} is missing from the prompt names list`).toContain(`prompt:${name}`)
    }
  })

  it('says the reading prompts are light tier and names reading.join as the join task prompt', () => {
    const text = flat(section6)
    expect(text).toContain('The four reading prompts are `light` tier.')
    expect(text).toContain('`reading.join` is the one the `reading_join` task reads')
  })
})
