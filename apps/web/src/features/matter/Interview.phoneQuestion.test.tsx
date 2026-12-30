// On a phone the one-topic interview asks the paper's real question, the same catalogue question the wide screen asks,
// rather than only the topic's name. Every topic is checked, in English and in Hindi, and a paper's own wording is
// asked in place of the catalogue question.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import { renderHindi } from '../../i18n/testing';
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

const TOPIC_KEYS = ['territorial_jurisdiction', 'maintainability_alternative_remedy', 'delay',
  'earlier_proceedings', 'necessary_parties', 'urgency', 'deponent_authority'] as const;

const show = (lang: UiLang, asks?: { territorial_jurisdiction: string }) => {
  const element = (
    <Interview answers={[]} mode="interview" onModeChange={vi.fn()} onAnswer={vi.fn()}
      stay={{ sought: false, interimRelief: '' }} onStayChange={vi.fn()}
      {...(asks === undefined ? {} : { asks })} />
  );
  return lang === 'hi' ? renderHindi(element) : render(element);
};

describe('phone interview questions', () => {
  it('names the answer box by the catalogue question, not only the topic', () => {
    render(<Interview answers={[]} mode="interview" onModeChange={vi.fn()} onAnswer={vi.fn()}
      stay={{ sought: false, interimRelief: '' }} onStayChange={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Where did the events in this case take place?' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Territorial jurisdiction' })).not.toBeInTheDocument();
  });

  for (const lang of ['en', 'hi'] as const) {
    it(`asks each topic's catalogue question on the phone in ${lang}`, async () => {
      show(lang);
      let visited = 0;
      for (const key of TOPIC_KEYS) {
        expect(screen.getByRole('textbox', {
          name: translate(lang, `stagesix_questions.question.${key}`),
        })).toBeInTheDocument();
        visited += 1;
        const next = screen.getByRole('button', { name: translate(lang, 'interview.next') });
        if (key === TOPIC_KEYS[TOPIC_KEYS.length - 1]) {
          expect((next as HTMLButtonElement).disabled).toBe(true);
        } else {
          expect((next as HTMLButtonElement).disabled).toBe(false);
          await userEvent.click(next);
        }
      }
      expect(visited).toBe(7);
    });
  }

  it("asks the paper's own question on the phone when the paper words it", () => {
    show('en', { territorial_jurisdiction: 'Invented court question?' });
    expect(screen.getByRole('textbox', { name: 'Invented court question?' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', {
      name: translate('en', 'stagesix_questions.question.territorial_jurisdiction'),
    })).not.toBeInTheDocument();
  });
});
