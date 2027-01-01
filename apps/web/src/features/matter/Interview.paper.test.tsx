// A legal notice goes to no court and swears nothing, so the interview does not ask it for a stay, for another remedy or
// for the deponent's authority. A reply answers a paper in a case already before the court, so it is asked no question
// of a new case and no stay, but keeps delay and the deponent's authority. An answer already given stays on screen,
// and every other paper is asked as before.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { translate } from '@arzi/core/i18n';
import type { InterviewAnswer } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft } from '../../i18n/testing';
import { Interview } from './Interview';

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {},
    removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; });

// A notice files nothing in court and has no court delay: it is asked no interview topic at all.
const GONE = ['Territorial jurisdiction', 'Earlier proceedings', 'Necessary parties', 'Urgency',
  'Maintainability and alternative remedy', "Deponent's authority"];
const ALL = ['Delay', ...GONE];
const REPLIES = ['replication', 'rejoinder', 'writ_rejoinder_affidavit'];
// A reply answers a paper in a case already before the court: it keeps delay and the deponent's authority only.
// A replication has no affidavit, so it keeps delay alone.
const REPLY_GONE = ['Territorial jurisdiction', 'Earlier proceedings', 'Necessary parties', 'Urgency',
  'Maintainability and alternative remedy'];
const REPLY_HELD = ['Delay', "Deponent's authority"];
const REPLICATION_GONE = [...REPLY_GONE, "Deponent's authority"];
/** The topics a paper is not asked: a counter affidavit answers a petition already before the court. */
const notAsked = (paper: string): string[] =>
  paper.startsWith('notice_') ? ALL : paper === 'replication' ? REPLICATION_GONE
    : REPLIES.includes(paper) ? REPLY_GONE
    : paper === 'counter_affidavit' || paper === 'interim_order_application' ? ['Urgency'] : [];

type Stay = { sought: boolean; interimRelief: string };
function Paper({ paper, held = [], stay = { sought: false, interimRelief: '' }, mode = 'full_form', hindi = false }: {
  paper: string; held?: InterviewAnswer[]; stay?: Stay; mode?: 'full_form' | 'interview'; hindi?: boolean;
}) {
  const [answers, setAnswers] = useState(held);
  const [relief, setRelief] = useState(stay);
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === paper);
  const asks = Object.fromEntries((definition?.questions ?? []).flatMap((question) => {
    if (question.interviewKey === null) return [];
    const key = `doctype.question.${paper}.${question.key}`;
    const asked = translate(hindi ? 'hi' : 'en', key);
    return asked === key ? [] : [[question.interviewKey, asked]];
  }));
  const view = (
    <Interview paper={paper} answers={answers} mode={mode} onModeChange={() => {}} stay={relief} onStayChange={setRelief}
      asks={asks}
      onAnswer={(one) => setAnswers((was) => [...was.filter((a) => a.key !== one.key), one])} />
  );
  return hindi ? <UiLangProvider value="hi">{view}</UiLangProvider> : view;
}

const shown = () => ALL.filter((name) => screen.queryByRole('group', { name }) !== null).sort();
const stayShown = () => screen.queryByRole('checkbox', { name: 'Stay sought' }) !== null;

describe('the interview asks a paper only what can apply to it', () => {
  it.each(ALL_DEFINITIONS.map((definition) => definition.id))('%s', (paper) => {
    render(<Paper paper={paper} />);
    const notice = paper.startsWith('notice_');
    expect(shown()).toEqual(ALL.filter((name) => !notAsked(paper).includes(name)).sort());
    expect(stayShown()).toBe(!notice && paper !== 'evidence_affidavit' && !REPLIES.includes(paper));
  });

  it('asks a reply its own delay question in English and Hindi, with the deponent topic and no stay', () => {
    for (const paper of REPLIES) {
      render(<Paper paper={paper} />);
      expect(shown()).toEqual((paper === 'replication' ? ['Delay'] : REPLY_HELD).sort());
      expect(screen.getByRole('textbox', { name: 'Is this reply being filed late? If so, why?' })).toBeInTheDocument();
      expect(stayShown()).toBe(false);
      cleanup();
      const view = render(<Paper paper={paper} hindi />);
      expect(screen.getByRole('group', { name: 'देरी' })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'क्या यह जवाब देर से दाख़िल हो रहा है? यदि हाँ, तो क्यों?' }))
        .toBeInTheDocument();
      if (paper === 'replication') {
        expect(screen.queryByRole('group', { name: 'शपथकर्ता का अधिकार' })).toBeNull();
        expect(screen.queryByRole('group', { name: "Deponent's authority" })).toBeNull();
        expect(screen.queryByText('How does the deponent know the facts stated in the affidavit?')).toBeNull();
      } else {
        expect(screen.getByRole('group', { name: 'शपथकर्ता का अधिकार' })).toBeInTheDocument();
        expect(englishLeft(view.container, [translate('hi', 'doctype.question.writ_rejoinder_affidavit.deponent_authority')]))
          .toEqual([]);
      }
      expect(screen.queryByRole('group', { name: 'तात्कालिकता' })).toBeNull();
      cleanup();
    }
  });

  it('keeps on screen a stored answer to a hidden topic of a reply, also after it is cleared', () => {
    const at = '2031-01-01T00:00:00.000Z';
    render(<Paper paper="replication" held={[
      { key: 'urgency', answer: 'Invented stored urgency answer.', notApplicable: false, answeredAt: at },
      { key: 'necessary_parties', answer: '', notApplicable: true, answeredAt: at },
      { key: 'deponent_authority', answer: 'Invented stored authority answer.', notApplicable: false, answeredAt: at },
    ]} />);
    expect(shown()).toEqual(['Delay', "Deponent's authority", 'Necessary parties', 'Urgency'].sort());
    const box = screen.getByRole('textbox', { name: 'Urgency' }) as HTMLTextAreaElement;
    expect(box.value).toBe('Invented stored urgency answer.');
    fireEvent.change(box, { target: { value: '' } });
    expect(shown()).toContain('Urgency');
  });

  it('keeps on screen what a notice already holds, also after it is emptied or unticked', () => {
    const at = '2031-01-01T00:00:00.000Z';
    render(<Paper paper="notice_ni_138" stay={{ sought: false, interimRelief: 'Invented relief' }} held={[
      { key: 'delay', answer: 'Stored invented delay answer.', notApplicable: false, answeredAt: at },
      { key: 'deponent_authority', answer: 'Invented words', notApplicable: false, answeredAt: at },
      { key: 'maintainability_alternative_remedy', answer: '', notApplicable: true, answeredAt: at },
    ]} />);
    const held = ['Delay', "Deponent's authority", 'Maintainability and alternative remedy'];
    expect(shown()).toEqual(held);
    fireEvent.change(screen.getByRole('textbox', { name: "Deponent's authority" }), { target: { value: '' } });
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Not applicable' })[1]!);
    fireEvent.change(screen.getByRole('textbox', { name: 'Interim relief' }), { target: { value: '' } });
    expect(shown()).toEqual(held);
    expect(stayShown()).toBe(true);
  });

  it('counts only the topics it shows, one at a time', () => {
    render(<Paper paper="notice_tpa_106" mode="interview" />);
    expect(screen.queryByText(/Topic \d+ of \d+/)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Delay' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    cleanup();
    render(<Paper paper="counter_affidavit" mode="interview" />);
    expect(screen.getByText('Topic 1 of 6')).toBeTruthy();
    for (let i = 0; i < 5; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Topic 6 of 6')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
