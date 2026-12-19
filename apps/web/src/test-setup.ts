import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'

// Unit tests run on a phone-sized viewport unless a test says otherwise. jsdom reports a fixed 1024 px window, so
// its matchMedia would answer every `min-width: 1024px` query true and the wide layouts would be what the tests see.
// Here matchMedia answers every query false, the narrow screen the contract of useWide expects under jsdom; a test
// that needs the wide layout stubs window.matchMedia itself.
const narrowLists = new Map<string, MediaQueryList>()
const narrowMatchMedia = ((query: string): MediaQueryList => {
  const seen = narrowLists.get(query)
  if (seen !== undefined) return seen
  const list = {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList
  narrowLists.set(query, list)
  return list
}) as typeof window.matchMedia
if (typeof window !== 'undefined') window.matchMedia = narrowMatchMedia
