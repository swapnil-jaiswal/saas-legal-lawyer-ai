// Piece C2: a change-only revision is version 2 of the revise request. An old tab sends no reviseVersion and keeps
// version 1, unchanged; only 2 is accepted beside it, and it names the change-only prompt.
import { describe, expect, it } from 'vitest'
import type { ModelRequest } from '@arzi/core/api'
import { promptNameFor } from '../prompts'
import { docPromptName } from '../docPrompts'
import { parseRequest } from './model'

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const matter = { parties: [], facts: [{ id: 'f1', text: 'A fact.' }], chronology: [], annexures: [], interview: [],
  impugnedOrder: null, reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
const revise = { task: 'revise_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter,
  context: [], authorities: [], current: { sectionId: 'grounds', paragraphs: [] }, instruction: 'Change one line.' }
const docRevise = { ...revise, docType: 'condonation_application', sectionId: 'application',
  current: { sectionId: 'application', paragraphs: [] } }

describe('reviseVersion', () => {
  it('leaves a version 1 revision without the field, exactly as an old tab sends it', () => {
    const parsed = parseRequest(revise)
    expect(parsed).not.toBeNull()
    expect(parsed !== null && 'reviseVersion' in parsed).toBe(false)
    expect(parsed !== null && promptNameFor(parsed as ModelRequest)).toBe('revise')
    expect(docPromptName(parseRequest(docRevise) as never)).toBe('revise')
  })

  it('accepts version 2 on both the version 1 and the document type revision', () => {
    const v2 = parseRequest({ ...revise, reviseVersion: 2 })
    expect(v2).not.toBeNull()
    expect(v2 !== null && 'reviseVersion' in v2 && v2.reviseVersion).toBe(2)
    expect(promptNameFor(v2 as ModelRequest)).toBe('revise.changes')
    const doc = parseRequest({ ...docRevise, reviseVersion: 2 })
    expect(doc).not.toBeNull()
    expect(doc !== null && 'reviseVersion' in doc && doc.reviseVersion).toBe(2)
    expect(docPromptName(doc as never)).toBe('revise.changes')
  })

  it('refuses any other version value as a bad request', () => {
    for (const value of [1, 3, '2', null, true, 2.5]) {
      expect(parseRequest({ ...revise, reviseVersion: value })).toBeNull()
      expect(parseRequest({ ...docRevise, reviseVersion: value })).toBeNull()
    }
  })
})
