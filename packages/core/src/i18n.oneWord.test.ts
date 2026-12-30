// One Hindi word for annexure and one for authorities across the whole interface: संलग्नक, the word the printed
// hearing sheet uses, and नज़ीरें, the word the stage tab carries. The second word of each pair stays out.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { UI_CATALOGUE, translate } from './i18n'

describe('one Hindi word for annexure and one for authorities', () => {
  it('keeps अनुलग्नक and प्राधिकार out of the interface catalogue', () => {
    const found = Object.entries(UI_CATALOGUE)
      .filter(([, entry]) => entry !== undefined && /अनुलग्नक|प्राधिकार/.test(entry.hi))
      .map(([key, entry]) => `${key}: ${entry.hi}`)
    expect(found).toEqual([])
  })

  it('keeps the second words out of the Hindi messages', () => {
    const source = readFileSync(new URL('./messagesHi.ts', import.meta.url), 'utf8')
    expect(source).not.toContain('अनुलग्नक')
    expect(source).not.toContain('प्राधिकार')
  })

  it('uses संलग्नक for annexure and नज़ीरें for authorities in the interface', () => {
    expect(translate('hi', 'annexures.list.add')).toContain('संलग्नक')
    expect(translate('hi', 'authorities.title')).toBe('नज़ीरें')
    expect(translate('hi', 'nav.authorities')).toBe('नज़ीरें')
  })
})
