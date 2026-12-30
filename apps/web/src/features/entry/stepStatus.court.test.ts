// The Court and counsel step says it is needed while every court detail is blank, and the rail shows that word.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from '@arzi/core/matterOps'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { stepStatusOf } from './stepStatus'
import { railStatusOf } from './EntrySteps'

const petition = (): MatterBodyV1 => ({ ...emptyMatter(), docTypeId: 'petition', caseDetails: {} }) as MatterBodyV1

describe('court step status', () => {
  it('carries the needed word while every court detail is blank', () => {
    const status = stepStatusOf('court', petition(), { diaryCount: 0 })
    expect(status).toEqual({ kind: 'not_started', messageKey: 'polish_entry.status.needed' })
    expect(railStatusOf('court', status)).toEqual(status)
  })
})
