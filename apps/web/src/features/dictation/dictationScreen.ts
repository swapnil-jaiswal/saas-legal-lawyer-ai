// Two screen questions the dictation parts ask: is this a touch-only screen (no shortcut badge, "Tap" wording), and
// is it narrower than a laptop (the mic moves to the foot of the screen, Stop to the listening bar). Both follow the
// media query as it changes; with no matchMedia (jsdom) both answer false.
import { useEffect, useState } from 'react'

export const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'
export const NARROW_QUERY = '(max-width: 1023.98px)'

const matches = (query: string): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches

const useMediaQuery = (query: string): boolean => {
  const [on, setOn] = useState(() => matches(query))
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const list = window.matchMedia(query)
    const onChange = (): void => {
      setOn(list.matches)
    }
    onChange()
    list.addEventListener?.('change', onChange)
    return () => {
      list.removeEventListener?.('change', onChange)
    }
  }, [query])
  return on
}

/** True on a touch-only screen: a phone or tablet without a mouse. */
export const useTouchScreen = (): boolean => useMediaQuery(TOUCH_QUERY)

/** True below the laptop width (1024 px), where the mic stands at the foot of the screen. */
export const useNarrowScreen = (): boolean => useMediaQuery(NARROW_QUERY)
