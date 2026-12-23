// C0 guards. These pass from the contracts commit on: the two body keys live through a save in this build and in every
// older one, because parseMatterBody is unchanged, and nothing of them is sent to a model.
import { describe, expect, it } from 'vitest'
import { AT, entryOf, factOf, linkOf, matterOf, versionOf } from './caseFixtures'
import { parseMatterBody } from './matterOps'
import { toPromptMatter } from './sections'

const link = linkOf('f1', 'e1', versionOf('v1', { content: factOf('Only in the register.') }))
const keys = { caseLink: { root: 'd1', sourceDraftId: 'd1' }, caseRegister: { version: 1, state: 'in', links: [link] } }

describe('the body keys of a case', () => {
  it('survive a load and a save unchanged', () => {
    const body = JSON.parse(JSON.stringify({ ...matterOf(), ...keys })) as Record<string, unknown>
    const read = parseMatterBody(body)
    expect(read.ok && JSON.parse(JSON.stringify(read.matter))).toEqual(body)
  })
  it('add nothing to a draft without them', () => {
    const body = JSON.parse(JSON.stringify(matterOf())) as Record<string, unknown>
    const read = parseMatterBody(body)
    expect(read.ok && JSON.stringify(read.matter)).toBe(JSON.stringify(body))
  })
  it('never reach the prompt', () => {
    expect(toPromptMatter(matterOf(keys))).toEqual(toPromptMatter(matterOf()))
    expect(entryOf('e1').versions).toEqual([])
    expect(AT).toMatch(/Z$/)
  })
})
