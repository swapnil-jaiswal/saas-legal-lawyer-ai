// Contract of the web side of Shusha keys (piece p8-shusha). The mode is a pure mapping in
// packages/core/src/hindiShusha.ts; this file names what the browser keeps and renders.
import type { T } from './contractNext'

// features/hindi/HindiShushaToggle.tsx: one labelled checkbox, off until the advocate ticks it.
export interface HindiShushaToggleProps {
  t: T
  on: boolean
  onToggle(next: boolean): void
}

// lib/hindiShushaStore.ts: the choice of this browser, under its own key. Damaged or failing storage reads as off.
export interface HindiShushaStore { load(): boolean; save(on: boolean): void }
export type CreateHindiShushaStore = (storage: Pick<Storage, 'getItem' | 'setItem'> | null) => HindiShushaStore
export const HINDI_SHUSHA_STORAGE_KEY = 'arzi.hindiShusha' as const
export const HINDI_SHUSHA_SHORTCUT_KEY = 'j' as const
// Sent by an app write into a field before its text lands (dictation Insert): a waiting typed word is settled first.
export const HINDI_SHUSHA_SETTLE_EVENT = 'arzi.hindiShusha.settle' as const
