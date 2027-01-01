// Every place the next line can return: pressing the line's button moves the screen, unless the workspace handles
// that place itself. The places are listed from the NextPlace type, so a new place must be added here and fails at
// compile time until it is given a button that works.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { NextPlace, NextStage, NextStep } from '@arzi/core/nextStep';
import { useNextGo } from './useNextState';

const HANDLED_BY_WORKSPACE: readonly NextPlace[] = ['authorities', 'revise_grounds', 'send'];

const PLACES: Record<NextPlace, { stage: NextStage; focus: string }> = {
  parties: { stage: 'brief', focus: 'respondent' },
  order: { stage: 'brief', focus: 'order' },
  facts: { stage: 'brief', focus: 'facts' },
  dates: { stage: 'brief', focus: 'dates' },
  questions: { stage: 'brief', focus: 'questions' },
  section: { stage: 'draft', focus: 'facts' },
  review: { stage: 'draft', focus: 'facts' },
  basis: { stage: 'draft', focus: '1' },
  send: { stage: 'draft', focus: 'send' },
  authorities: { stage: 'draft', focus: 'authorities' },
  revise_grounds: { stage: 'draft', focus: 'Grounds' },
  download: { stage: 'check', focus: 'download' },
  word_check: { stage: 'check', focus: 'done' },
  done: { stage: 'check', focus: 'done' },
};

const stepFor = (place: NextPlace): NextStep => ({
  place,
  stage: PLACES[place].stage,
  focus: PLACES[place].focus,
  count: 1,
  key: 'next_step.section',
  params: {},
  button: place === 'done' ? null : 'next_step.btn_draft_section',
});

describe('useNextGo: every next-line place does something when its button is pressed', () => {
  it.each(Object.keys(PLACES) as NextPlace[])('%s', (place) => {
    const setStage = vi.fn();
    const setStep = vi.fn();
    const requestReveal = vi.fn();
    const setDraftView = vi.fn();
    const { result } = renderHook(() => useNextGo({ setStage, setStep, requestReveal, setDraftView }));
    const step = stepFor(place);
    act(() => { result.current(step); });
    if (step.button === null) {
      expect(place).toBe('done');
      return;
    }
    if (HANDLED_BY_WORKSPACE.includes(place)) return;
    expect(setStage.mock.calls.length + setStep.mock.calls.length,
      `pressing ${place} moves the screen by setStage or setStep`).toBeGreaterThan(0);
  });
});
