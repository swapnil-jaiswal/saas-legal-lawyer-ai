// The four stages of an open draft as one tablist (decision 6.7): stage names alone are the accessible names,
// only the current stage is a tab stop, and the strip carries no numbers and no completion ticks.
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHindi } from '../../i18n/testing';
import type { Stage } from '../stages';
import { StageStepper } from './StageStepper';

const STAGE_WORDS = ['Brief', 'Draft', 'Authorities', 'Check and download'] as const;
const HINDI_WORDS = ['सार', 'मसौदा', 'नज़ीरें', 'जाँच और डाउनलोड'] as const;

const tab = (name: string) => screen.getByRole('tab', { name });

describe('StageStepper', () => {
  it('draws the four stages as tabs named by the stage word alone', () => {
    const onStage = vi.fn();
    render(<StageStepper stage="brief" done={{}} onStage={onStage} />);
    expect(screen.getByRole('tablist', { name: 'Workspace' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    for (const word of STAGE_WORDS) expect(tab(word)).toBeInTheDocument();
    // No number, no tick: each tab is its stage word alone, in its visible text too.
    expect(STAGE_WORDS.map((word) => tab(word).textContent)).toEqual([...STAGE_WORDS]);
    for (const node of screen.getAllByRole('tab')) {
      expect(node.querySelector('.stage-stepper__num')).toBeNull();
      expect(node.querySelector('.stage-stepper__tick')).toBeNull();
    }
  });

  it('names the four tabs in Hindi', () => {
    renderHindi(<StageStepper stage="brief" done={{}} onStage={vi.fn()} />);
    for (const word of HINDI_WORDS) expect(tab(word)).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Brief' })).toBeNull();
  });

  it('marks the current stage selected and keeps it the one tab stop', () => {
    render(<StageStepper stage="draft" done={{}} onStage={vi.fn()} />);
    expect(tab('Draft')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Brief')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Authorities')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Check and download')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Draft')).toHaveAttribute('tabindex', '0');
    for (const word of ['Brief', 'Authorities', 'Check and download']) {
      expect(tab(word)).toHaveAttribute('tabindex', '-1');
    }
  });

  it('moves on ArrowRight from Check and download to Brief, and on Home and End', () => {
    const onStage = vi.fn();
    render(<StageStepper stage="check" done={{}} onStage={onStage} />);
    fireEvent.keyDown(tab('Check and download'), { key: 'ArrowRight' });
    expect(onStage).toHaveBeenCalledTimes(1);
    expect(onStage).toHaveBeenCalledWith('brief');
    expect(tab('Brief')).toHaveFocus();

    onStage.mockClear();
    fireEvent.keyDown(tab('Brief'), { key: 'End' });
    expect(onStage).toHaveBeenCalledWith('check');
    expect(tab('Check and download')).toHaveFocus();

    onStage.mockClear();
    fireEvent.keyDown(tab('Check and download'), { key: 'Home' });
    expect(onStage).toHaveBeenCalledWith('brief');
    expect(tab('Brief')).toHaveFocus();
  });

  it('calls onStage once per press', async () => {
    const user = userEvent.setup();
    const onStage = vi.fn();
    render(<StageStepper stage="brief" done={{}} onStage={onStage} />);
    await user.click(tab('Draft'));
    expect(onStage).toHaveBeenCalledTimes(1);
    expect(onStage).toHaveBeenCalledWith('draft');

    onStage.mockClear();
    fireEvent.keyDown(tab('Brief'), { key: 'ArrowRight' });
    expect(onStage).toHaveBeenCalledTimes(1);
  });

  it('shows no tick and no Done description on a done stage, and keeps its name the stage word alone', () => {
    const done: Partial<Record<Stage, boolean>> = { draft: true, check: true };
    render(<StageStepper stage="brief" done={done} onStage={vi.fn()} />);
    for (const word of STAGE_WORDS) {
      const node = tab(word);
      expect(node).not.toHaveAttribute('aria-describedby');
      expect(node).toHaveAccessibleDescription('');
      expect(node.querySelector('.stage-stepper__tick')).toBeNull();
      expect(node.textContent).toBe(word);
    }
    expect(screen.queryByText('Done')).toBeNull();
    // Unchanged by the done map: the same tab stops and selection.
    expect(tab('Brief')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Brief')).toHaveAttribute('tabindex', '0');
    expect(tab('Draft')).toHaveAttribute('tabindex', '-1');
  });
});

describe('StageStepper: final polish', () => {
  it('gives the last stage the short phone word "Download" while its name and text stay the stage word', () => {
    render(<StageStepper stage="brief" done={{}} onStage={vi.fn()} />);
    const check = tab('Check and download');
    expect(check.textContent).toBe('Check and download');
    expect(check.className).toContain('stage-stepper__tab--short');
    expect(check.querySelector('[data-short]')?.getAttribute('data-short')).toBe('Download');
    for (const word of ['Brief', 'Draft', 'Authorities']) {
      expect(tab(word).className).not.toContain('stage-stepper__tab--short');
      expect(tab(word).querySelector('[data-short]')).toBeNull();
    }
  });

  it('keeps every stage a 48 px target', () => {
    render(<StageStepper stage="draft" done={{}} onStage={vi.fn()} />);
    for (const node of screen.getAllByRole('tab')) expect(node.style.minHeight).toBe('48px');
  });
});

describe('StageStepper: pinned strip height', () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getBoundingClientRect');
  afterEach(() => {
    if (original !== undefined) Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', original);
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty('--stage-strip-h');
  });

  const withStripHeight = (height: number): void => {
    Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
      configurable: true,
      value(this: HTMLElement) {
        const box = { x: 0, y: 0, top: 0, left: 0, right: 360, bottom: height, width: 360, height,
          toJSON: () => ({}) } as DOMRect;
        return box;
      },
    });
  };

  it('keeps the strip height on the root so the pinned header and the scroll room follow a grown strip', () => {
    withStripHeight(84);
    const { unmount } = render(<StageStepper stage="brief" done={{}} onStage={vi.fn()} />);
    expect(document.documentElement.style.getPropertyValue('--stage-strip-h')).toBe('84px');
    unmount();
    expect(document.documentElement.style.getPropertyValue('--stage-strip-h')).toBe('');
  });

  it('never writes a strip shorter than 48 px when the box has not been laid out', () => {
    withStripHeight(0);
    render(<StageStepper stage="brief" done={{}} onStage={vi.fn()} />);
    expect(document.documentElement.style.getPropertyValue('--stage-strip-h')).toBe('48px');
  });
});
