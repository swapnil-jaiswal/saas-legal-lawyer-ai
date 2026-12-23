// Shusha keys in a field that was already focused before the hook mounted.
import { expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createHindiShushaStore } from '../lib/hindiShushaStore';
import { useHindiShusha } from './useHindiShusha';

it('converts the first word when the field was focused before the hook mounted', () => {
  const m = new Map<string, string>();
  m.set('arzi.hindiShusha', 'on');
  const store = createHindiShushaStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } });
  const el = document.createElement('textarea');
  document.body.appendChild(el);
  el.focus();
  const hook = renderHook(() => useHindiShusha(store));
  expect(hook.result.current.on).toBe(true);
  const type = (value: string) => {
    el.value = value;
    el.setSelectionRange(value.length, value.length);
    el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertText' } as InputEventInit));
  };
  act(() => { type('r'); });
  act(() => { type('ra'); });
  act(() => { type('ram'); });
  act(() => { type('ram '); });
  // Shusha keys r a m give राम्; the first letter is no longer left in Latin.
  expect(el.value).toBe('राम् ');
  el.remove();
});
