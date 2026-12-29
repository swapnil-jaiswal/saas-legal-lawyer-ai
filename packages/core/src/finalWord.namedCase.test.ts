// A paragraph named inside a case name ("X v. Y, para 17") is the named judgment's, not this paper's. Invented names only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const draft = ['1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.', '4. The owner was heard.'].join('\n')
const refs = (line: string): string[] => checkFinalWordFull(draft, draft.replace('4. The owner was heard.', line))
  .findings.filter((one) => one.kind === 'reference').map((one) => one.words)

describe('a paragraph of a named judgment', () => {
  it('is not this paper paragraph, with or without supra', () => {
    expect(refs('4. In Ram Prasad v. Mohan, para 17, this Court held that the notice was bad.')).toEqual([])
    expect(refs('4. As held in Ram Prasad v. Mohan (supra), para 17, notice by post is good.')).toEqual([])
  })

  it('is this paper paragraph when a pointing word follows it', () => {
    for (const word of ['above', 'below', 'herein', 'hereinabove', 'of this petition']) {
      expect(refs(`4. In Ram Prasad v. Mohan, para 9 ${word} is correct.`)).toEqual(['para 9'])
    }
  })

  it('is this paper paragraph when a Hindi pointing word follows it', () => {
    expect(refs('4. In Ram Prasad v. Mohan, para 9 ऊपर सही है।')).toEqual(['para 9'])
    expect(refs('4. In Ram Prasad v. Mohan, para 9 उपर्युक्त सही है।')).toEqual(['para 9'])
    expect(refs('4. In Ram Prasad v. Mohan, para 9 इस याचिका के अनुसार सही है।')).toEqual(['para 9'])
  })
})