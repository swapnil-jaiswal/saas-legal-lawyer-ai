// On a phone the one-topic interview asks the paper's real question, the same catalogue question the wide screen asks,
// rather than only the topic's name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Interview } from './Interview';

const NARROW = ((query: string): MediaQueryList => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
} as unknown as MediaQueryList)) as typeof window.matchMedia;

const original = (window as unknown as Record<string, unknown>).matchMedia;
beforeEach(() => { (window as unknown as Record<string, unknown>).matchMedia = NARROW; });
afterEach(() => {
  const win = window as unknown as Record<string, unknown>;
  if (original === undefined) delete win.matchMedia;
  else win.matchMedia = original;
});

describe('phone interview questions', () => {
  it('names the answer box by the catalogue question, not only the topic', () => {
    render(<Interview answers={[]} mode="interview" onModeChange={vi.fn()} onAnswer={vi.fn()}
      stay={{ sought: false, interimRelief: '' }} onStayChange={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Where did the events in this case take place?' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Territorial jurisdiction' })).not.toBeInTheDocument();
  });
});
