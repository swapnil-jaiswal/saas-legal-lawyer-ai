// One path: the line "what to do next" is the only next button on every stage, on a phone and on a laptop, in English
// and in Hindi, and the keyboard reaches it. The phone line stays one node stuck to the foot below 1024 px.
import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];

const matter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  bareFacts: 'The order was passed on 3 March 2026.',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
});

const mediaAt = (wide: boolean): void => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: ((query: string): MediaQueryList => ({
      matches: wide && query === '(min-width: 1024px)',
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList)) as typeof window.matchMedia,
  });
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('One next button per stage, phone and laptop, English and Hindi', () => {
  it.each([
    [true, 'en'], [true, 'hi'], [false, 'en'], [false, 'hi'],
  ] as const)('wide=%s lang=%s: one next node, one button, no Next:/Continue to, keyboard reaches it', async (wide, lang) => {
    mediaAt(wide);
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented one path writ' }, matter())]);
    render(
      <MatterWorkspace
        draftId="d1"
        store={store}
        deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-0001"
        fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
        now={() => NOW}
        newId={() => 'id-1'}
        onRelayCall={() => undefined}
        onClose={() => undefined}
        uiLang={lang}
      />,
    );
    await screen.findByRole('heading', { level: 1, name: 'Invented one path writ' });
    const tabs = Array.from(document.querySelectorAll<HTMLElement>('.stage-stepper [role="tab"]'));
    expect(tabs).toHaveLength(4);
    for (const tab of tabs) {
      fireEvent.click(tab);
      expect(tab.getAttribute('aria-selected')).toBe('true');
      // Drawn once (never a second copy at the foot) and exactly one button inside it.
      expect(document.querySelectorAll('.next-line')).toHaveLength(1);
      const line = document.querySelector('.next-line') as HTMLElement;
      expect(line).not.toBeNull();
      expect(line.querySelectorAll('button')).toHaveLength(1);
      const button = line.querySelector('button') as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      expect(button.tabIndex).toBeGreaterThanOrEqual(0);
      // No old "Next: ..." or "Continue to ..." button anywhere on the screen.
      for (const other of Array.from(document.querySelectorAll<HTMLButtonElement>('button'))) {
        expect(other.textContent ?? '').not.toMatch(/^(Next:|Continue to\b)/);
      }
      button.focus();
      expect(button).toHaveFocus();
    }
  });

  it('shows the line as the only filled button in the draft cards view below 1024 px', async () => {
    mediaAt(false);
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented one path writ' }, matter())]);
    render(
      <MatterWorkspace
        draftId="d1"
        store={store}
        deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-0001"
        fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
        now={() => NOW}
        newId={() => 'id-1'}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />,
    );
    await screen.findByRole('heading', { level: 1, name: 'Invented one path writ' });
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    const panel = document.getElementById('panel-draft') as HTMLElement;
    expect(panel.querySelectorAll('.btn-primary')).toHaveLength(0);
    expect(document.querySelectorAll('.next-line .btn-primary')).toHaveLength(1);
    expect(panel.textContent).toContain('Draft this section');
  });

  it('draws the line once and sticks it to the foot below 1024 px, with room held under the page', () => {
    const css = fs.readFileSync(`${process.cwd()}/apps/web/src/app/workspace/draftHeader.css`, 'utf8');
    const start = css.indexOf('@media screen and (max-width: 1023.98px)');
    expect(start).toBeGreaterThanOrEqual(0);
    const narrow = css.slice(start);
    expect(narrow).toMatch(/\.next-line\s*\{[^}]*position:\s*fixed;/);
    expect(narrow).toMatch(/\.next-line\s*\{[^}]*bottom:\s*0;/);
    expect(narrow).toMatch(/padding-bottom:/);
  });
});
