// A legal notice goes to no court and swears nothing, so the interview does not ask it for a stay, for another remedy or
// for the deponent's authority. An answer already given stays on screen, and every other paper is asked as before.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { InterviewAnswer } from '@arzi/core/matter';
import { Interview } from './Interview';

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {},
    removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; });

// A notice files nothing in court and is sent to the other side, so no interview topic applies to it.
const GONE = ['Territorial jurisdiction', 'Earlier proceedings', 'Necessary parties', 'Urgency',
  'Maintainability and alternative remedy', "Deponent's authority", 'Delay'];
const ALL = ['Territorial jurisdiction', 'Maintainability and alternative remedy', 'Delay', 'Earlier proceedings',
  'Necessary parties', 'Urgency', "Deponent's authority"];
/** The topics a paper is not asked: a counter affidavit answers a petition already before the court. */
const notAsked = (paper: string): string[] =>
  paper.startsWith('notice_') ? GONE : paper === 'counter_affidavit' ? ['Urgency'] : [];

type Stay = { sought: boolean; interimRelief: string };
function Paper({ paper, held = [], stay = { sought: false, interimRelief: '' }, mode = 'full_form' }: {
  paper: string; held?: InterviewAnswer[]; stay?: Stay; mode?: 'full_form' | 'interview';
}) {
  const [answers, setAnswers] = useState(held);
  const [relief, setRelief] = useState(stay);
  return (
    <Interview paper={paper} answers={answers} mode={mode} onModeChange={() => {}} stay={relief} onStayChange={setRelief}
      onAnswer={(one) => setAnswers((was) => [...was.filter((a) => a.key !== one.key), one])} />
  );
}

const shown = () => ALL.filter((name) => screen.queryByRole('group', { name }) !== null).sort();
const stayShown = () => screen.queryByRole('checkbox', { name: 'Stay sought' }) !== null;

describe('the interview asks a paper only what can apply to it', () => {
  it.each(ALL_DEFINITIONS.map((definition) => definition.id))('%s', (paper) => {
    render(<Paper paper={paper} />);
    const notice = paper.startsWith('notice_');
    expect(shown()).toEqual(ALL.filter((name) => !notAsked(paper).includes(name)).sort());
    expect(stayShown()).toBe(!notice && paper !== 'evidence_affidavit');
  });

  it('keeps on screen what a notice already holds, also after it is emptied or unticked', () => {
    const at = '2031-01-01T00:00:00.000Z';
    render(<Paper paper="notice_ni_138" stay={{ sought: false, interimRelief: 'Invented relief' }} held={[
      { key: 'deponent_authority', answer: 'Invented words', notApplicable: false, answeredAt: at },
      { key: 'maintainability_alternative_remedy', answer: '', notApplicable: true, answeredAt: at },
    ]} />);
    const held = ["Deponent's authority", 'Maintainability and alternative remedy'];
    expect(shown()).toEqual(held);
    fireEvent.change(screen.getByRole('textbox', { name: "Deponent's authority" }), { target: { value: '' } });
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Not applicable' })[0]!);
    fireEvent.change(screen.getByRole('textbox', { name: 'Interim relief' }), { target: { value: '' } });
    expect(shown()).toEqual(held);
    expect(stayShown()).toBe(true);
  });

  it('counts only the topics it shows, one at a time', () => {
    render(<Paper paper="notice_tpa_106" mode="interview" />);
    expect(screen.queryByText(/^Topic \d+ of \d+$/)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    cleanup();
    render(<Paper paper="counter_affidavit" mode="interview" />);
    expect(screen.getByText('Topic 1 of 6')).toBeTruthy();
    for (let i = 0; i < 5; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Topic 6 of 6')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
