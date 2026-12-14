// Contract of the web screens of stream S4B, Hindi typing by sound. Planner-owned: no piece edits this file.
//
// Decisions taken here, and why.
// 1. The switch is one checkbox beside the fields that hold Hindi, and it is off until the advocate turns it on. The
//    choice is kept in this browser (lib/hindiSoundStore.ts), like the interface language: no account, no relay.
// 2. The hook is attached once, to the document, and only changes a plain textarea. It writes the converted text with
//    the native value setter and sends one input event, so the controlled fields above it take the converted text and
//    the rest of the app is unchanged. A field that asks to be left alone (the mask preview and every field marked
//    data-hindi-sound="off"), a password field, a search field, a content-editable box and every composition event of a
//    physical Devanagari keyboard are skipped.
// 3. The shortcut is Alt and H: no screen of the app uses it, it needs no character of its own and it does not take a
//    key a phone keyboard needs.
// 4. The help panel is closed by default, so a saved screenshot and the existing browser tests do not move. It is a
//    plain table of typed and result, opened by one button that says which panel it opens.
import type { HindiSoundScheme } from '@arzi/core/hindiSoundTypes'
import type { T } from './contractNext'

// features/hindi/HindiSoundToggle.tsx: the switch, the state in a word, the shortcut and the help panel.
export interface HindiSoundToggleProps {
  t: T
  on: boolean
  onToggle(next: boolean): void
  scheme: HindiSoundScheme
}

// lib/hindiSoundStore.ts: the choice of this browser. A damaged value reads as off, and a storage that throws is off.
export interface HindiSoundStore { load(): boolean; save(on: boolean): void }
export type CreateHindiSoundStore = (storage: Pick<Storage, 'getItem' | 'setItem'> | null) => HindiSoundStore
export const HINDI_SOUND_STORAGE_KEY = 'arzi.hindiSound' as const

// The parts of a key press the shortcut reads. A keyboard event and a test's plain object both fit.
export interface HindiShortcutKey { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey?: boolean }

// app/useHindiSound.ts: the state of the switch and the one listener that turns typing into Devanagari.
export interface HindiSoundHook {
  on: boolean
  setOn(on: boolean): void
  /** True when the press was the shortcut and the switch changed; the caller stops the press. */
  onKeyDown(event: HindiShortcutKey): boolean
  /** One textarea's value after a typing step, already written back by the hook. */
  convertField(field: HTMLTextAreaElement, options?: { digits?: 'latin' | 'devanagari' }): void
}
export type UseHindiSound = (store: HindiSoundStore) => HindiSoundHook

export const HINDI_SOUND_SHORTCUT_KEY = 'h' as const
export const HINDI_SOUND_OFF_ATTRIBUTE = 'data-hindi-sound' as const
