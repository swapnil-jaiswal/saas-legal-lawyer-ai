// C7: the paper list writes nothing into a deleted case.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, stampOf } from './caseFixtures'
import { setFiledMark, setPurpose } from './casePapers'

describe('the paper list of a deleted case', () => {
  const deleted = caseRecordOf({ deleted: true })

  it('gives back the same record for a purpose line or a filed mark', () => {
    expect(setPurpose(deleted, 'd1', 'Invented paper d1', 'Line', stampOf())).toBe(deleted)
    expect(setFiledMark(deleted, 'd1', 'Invented paper d1', 'as_it_stands', stampOf())).toBe(deleted)
  })
})
