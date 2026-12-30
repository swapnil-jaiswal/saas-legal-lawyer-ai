// The two "compare against" choices are pressed with a finger: each is at least 44 px high.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { DraftStore } from '../../contract'
import { ComparePanel } from './ComparePanel'

const store = { list: async () => [], get: async () => null, put: async () => undefined, replaceIf: async () => true,
  remove: async () => true, all: async () => [] } as unknown as DraftStore

describe('ComparePanel on a phone', () => {
  it('gives the compare choice a touch target of 44 px', () => {
    const revision = (rev: number, text: string) => ({ rev, createdAt: '2026-12-13T10:00:00.000Z', instruction: null, model: null,
      promptVersion: null, paragraphs: [{ id: `p${rev}`, text, factIds: [], basis: null }] })
    const matter = { kind: 'matter', sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 2,
      staleBecause: null, revisions: [revision(1, 'An invented ground.'), revision(2, 'An invented ground, revised.')] } } }
    const props = { t: (key: string) => translate('en', key), store, draftId: 'd1', draftTitle: 'Invented writ', matter,
      catalogue: [{ id: 'grounds', document: 'petition', title: 'Grounds', source: 'model', requiresFacts: false,
        contextFrom: [] }], onTakeParagraph: () => undefined } as unknown as Parameters<typeof ComparePanel>[0]
    render(<ComparePanel {...props} />)
    const label = screen.getByRole('radio', { name: 'The revision before the chosen one' }).closest('label')
    expect(label?.style.minHeight).toBe('44px')
  })
})
