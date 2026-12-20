// Screen questions the dictation parts ask: is this a touch-only screen (no shortcut badge, "Tap" wording), is it
// narrower than a laptop (the mic moves to the foot of the screen, Stop to the listening bar), and how far above the
// window's foot the mic must stand. The media hooks follow the query as it changes; with no matchMedia (jsdom) both
// answer false.
import { useEffect, useState } from 'react'

export const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'
export const NARROW_QUERY = '(max-width: 1023.98px)'
/** The phone width, the same breakpoint the foot bar (app-layout__nav) uses for its phone layout. */
export const PHONE_QUERY = '(max-width: 639.98px)'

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
    // Older Safari has only addListener.
    if (typeof list.addEventListener === 'function') list.addEventListener('change', onChange)
    else list.addListener?.(onChange)
    return () => {
      if (typeof list.removeEventListener === 'function') list.removeEventListener('change', onChange)
      else list.removeListener?.(onChange)
    }
  }, [query])
  return on
}

/** True on a touch-only screen: a phone or tablet without a mouse. */
export const useTouchScreen = (): boolean => useMediaQuery(TOUCH_QUERY)

/** True below the laptop width (1024 px). */
export const useNarrowScreen = (): boolean => useMediaQuery(NARROW_QUERY)

/** True at phone widths (below 640 px), where the foot bar is a bottom bar with five cells in a draft. */
export const usePhoneFrame = (): boolean => useMediaQuery(PHONE_QUERY)

/**
 * True where the mic stands at the foot of the screen: below the laptop width, and on any touch-only screen however
 * wide (an iPad on its side), where the header's Dictate would scroll out of a thumb's reach (owner, 19 Dec 2026).
 */
export const useFootMic = (): boolean => {
  const narrow = useNarrowScreen()
  const touch = useTouchScreen()
  return narrow || touch
}

// A visual viewport this much shorter than the window, at no zoom, means the on-screen keyboard is open.
const KEYBOARD_MIN_PX = 80

/** Bars that can stand at the window's foot under the mic. */
export const FOOT_BARS = '.app-layout__nav, .entry-steps__foot'

export interface FootOffset {
  /** Pixels between the window's foot and the place the mic stands on. */
  px: number
  /** The on-screen keyboard is open: the mic goes compact, at the side, so it does not hide the caret line. */
  keyboard: boolean
}

export interface FootOffsetOptions {
  /**
   * While the navigation is hidden under the open dictation bar, keep the last place (the foot mic comes back where
   * it was when the bar closes). False counts only the foot bars visible now, for the bar that replaces the
   * navigation.
   */
  keepHiddenNav?: boolean
}

/**
 * Where the mic stands: over the keyboard when it is open, else over a navigation stuck to the window's foot, else at
 * the foot. `last` is kept while the navigation is hidden (the listening bar takes its place on a phone), so the mic
 * comes back where it was when the bar closes; pass `keepHiddenNav: false` to count only foot bars visible now.
 */
export const readFootOffset = (
  last: FootOffset = { px: 0, keyboard: false },
  options: FootOffsetOptions = {},
): FootOffset => {
  if (typeof window === 'undefined') return { px: 0, keyboard: false }
  const viewport = window.visualViewport
  if (viewport !== undefined && viewport !== null) {
    const zoomed = Math.abs((viewport.scale ?? 1) - 1) > 0.01
    const gap = window.innerHeight - viewport.height - viewport.offsetTop
    if (!zoomed && gap > KEYBOARD_MIN_PX) return { px: Math.round(gap), keyboard: true }
  }
  const nav = document.querySelector('.app-layout__nav')
  const keepHiddenNav = options.keepHiddenNav ?? true
  if (
    keepHiddenNav &&
    nav !== null &&
    nav.getBoundingClientRect().height === 0 &&
    document.body.dataset.dictationBar === 'open'
  ) {
    // Hidden while the listening bar is open: keep the last place rather than reading it as gone.
    return { px: last.px, keyboard: false }
  }
  let px = 0
  for (const bar of Array.from(document.querySelectorAll(FOOT_BARS))) {
    const rect = bar.getBoundingClientRect()
    if (rect.height === 0) continue
    // A footer in the page flow (a phone's step footer) never counts; only one that sticks or is fixed does.
    if (bar !== nav) {
      const position = window.getComputedStyle(bar).position
      if (position !== 'sticky' && position !== 'fixed') continue
    }
    // Only a bar standing in the lower half and reaching the window's foot counts: the phone's navigation, or a
    // draft's sticky step footer on a wide screen (its Back button sits where the mic would). On a tablet the
    // navigation stands at the top; a footer still in the page flow, below the window, does not count.
    const atFoot = rect.top > window.innerHeight / 2 && rect.top < window.innerHeight
    const reachesFoot = bar === nav || rect.bottom >= window.innerHeight - 1
    if (atFoot && reachesFoot) px = Math.max(px, Math.round(window.innerHeight - rect.top))
  }
  return { px, keyboard: false }
}
