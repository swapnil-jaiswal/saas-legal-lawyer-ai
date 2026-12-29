// A leading blank with no label is reported even beside a dated signing blank. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('a leading unlabelled blank', () => {
  it('reports the blank before Date', () => {
    const line = '____ Date: ____'
    const found = checkFinalWordFull(base, `${base}\n${line}`).findings
    expect(found).toEqual([{ kind: 'blank', words: '____', line }, { kind: 'blank', words: '____', line }])
  })
})