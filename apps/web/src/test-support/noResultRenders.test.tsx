// T9 no-result-says-why: every tool is given a no-result input and the screen must show a message that
// says why, in English and Hindi. Tests only: no app file is changed.
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { UiLangContext } from '../i18n/language'
import { translate } from '@arzi/core/i18n'
import type { T } from '../contractNext'
import { NO_RESULT_TOOLS } from './noResultTools'
import { RENDER_CASES } from './noResultRenders'

const tFor = (lang: 'en' | 'hi'): T => (key, params) => translate(lang, key, params)

afterEach(cleanup)

describe('T9: every tool gives a rendered message for a no-result input', () => {
  it('has one render case for every tool in the list', () => {
    expect(RENDER_CASES.map((c) => c.id).sort()).toEqual(NO_RESULT_TOOLS.map((tool) => tool.id).sort())
  })

  it('renders the English and Hindi message for every tool', async () => {
    for (const one of RENDER_CASES) {
      for (const lang of ['en', 'hi'] as const) {
        cleanup()
        const t = tFor(lang)
        await one.render(t, lang)
        const words = one.expected(t)
        expect(document.body.textContent ?? '', `${one.id} ${lang}`).toContain(words)
      }
    }
  })
})
