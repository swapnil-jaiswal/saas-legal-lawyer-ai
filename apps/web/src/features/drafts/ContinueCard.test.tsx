// Decision 6.13 (item 13), changed on purpose after the phone round: the top of Due is one filled button,
// "Continue · <stage>", with an outline "+ New draft" beside it; with no drafts there is one filled "Start your first
// draft" instead. The stage is the one the draft opens on (Brief when this device keeps none for it). Both buttons can
// wrap their words on a phone, so a long stage name never pushes the row sideways.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContinueCard } from './ContinueCard';
import { UiLangProvider } from '../../i18n/language';
import type { NextSummary } from '@arzi/core/nextStep';

const LAST = { id: 'd1', title: 'Invented bail plea' };

describe('ContinueCard', () => {
  it('offers a filled Continue button named for the stage it opens on, and an outline "+ New draft" beside it', async () => {
    const onContinue = vi.fn();
    const onNew = vi.fn();
    render(<ContinueCard last={LAST} onContinue={onContinue} onNew={onNew} />);
    const go = screen.getByRole('button', { name: 'Continue · Brief' });
    expect(go.className).toContain('btn-primary');
    const fresh = screen.getByRole('button', { name: '+ New draft' });
    expect(fresh.className).not.toContain('btn-primary');
    expect(fresh).toHaveClass('continue-card__new');
    expect(fresh.style.minHeight).toBe('var(--tap-target, 44px)');
    // One filled button on the screen: the outline one is plainly the second choice.
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.getAllByRole('button').filter((button) => button.className.includes('btn-primary'))).toHaveLength(1);
    await userEvent.click(go);
    expect(onContinue).toHaveBeenCalledWith('d1');
    await userEvent.click(fresh);
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('names the stage the draft resumes on in the button label', () => {
    const { rerender } = render(<ContinueCard last={{ ...LAST, stage: 'draft' }} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Continue · Draft' })).toBeInTheDocument();
    rerender(<ContinueCard last={{ ...LAST, stage: 'authorities' }} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Continue · Authorities' })).toBeInTheDocument();
    rerender(<ContinueCard last={{ ...LAST, stage: 'check' }} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Continue · Check and download' })).toBeInTheDocument();
  });

  it('offers one filled "Start your first draft" when there are no drafts', async () => {
    const onNew = vi.fn();
    const onContinue = vi.fn();
    render(<ContinueCard last={null} onContinue={onContinue} onNew={onNew} />);
    const start = screen.getByRole('button', { name: 'Start your first draft' });
    expect(start.className).toContain('btn-primary');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /New draft/ })).not.toBeInTheDocument();
    await userEvent.click(start);
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('lets a long label wrap inside its button, so the two buttons wrap at 375 px', () => {
    const longTitle = 'Invented writ petition of a very long name indeed for a phone screen';
    const { container } = render(<ContinueCard last={{ id: 'd1', title: longTitle }} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(container.querySelector('.continue-card')).not.toBeNull();
    for (const button of screen.getAllByRole('button')) {
      expect(button.style.whiteSpace).toBe('normal');
      expect(button.style.maxWidth).toBe('100%');
      expect(button.style.overflowWrap).toBe('anywhere');
    }
    expect(screen.getByRole('button', { name: 'Continue · Brief' })).toBeInTheDocument();
    // Review 20: the card names the draft again, on its own line that wraps inside the row.
    const title = screen.getByText(longTitle);
    expect(title).toBeVisible();
    expect(title.style.maxWidth).toBe('100%');
    expect(title.style.overflowWrap).toBe('anywhere');
  });

  // Review 20: "Continue · <stage>" stays the button's name, and the draft's own title is shown on the card and read
  // with the button, so with several drafts the advocate can tell which one Continue opens.
  it('shows the draft title on the card and gives it to the Continue button as its description', () => {
    render(<ContinueCard last={{ ...LAST, stage: 'draft' }} onContinue={vi.fn()} onNew={vi.fn()} />);
    const go = screen.getByRole('button', { name: 'Continue · Draft' });
    expect(screen.getByText(LAST.title)).toBeVisible();
    expect(go).toHaveAccessibleDescription(LAST.title);
    // The New draft button is not described by the title.
    expect(screen.getByRole('button', { name: '+ New draft' })).not.toHaveAccessibleDescription(LAST.title);
  });

  // Phone round, item 9 (changed on purpose): no dates under the Continue card. The draft's row under Due says them
  // once; the card keeps its two buttons (and, since item 5(a), no Urgent mark).
  it('says no date under the card, whatever dates the draft has, in words or as YYYY-MM-DD', () => {
    const { container } = render(<ContinueCard last={{ ...LAST, dueDate: '2027-01-20', nextDate: '2026-12-13' }} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(container.querySelector('.continue-card__event')).toBeNull();
    expect(container.textContent).not.toMatch(/2026|2027|December|January|hearing|Due/);
    // Still the same two buttons, one filled.
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  // Final design check, item 5(a) (changed on purpose): the Continue card draws no Urgent pill. The draft's own row
  // under Due shows the Urgent mark; a lone pill under the buttons belonged to nothing on sight.
  it('says no Urgent pill on the card even when the draft is marked Urgent, and still no date', () => {
    const { container } = render(
      <ContinueCard last={{ ...LAST, dueDate: '2026-12-26', nextDate: '2026-12-27', urgent: true }} onContinue={vi.fn()} onNew={vi.fn()} />,
    );
    expect(container.querySelectorAll('.continue-card__event')).toHaveLength(0);
    expect(container.querySelector('.continue-card__urgent')).toBeNull();
    expect(container.textContent).not.toMatch(/Urgent|December|2026/);
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('says no event line for a draft without dates', () => {
    const { container } = render(<ContinueCard last={LAST} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(container.querySelector('.continue-card__event')).toBeNull();
  });
});

// Review 23 (minor): the title line has its own look in home.css, tied to the design tokens, not left at body type.
describe('home.css: the Continue card title', () => {
  it('sets the title line in the serif case-title type with token colours', async () => {
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync(path: string): Uint8Array };
    const css = new TextDecoder('utf-8').decode(fs.readFileSync(`${process.cwd()}/apps/web/src/features/drafts/home.css`));
    const rule = /\.continue-card__title\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/font-family:\s*var\(--font-serif\)/);
    expect(rule).toMatch(/color:\s*var\(--ink\)/);
    expect(rule).toMatch(/font-weight:\s*600/);
    // Calm type: no larger than a Due row's title, no shadow, no gradient.
    expect(rule).toMatch(/font-size:\s*1\.125rem/);
    expect(rule).not.toMatch(/shadow|gradient/);
    const { container } = render(<ContinueCard last={LAST} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(container.querySelector('p.continue-card__title')?.textContent).toBe(LAST.title);
  });
});
// gf57 point 6: one line under the title with the last saved time and the next thing, from nextStep's own words.
describe('ContinueCard saved line', () => {
  it('shows the saved time joined to the stored next step, and no party name', () => {
    render(<ContinueCard
      last={{ ...LAST, updatedAt: '2026-12-12T15:01:00.000Z',
        nextSummary: { docKind: 'petition', count: 3, place: 'facts', stage: 'brief', focus: 'facts', key: 'next_step.facts_many', params: { n: 3 } } }}
      today="2026-12-12" onContinue={vi.fn()} onNew={vi.fn()} />);
    const line = screen.getByText(/Saved today, .*3 facts are not confirmed and will be left out of the draft\./);
    expect(line).toBeVisible();
    expect(line.textContent).not.toMatch(/Invented bail plea/);
  });

  it('draws no saved line when the draft carries no stored next step', () => {
    render(<ContinueCard last={LAST} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(document.querySelector('.continue-card__next')).toBeNull();
  });

  // rx43: the saved summary holds the section key; the card names the section in the language on screen when it draws.
  const SECTION_SUMMARY: NextSummary = { docKind: 'petition', count: 3, place: 'section', stage: 'draft',
    focus: 'facts', key: 'next_step.section', params: { name: 'facts' } };
  const drawSaved = (nextSummary: NextSummary, lang: 'en' | 'hi') => render(
    <UiLangProvider value={lang}>
      <ContinueCard last={{ ...LAST, updatedAt: '2026-12-12T15:01:00.000Z', nextSummary }}
        today="2026-12-12" onContinue={vi.fn()} onNew={vi.fn()} />
    </UiLangProvider>,
  );

  it('names the saved section in Hindi on a Hindi screen, from the saved key', () => {
    drawSaved(SECTION_SUMMARY, 'hi');
    const line = document.querySelector('.continue-card__next')?.textContent ?? '';
    expect(line).toMatch(/आगे: तथ्य तैयार करें/);
    expect(line).not.toMatch(/Facts/);
  });

  it('names the same saved section in English on an English screen', () => {
    drawSaved(SECTION_SUMMARY, 'en');
    const line = document.querySelector('.continue-card__next')?.textContent ?? '';
    expect(line).toMatch(/Next: draft the Facts/);
  });

  it('shows an older saved summary that holds a title as it is', () => {
    drawSaved({ ...SECTION_SUMMARY, params: { name: 'Facts' } }, 'hi');
    const line = document.querySelector('.continue-card__next')?.textContent ?? '';
    expect(line).toMatch(/आगे: Facts तैयार करें/);
  });

  // rx87: the saved summary holds the section title in both languages; the card shows the one of the screen's language.
  const BOTH_TITLES = { ...SECTION_SUMMARY, params: { name: 'Facts', nameHi: 'तथ्य' } };

  it('shows the Hindi title on a Hindi screen when the summary holds both titles', () => {
    drawSaved(BOTH_TITLES, 'hi');
    const line = document.querySelector('.continue-card__next')?.textContent ?? '';
    expect(line).toMatch(/आगे: तथ्य तैयार करें/);
    expect(line).not.toMatch(/Facts/);
  });

  it('shows the English title on an English screen when the summary holds both titles', () => {
    drawSaved(BOTH_TITLES, 'en');
    const line = document.querySelector('.continue-card__next')?.textContent ?? '';
    expect(line).toMatch(/Next: draft the Facts/);
    expect(line).not.toMatch(/तथ्य/);
  });

  it('names the replication reply in Hindi by its own title, not the generic reply word', () => {
    drawSaved({ ...SECTION_SUMMARY, focus: 'reply',
      params: { name: 'Reply to the written statement', nameHi: 'लिखित कथन का उत्तर' } }, 'hi');
    expect(document.querySelector('.continue-card__next')?.textContent ?? '')
      .toMatch(/आगे: लिखित कथन का उत्तर तैयार करें/);
  });

  it('names the replication reply in English by its own title', () => {
    drawSaved({ ...SECTION_SUMMARY, focus: 'reply',
      params: { name: 'Reply to the written statement', nameHi: 'लिखित कथन का उत्तर' } }, 'en');
    expect(document.querySelector('.continue-card__next')?.textContent ?? '')
      .toMatch(/Next: draft the Reply to the written statement/);
  });

  it.each([
    ['notice_subject', 'नोटिस का विषय'],
    ['reply', 'उत्तर'],
    ['grounds_of_appeal', 'अपील के आधार'],
    ['stay_application', 'स्थगन के लिए आवेदन'],
    ['application_affidavit', 'समर्थन में शपथपत्र'],
  ])('names section key %s in Hindi for every paper, never its key', (key, hindi) => {
    drawSaved({ ...SECTION_SUMMARY, params: { name: key } }, 'hi');
    const line = document.querySelector('.continue-card__next')?.textContent ?? '';
    expect(line).toContain(`आगे: ${hindi} तैयार करें`);
    expect(line).not.toContain(key);
  });
});
