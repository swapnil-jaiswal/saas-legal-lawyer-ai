// A stand-in for the bar provider around containers that fold their boxes away. It keeps the same contract the real
// provider implements: boxes register through useDictationTarget, containers register revealers through
// useDictationRevealer, and a "Show <label>" press calls the revealer of the longest matching prefix when the target
// box is not mounted, waits for the box to register again, then scrolls to it and focuses it. No recorder, no
// microphone and no network: the box that gets focus is the dictation target.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { DictationTargetContext } from '../dictation/dictationBar';
import type { DictationRevealer, DictationTargetRegistration, DictationTargetRegistry } from '../dictation/dictationBar';

interface RevealerEntry {
  prefix: string;
  reveal: DictationRevealer;
}

export interface RevealHarnessApi {
  /** The box the harness treats as the dictation target, as the provider does after a focus. */
  targetKey: string | null;
  /** What Show does for this box: reveal, wait for the box, focus it. False when no revealer can show it. */
  showFor(boxKey: string): Promise<boolean>;
}

interface PendingShow {
  boxKey: string;
  resolve: (shown: boolean) => void;
  timer: ReturnType<typeof setTimeout>;
}

const WAIT_MS = 1000;

export const RevealHarness = ({ apiRef, children }: {
  apiRef: RefObject<RevealHarnessApi | null>;
  children: ReactNode;
}) => {
  const entriesRef = useRef(new Map<string, DictationTargetRegistration>());
  const revealersRef = useRef<RevealerEntry[]>([]);
  const [tick, setTick] = useState(0);
  const bump = useCallback((): void => {
    setTick((value) => value + 1);
  }, []);
  const [target, setTarget] = useState<{ boxKey: string; label: string } | null>(null);
  const targetRef = useRef(target);
  targetRef.current = target;
  const pendingRef = useRef<PendingShow | null>(null);

  const register = useCallback((registration: DictationTargetRegistration): (() => void) => {
    const boxKey = registration.boxKey;
    const el = registration.ref.current;
    const onFocus = (): void => {
      setTarget({ boxKey, label: registration.label });
    };
    el?.addEventListener('focus', onFocus);
    entriesRef.current.set(boxKey, registration);
    bump();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      el?.removeEventListener('focus', onFocus);
      entriesRef.current.delete(boxKey);
      bump();
    };
  }, [bump]);

  const registerRevealer = useCallback((prefix: string, reveal: DictationRevealer): (() => void) => {
    const entry: RevealerEntry = { prefix, reveal };
    revealersRef.current = [...revealersRef.current, entry];
    bump();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      revealersRef.current = revealersRef.current.filter((item) => item !== entry);
      bump();
    };
  }, [bump]);

  const targetKey = target === null ? null : target.boxKey;
  const registry = useMemo<DictationTargetRegistry>(
    () => ({ register, targetKey, registerRevealer }),
    [register, targetKey, registerRevealer],
  );

  const focusBox = useCallback((boxKey: string): boolean => {
    const entry = entriesRef.current.get(boxKey);
    const el = entry?.ref.current ?? null;
    if (el === null) return false;
    try {
      el.scrollIntoView?.({ block: 'center' });
    } catch {
      // A box without scrollIntoView still takes focus.
    }
    try {
      el.focus();
    } catch {
      // A box that refuses focus still holds its place.
    }
    return true;
  }, []);

  const showFor = useCallback((boxKey: string): Promise<boolean> => {
    if (focusBox(boxKey)) return Promise.resolve(true);
    const matches = revealersRef.current
      .filter((item) => boxKey.startsWith(item.prefix))
      .sort((a, b) => b.prefix.length - a.prefix.length);
    const chosen = matches[0];
    if (chosen === undefined || !chosen.reveal(boxKey)) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const previous = pendingRef.current;
      if (previous !== null) {
        clearTimeout(previous.timer);
        previous.resolve(false);
      }
      const timer = setTimeout(() => {
        if (pendingRef.current?.timer !== timer) return;
        pendingRef.current = null;
        resolve(false);
      }, WAIT_MS);
      pendingRef.current = { boxKey, resolve, timer };
      bump();
    });
  }, [bump, focusBox]);

  // After every commit (a box mounted or registered again), finish a waiting Show: focus the box it waited for.
  useEffect(() => {
    const pending = pendingRef.current;
    if (pending === null) return;
    if (!entriesRef.current.has(pending.boxKey)) return;
    if (!focusBox(pending.boxKey)) return;
    pendingRef.current = null;
    clearTimeout(pending.timer);
    pending.resolve(true);
  }, [focusBox, tick]);

  useEffect(() => {
    apiRef.current = { targetKey, showFor };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, showFor, targetKey]);

  return (
    <DictationTargetContext.Provider value={registry}>
      {target === null ? null : (
        <button type="button" onClick={() => { void showFor(target.boxKey); }}>
          Show {target.label}
        </button>
      )}
      {children}
    </DictationTargetContext.Provider>
  );
};
