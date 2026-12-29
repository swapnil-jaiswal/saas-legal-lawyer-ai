// The one line "what to do next" under the draft's title: the words come from nextStep, the press hands the step back
// so the workspace can open its place and focus it; a finished draft says the words and offers no button.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { nextStep, type NextState } from '@arzi/core/nextStep';
import { translate } from '@arzi/core/i18n';
import { NextLine } from './NextLine';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const base: NextState = {
  docKind: 'petition', petitioners: 1, respondents: 1, orderAndFactsGiven: true,
  factsUnconfirmed: 0, datesUnconfirmed: 3, stoppingQuestions: 1,
  sections: { total: 2, drafted: 2, nextName: null }, sectionsToReview: [],
  basisParagraphs: [], downloadBlockers: 0, downloaded: false, lastDownloaded: null,
};

describe('NextLine', () => {
  it('shows the first thing to do and hands that step back on press', () => {
    const onGo = vi.fn();
    render(<NextLine state={base} t={t} onGo={onGo} />);
    const button = screen.getByRole('button', { name: 'Next: check 3 dates' });
    fireEvent.click(button);
    expect(onGo).toHaveBeenCalledWith(nextStep(base));
    expect(onGo.mock.calls[0]?.[0]).toMatchObject({ place: 'dates', focus: 'dates', count: 3 });
  });

  it('says the words in Hindi and names the undrafted section', () => {
    const state: NextState = { ...base, datesUnconfirmed: 0, stoppingQuestions: 0,
      sections: { total: 3, drafted: 1, nextName: 'Grounds' } };
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
    render(<NextLine state={state} t={hi} onGo={() => undefined} />);
    expect(screen.getByRole('button')).toBeVisible();
    expect(screen.getByRole('button').textContent).not.toMatch(/Next/);
    expect(screen.getByRole('button').textContent).toContain('Grounds');
  });

  it('offers the open optional questions as a quiet second choice, never as the main step', () => {
    const onGo = vi.fn();
    const onAlt = vi.fn();
    const state: NextState = { ...base, datesUnconfirmed: 0, stoppingQuestions: 0, openQuestions: 2 };
    render(<NextLine state={state} t={t} onGo={onGo} onAlt={onAlt} />);
    const main = screen.getByRole('button', { name: 'Next: download the Word file' });
    expect(main).toHaveClass('next-line__go');
    const quiet = screen.getByRole('button', { name: 'Questions about the case' });
    expect(quiet).toHaveClass('next-line__alt');
    fireEvent.click(quiet);
    expect(onAlt).toHaveBeenCalledWith(nextStep(state));
    expect(onGo).not.toHaveBeenCalled();
  });

  it('offers no button once nothing is left to do', () => {
    const state: NextState = { ...base, datesUnconfirmed: 0, stoppingQuestions: 0, downloaded: true,
      lastDownloaded: '5 Dec 1984' };
    render(<NextLine state={state} t={t} onGo={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Nothing left to do. Last download 5 Dec 1984')).toBeVisible();
  });
});
