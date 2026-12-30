import { describe, expect, it } from 'vitest'
import { isPageLine } from './pageLines'

describe('page lines are read in linear time', () => {
  const SPACES = ' '.repeat(50_000)
  it.each([`Contd${SPACES}x`, `12${SPACES}x`, `-${SPACES}x`, `(${SPACES}12${SPACES}x`, `Page 3${SPACES}of${SPACES}x`])(
    'answers quickly for a long run of spaces (%#)', (line) => {
      const started = performance.now()
      expect(isPageLine(line)).toBe(false)
      expect(performance.now() - started).toBeLessThan(500)
    })
})
