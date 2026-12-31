// The one line "what to do next" under the draft's title (gf100): the words come from nextStep and one button sits
// beside them; the press hands the step back so the workspace can open its place. A finished draft has no button.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { nextStep, type NextState } from '@arzi/core/nextStep';
import { translate } from '@arzi/core/i18n';
import { NextLine } from './NextLine';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const base: NextState = {
  docKind: 'petition', petitioners: 1, respondents: 1, orderAndFactsGiven: true,
  factsUnconfirmed: 0, datesUnconfirmed: 0, stoppingQuestions: 1,
  sections: { total: 2, drafted: 2, nextName: null }, sectionsToReview: [],
  basisParagraphs: [], downloadBlockers: 0, downloaded: false, lastDownloaded: null,
};

describe('NextLine', () => {
  it('shows the line and its one button, and hands that step back on press', () => {
    const onGo = vi.fn();
    render(<NextLine state={base} t={t} onGo={onGo} />);
    expect(screen.getByText('You can draft without these. Check delay and other remedies before filing.')).toBeVisible();
    const button = screen.getByRole('button', { name: 'Answer now' });
    fireEvent.click(button);
    expect(onGo).toHaveBeenCalledWith(nextStep(base));
    expect(onGo.mock.calls[0]?.[0]).toMatchObject({ place: 'questions', focus: 'questions', count: 1 });
  });

  it('says the words and the button in Hindi', () => {
    const state: NextState = { ...base, stoppingQuestions: 0, nextSectionTakesAuthorities: false,
      sections: { total: 3, drafted: 1, nextName: 'Grounds' } };
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
    render(<NextLine state={state} t={hi} onGo={() => undefined} />);
    expect(screen.getByRole('button')).toBeVisible();
    expect(screen.getByRole('button').textContent).toContain('Grounds');
    expect(screen.getByRole('button').textContent).not.toMatch(/Next/);
  });

  it('says in Hindi the basis line for a sworn paragraph without a basis, and its button', () => {
    const state: NextState = { ...base, stoppingQuestions: 0, sections: { total: 2, drafted: 2, nextName: null },
      basisParagraphs: ['1', '2'], basisChoices: 'निजी जानकारी, अभिलेख या कानूनी सलाह' };
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
    render(<NextLine state={state} t={hi} onGo={() => undefined} />);
    expect(screen.getByText('चुनें कि शपथकर्ता प्रत्येक अनुच्छेद कैसे जानता है: निजी जानकारी, अभिलेख या कानूनी सलाह।'))
      .toBeVisible();
    expect(screen.getByRole('button', { name: 'आधार चुनें' })).toBeVisible();
  });

  it('offers one main button only, and the quiet way on only before judgments are asked', () => {
    const onGo = vi.fn();
    const onAlt = vi.fn();
    const view = render(<NextLine state={{ ...base, openQuestions: 2 }} t={t} onGo={onGo} onAlt={onAlt} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByText('Questions about the case')).toBeNull();
    expect(screen.queryByText('Draft without judgments')).toBeNull();
    view.unmount();
    const authorities: NextState = { ...base, stoppingQuestions: 0,
      sections: { total: 3, drafted: 1, nextName: 'Grounds' }, nextSectionTakesAuthorities: true,
      authoritiesListed: 0, authoritiesMarked: 0, draftWithoutJudgments: false };
    render(<NextLine state={authorities} t={t} onGo={onGo} onAlt={onAlt} />);
    expect(screen.getByRole('button', { name: 'Go to Authorities' })).toBeVisible();
    const alt = screen.getByRole('link', { name: 'Draft without judgments' });
    fireEvent.click(alt);
    expect(onAlt).toHaveBeenCalledWith(expect.objectContaining({ alt: 'draft_without_judgments' }));
  });

  it('draws no button after the download when the Word check is off', () => {
    const state: NextState = { ...base, stoppingQuestions: 0, downloaded: true, lastDownloaded: '5 Dec 1984' };
    render(<NextLine state={state} t={t} onGo={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('In Word, press Ctrl+A, then F9 to update page numbers. Then read it through.'))
      .toBeVisible();
  });

  it('keeps the words alone on the Check stage for a download step, and offers its button on another stage', () => {
    const ready: NextState = { ...base, stoppingQuestions: 0, sections: { total: 2, drafted: 2, nextName: null },
      downloadBlockers: 1 };
    const first = render(<NextLine state={ready} t={t} onGo={() => undefined} stage="check" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Next: fix 1 thing that stops the download')).toBeVisible();
    first.unmount();
    render(<NextLine state={ready} t={t} onGo={() => undefined} stage="brief" />);
    expect(screen.getByRole('button', { name: 'Go to check and download' })).toBeVisible();
  });

  // 41c1e8b25 moved the paper's 48 px Review button into the next line; on a phone the button the thumb lands on
  // keeps the 48 px tap target (--tap-target), never 44 px under a finger.
  it('gives the next-line button the --tap-target minimum height in the stylesheet', async () => {
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as {
      readFileSync(path: string, encoding: string): string;
    };
    const css = fs.readFileSync('apps/web/src/app/workspace/draftHeader.css', 'utf8');
    const at = css.indexOf('.next-line__go');
    expect(at).toBeGreaterThanOrEqual(0);
    const open = css.indexOf('{', at);
    expect(css.slice(open, css.indexOf('}', open))).toMatch(/min-height:\s*var\(--tap-target,\s*44px\)/);
  });

  // The next-step line and its button are screen only: paper keeps the 1.16.0 draft header height.
  it('hides the next line in print in the stylesheet', async () => {
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as {
      readFileSync(path: string, encoding: string): string;
    };
    const css = fs.readFileSync('apps/web/src/app/workspace/draftHeader.css', 'utf8');
    const print = css.indexOf('@media print');
    expect(print).toBeGreaterThanOrEqual(0);
    const block = css.slice(css.indexOf('{', print), css.indexOf('\n}\n', print));
    expect(block).toMatch(/\.next-line\s*\{[^}]*display:\s*none;/);
  });
});
