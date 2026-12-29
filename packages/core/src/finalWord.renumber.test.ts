// A correct renumbering gives no reference finding. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed.', '2. The record was kept.', '3. The deed was signed.'].join('\n')

describe('a correct renumbering of paragraph references', () => {
  it('gives no finding when a paragraph had a typo fixed and moved', () => {
    const draft = '1. The shop was sealed.\n2. The record was cept.\n3. The deed was signed.\n4. See para 2.'
    const edited = '1. The shop was sealed.\n2. A new paragraph.\n3. The record was kept.\n4. The deed was signed.\n5. See para 3.'
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
  it('gives no finding when a duplicate line moved and a new paragraph was added', () => {
    const draft = '1. The shop was sealed.\n2. The record was kept.\n3. The deed was signed.\n4. The record was kept.\n5. See para 2.'
    const edited = '1. The shop was sealed.\n2. A new paragraph.\n3. The record was kept.\n4. The deed was signed.\n5. The record was kept.\n6. See para 3.'
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
  it('gives no finding when list references are renumbered together', () => {
    const draft = `${base}\n4. See para 2.\n5. See paras 2 and 3.`
    const edited = '1. The shop was sealed.\n2. A new paragraph.\n3. The record was kept.\n4. The deed was signed.\n5. See para 3.\n6. See paras 3 and 4.'
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
  it('reports a reference left pointing at another paragraph', () => {
    const draft = '1. The shop was sealed.\n2. The record was kept.\n3. The deed was signed.\n4. See para 2.'
    const edited = '1. The shop was sealed.\n2. A new paragraph.\n3. The record was kept.\n4. The deed was signed.\n5. See para 2.'
    const found = checkFinalWordFull(draft, edited).findings
    expect(found.some((one) => one.kind === 'reference')).toBe(true)
  })
})