// The single Dictate button and the review bar (owner decision, 19 Dec 2026): one Dictate button in the draft header
// and one bar at the bottom of the draft, instead of a strip under every box. The provider owns the one recorder and
// this state; the header button and the bar only read it and call its actions. Boxes register as targets.
import { createContext, useContext, useEffect, useRef, type RefObject } from 'react';

// idle: nothing recorded or waiting. listening: the microphone is on. writing: Stop was pressed and pieces are still
// being turned into text. review: all pieces have answered; the text waits for Insert or Discard.
export type DictationBarPhase = 'idle' | 'asking' | 'listening' | 'writing' | 'review' | 'paused' | 'error';

export type DictationBarLanguage = 'en' | 'hi' | 'mixed';

// A box that can receive dictated text. boxKey is unique and stable; label is what the advocate sees, numbered where
// boxes repeat ("Paragraph 4", "Diary note 2"), and is never used as a key.
export interface DictationTargetRegistration {
  boxKey: string;
  label: string;
  tab?: string;
  ref: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
  disabled?: boolean;
}

export interface DictationBarTarget {
  boxKey: string;
  label: string;
  tab?: string;
  // false when the box is not on screen (another tab, a closed editor or scrolled away): the header offers "Show".
  visible: boolean;
}

// One place where a piece could not be turned into text, shown in place as "0:12–0:19 missing · Retry · Type instead".
export interface DictationBarGap {
  id: number;
  startMs: number;
  endMs: number;
  retryable: boolean;
}

export interface DictationBarState {
  enabled: boolean;
  phase: DictationBarPhase;
  target: DictationBarTarget | null;
  elapsedMs: number;
  /** True while the microphone is being asked for or opened: the bar says so instead of Listening at 0:00. */
  micStarting?: boolean;
  // 0..1 for the sound bars; 0 when the microphone is off or the audio context is not running (bars down).
  level: number;
  secondsLeftToday: number;
  // The editable text in the bar. Arriving pieces are appended after the advocate's own edits, never over them.
  text: string;
  // Character range of the newest arrived phrase, for the brief tint; null when none.
  newest: { start: number; end: number } | null;
  gaps: DictationBarGap[];
  // Insert is allowed only after Stop, with every gap retried or dropped and a target that still exists.
  canInsert: boolean;
  /** A review still waits for words on their way (dictation switched off meanwhile): Insert opens when they are in. */
  wordsDue?: boolean;
  // One-step undo of the last insert, only while the box still holds exactly the inserted value.
  canUndo: boolean;
  // Counts Inserts, so a second Insert in a row (canUndo stays true) is still seen as new. Optional for fakes.
  undoSerial?: number;
  // The undo record's box: its label (for the foot Undo's accessible name) and whether its element is still
  // connected to the page. Optional for fakes.
  undoLabel?: string | null;
  undoBoxConnected?: boolean;
  language: DictationBarLanguage;
  // A plain-words message for the advocate (refusal, no microphone, minutes used up); null when none.
  errorText: string | null;
  // The catalogue key errorText was made from; null for a message built at the moment (too long). The review bar
  // decides "nothing heard" from this key, never by comparing translated strings. Optional for fakes.
  errorKey?: string | null;
}

export interface DictationBarActions {
  start: () => void;
  stop: () => void;
  insert: () => void;
  discard: () => void;
  undo: () => void;
  retry: (gapId: number) => void;
  dropGap: (gapId: number) => void;
  showTarget: () => void;
  setText: (next: string, caret?: number) => void;
  setLanguage: (language: DictationBarLanguage) => void;
}

export type DictationBar = DictationBarState & DictationBarActions;

// Fixed shortcut shown beside the button, with aria-keyshortcuts: Ctrl+Shift+Y, or Cmd+Shift+Y on a Mac.
export const DICTATION_SHORTCUT = { key: 'y', ctrlOrMeta: true, shift: true } as const;
export const DICTATION_SHORTCUT_LABEL = { mac: '⌘⇧Y', other: 'Ctrl+Shift+Y' } as const;

// Given by the provider (piece P3). null outside a provider or when dictation is off: the button and bar render nothing.
export const DictationBarContext = createContext<DictationBar | null>(null);
export const useDictationBar = (): DictationBar | null => useContext(DictationBarContext);

export interface DictationTargetRegistry {
  // Adds or updates a box; returns the function that removes it.
  register: (registration: DictationTargetRegistration) => () => void;
  // The boxKey of the current target, for the outline; null when none.
  targetKey: string | null;
  // Adds a revealer for boxKeys starting with prefix; returns the function that removes it. Optional so older
  // providers and test doubles keep working.
  registerRevealer?: (prefix: string, reveal: DictationRevealer) => () => void;
}

/**
 * A container that can fold away or unmount its boxes (a collapsed diary panel, an interview topic that is not
 * current, a closed paragraph editor) registers a revealer for its boxKey prefix. "Show <label>" calls the revealer
 * of the longest matching prefix when the target box is not mounted or not visible; the revealer opens whatever
 * holds the box and returns true when it will mount or show it, false when it cannot (for example the item is gone).
 * The provider then waits for the box to register again before it scrolls to it and focuses it.
 */
export type DictationRevealer = (boxKey: string) => boolean;

// Containers call this. Without a provider (or with one that has no registerRevealer) it does nothing.
export const useDictationRevealer = (prefix: string, reveal: DictationRevealer): void => {
  const registry = useContext(DictationTargetContext);
  const registerRevealer = registry?.registerRevealer;
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  useEffect(() => {
    if (registerRevealer === undefined) return undefined;
    return registerRevealer(prefix, (boxKey) => revealRef.current(boxKey));
  }, [registerRevealer, prefix]);
};

export const DictationTargetContext = createContext<DictationTargetRegistry | null>(null);

// Each box calls this. Without a provider it does nothing and the box is never outlined.
export const useDictationTarget = (registration: DictationTargetRegistration): { outlined: boolean } => {
  const registry = useContext(DictationTargetContext);
  const register = registry?.register;
  const { boxKey, label, tab, maxLength, disabled, ref } = registration;
  // value and onChange change on every keystroke; keeping them in a ref means the provider reads the latest ones
  // through the registered object without the box re-registering (OP M5, DS M1).
  const latestRef = useRef({ value: registration.value, onChange: registration.onChange });
  latestRef.current = { value: registration.value, onChange: registration.onChange };
  useEffect(() => {
    if (register === undefined) return undefined;
    const live: DictationTargetRegistration = {
      boxKey,
      label,
      tab,
      maxLength,
      disabled,
      ref,
      get value() {
        return latestRef.current.value;
      },
      get onChange() {
        return latestRef.current.onChange;
      },
    };
    return register(live);
  }, [register, boxKey, label, tab, maxLength, disabled, ref]);
  return { outlined: registry !== null && registry.targetKey === boxKey };
};
