// The Draft all list shows each request as the advocate reads it, never as raw JSON on the screen: the exact body
// stays behind the fold the single section's sheet uses. Every string value the body carries stands in the item,
// and every value that carries words stands in the readable view itself. Invented names and matters only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DraftAllPanel } from './DraftAllPanel';
import { TECHNICAL_KEYS } from './SentContent';
import { UiLangProvider } from '../../i18n/language';
import { resetDraftAllStore, setDraftAll, IDLE_DRAFT_ALL, getDraftAll } from '../../app/draftAllStore';
import type { DraftAllItem } from '../../app/draftAllStore';

vi.mock('../../app/draftAllStore', async (original) => {
  const mod = await original<typeof import('../../app/draftAllStore')>();
  return { ...mod, draftAllActions: { start: vi.fn(), stop: vi.fn(), goOn: vi.fn(), cancel: vi.fn(), confirm: vi.fn(),
    addJudgments: vi.fn(), withoutJudgments: vi.fn(), previewSection: vi.fn(() => true), setTicked: vi.fn() } };
});

afterEach(() => { cleanup(); resetDraftAllStore(); });

const bodyOf = (lang: 'en' | 'hi', sectionId: string, fact: string, context: string, relief: string): string => JSON.stringify({
  task: 'draft_section', matterId: 'm-invented-1', requestId: `r-${sectionId}`, sectionId,
  ...(lang === 'hi' ? { language: 'hi' } : {}),
  matter: {
    parties: [{ name: '[[PARTY_1]]', role: 'petitioner', description: '' }],
    facts: [{ id: 'f-1', text: fact }], chronology: [], annexures: [], interview: [], impugnedOrder: null,
    reliefSought: relief, stay: { sought: false, interimRelief: '' }, answers: [],
  },
  context: sectionId === 'facts' ? [] : [{ sectionId: 'facts', paragraphs: [{ id: 'p-1', text: context, factIds: ['f-1'], basis: null }] }],
  authorities: [], today: '2027-01-02',
});

const BODIES = {
  en: [
    bodyOf('en', 'facts', 'The suit was filed in the invented year 2091 and is pending.', '', 'Quash the invented order.'),
    bodyOf('en', 'grounds', 'The suit was filed in the invented year 2091 and is pending.',
      'The invented notice was served on [[PARTY_1]] in 2090.', 'Quash the invented order.'),
  ],
  hi: [
    bodyOf('hi', 'facts', 'काल्पनिक वर्ष 2091 में वाद दायर हुआ और लंबित है।', '', 'काल्पनिक आदेश रद्द करें।'),
    bodyOf('hi', 'grounds', 'काल्पनिक वर्ष 2091 में वाद दायर हुआ और लंबित है।',
      'काल्पनिक सूचना [[PARTY_1]] को 2090 में दी गई।', 'काल्पनिक आदेश रद्द करें।'),
  ],
} as const;

/** Every string value of a body with the key it stands under. */
const stringsOf = (value: unknown, key = '', out: { key: string; text: string }[] = []): { key: string; text: string }[] => {
  if (typeof value === 'string') out.push({ key, text: value });
  else if (Array.isArray(value)) value.forEach((item) => stringsOf(item, key, out));
  else if (value !== null && typeof value === 'object') {
    for (const [name, item] of Object.entries(value as Record<string, unknown>)) stringsOf(item, name, out);
  }
  return out;
};

/** The text a reader sees: anything under a hidden element (a closed fold) left out. */
const visibleText = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node instanceof HTMLElement && node.hidden) return '';
  return Array.from(node.childNodes).map(visibleText).join(' ');
};

const items = (lang: 'en' | 'hi'): DraftAllItem[] => BODIES[lang].map((json, at) => ({
  sectionId: at === 0 ? 'facts' : 'grounds', title: at === 0 ? 'Facts' : 'Grounds', json, note: null,
  check: false, warnings: [], ticked: false,
}));

describe.each(['en', 'hi'] as const)('Draft all list in readable words (%s)', (lang) => {
  const show = (): void => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 2, done: 0, items: items(lang) });
    render(<UiLangProvider value={lang}><DraftAllPanel /></UiLangProvider>);
  };

  it('shows no raw JSON on the screen: the exact body is behind a closed fold', () => {
    show();
    for (const json of BODIES[lang]) {
      const exact = screen.getByText(json);
      expect(exact.closest('[hidden]')).not.toBeNull();
    }
    const panel = screen.getByRole('region', { name: lang === 'hi' ? /सभी खंड/ : 'Draft all sections' });
    expect(visibleText(panel)).not.toContain('"task"');
    expect(visibleText(panel)).not.toContain('{"');
  });

  it('keeps every string value of each body in the item, and every value with words in the readable view', () => {
    show();
    for (const [at, json] of BODIES[lang].entries()) {
      const item = document.querySelector(`[data-draft-all-item="${at === 0 ? 'facts' : 'grounds'}"]`);
      expect(item).not.toBeNull();
      const whole = item?.textContent ?? '';
      const seen = visibleText(item as Node);
      for (const { key, text } of stringsOf(JSON.parse(json))) {
        if (text.trim() === '') continue;
        expect(whole, `${key} in the item`).toContain(text);
        if (TECHNICAL_KEYS.has(key) || key === 'today' || text.includes('[[PARTY_')) continue;
        expect(seen, `${key} in the readable view`).toContain(text);
      }
    }
  });

  it('leaves the listed bodies as they were: the panel reads them and changes nothing', () => {
    show();
    expect(getDraftAll().items.map((item) => item.json)).toEqual([...BODIES[lang]]);
  });
});
