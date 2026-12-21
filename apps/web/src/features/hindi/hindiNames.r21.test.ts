// R21 join-1 findings: the festival phrase is a boundary, not a reason to drop an adjoining name.
import { describe, expect, it } from 'vitest'
import { suggestHindiNames } from './hindiNames'

describe('the festival phrase ends a run and keeps its neighbour', () => {
  it('keeps the festival phrase readable and offers the name beside it, in both orders', () => {
    expect(suggestHindiNames('गुरु पूर्णिमा रमेश वर्मा ने बयान दिया')).toEqual(['रमेश वर्मा'])
    expect(suggestHindiNames('रमेश वर्मा गुरु पूर्णिमा ने बयान दिया')).toEqual(['रमेश वर्मा'])
  })

  it('keeps the neighbour across a punctuation boundary', () => {
    expect(suggestHindiNames('गुरु पूर्णिमा, रमेश वर्मा ने कहा')).toEqual(['रमेश वर्मा'])
    expect(suggestHindiNames('रमेश वर्मा गुरु पूर्णिमा पर')).toEqual(['रमेश वर्मा'])
  })

  it('leaves the festival phrase and ordinary के पर्व in clear', () => {
    expect(suggestHindiNames('गुरु पूर्णिमा पर')).toEqual([])
    expect(suggestHindiNames('गुरु पर्व में')).toEqual([])
    expect(suggestHindiNames('मंगल पर्व में')).toEqual([])
  })
})
