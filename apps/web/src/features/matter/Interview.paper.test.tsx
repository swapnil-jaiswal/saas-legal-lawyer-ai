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

const ALL = ['Territorial jurisdiction', 'Maintainability and alternative remedy', 'Delay', 'Earlier proceedings',
  'Necessary parties', 'Urgency', "Deponent's authority"];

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
    const expected = notice ? [] : ALL.filter((name) => paper !== 'counter_affidavit' || name !== 'Urgency').sort();
    expect(shown()).toEqual(expected);
    expect(stayShown()).toBe(!notice && paper !== 'evidence_affidavit');
  });

  it('asks a notice no writ topic, also one at a time, and says nothing is asked', () => {
    render(<Paper paper="notice_ni_138" mode="interview" />);
    expect(shown()).toEqual([]);
    expect(screen.getByText('Nothing is asked here for this paper.')).toBeInTheDocument();
    expect(screen.queryByText(/Territorial jurisdiction|Delay/)).not.toBeInTheDocument();
  });

  it('keeps on screen what a notice already holds, also after it is emptied or unticked', () => {
    const at = '2031-01-01T00:00:00.000Z';
    render(<Paper paper="notice_ni_138" stay={{ sought: false, interimRelief: 'Invented relief' }} held={[
      { key: 'deponent_authority', answer: 'Invented words', notApplicable: false, answeredAt: at },
      { key: 'maintainability_alternative_remedy', answer: '', notApplicable: true, answeredAt: at },
    ]} />);
    const held = ["Deponent's authority", 'Maintainability and alternative remedy'].sort();
    expect(shown()).toEqual(held);
    fireEvent.change(screen.getByRole('textbox', { name: "Deponent's authority" }), { target: { value: '' } });
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Not applicable' })[1]!);
    fireEvent.change(screen.getByRole('textbox', { name: 'Interim relief' }), { target: { value: '' } });
    expect(shown()).toEqual(held);
    expect(stayShown()).toBe(true);
  });

  it('counts only the topics it shows, one at a time', () => {
    render(<Paper paper="counter_affidavit" mode="interview" />);
    expect(screen.getByText('Topic 1 of 6')).toBeTruthy();
    for (let i = 0; i < 5; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Topic 6 of 6')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
