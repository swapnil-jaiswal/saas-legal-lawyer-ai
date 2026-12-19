// While an IME composition is open in the review bar, a retried piece's reply waits here instead of being
// placed: placing it would change the provider text under the composition, and compositionend replaces the
// textarea from its own value, so the piece would be lost (OP M3, option B). The bar says when a composition
// starts and ends, and the provider places any held piece once the composed text is in with its caret.
// Null outside the bar's provider, in tests that mock only the bar context.
import { createContext, useContext } from 'react'

export interface DictationComposition {
  begin(): void
  end(): void
}

export const DictationCompositionContext = createContext<DictationComposition | null>(null)

export const useDictationComposition = (): DictationComposition | null =>
  useContext(DictationCompositionContext)
