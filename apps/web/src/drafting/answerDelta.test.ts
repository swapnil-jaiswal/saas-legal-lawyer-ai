// What a model answer adds, and how it lands on the newest body. The defect these tests hold down: a runner returns
// its snapshot of the matter plus the new part, and copying that back replaces what the advocate typed meanwhile.
import { describe, expect, it } from 'vitest';
import type { ChronologyEntry, MatterBodyV1, Question } from '@arzi/core/matter';
import { extractDelta, withExtractAnswer, withSectionAnswer } from './answerDelta';
import { revisionInForce } from '@arzi/core/sections';

const AT = '2026-12-13T10:00:00.000Z';
const q = (id: string, text: string): Question =>
  ({ id, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: AT, answeredAt: null });

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'typed before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const chronologyEntry = () => ({ id: 'c1', date: '2026-01-05', event: 'Dismissal', quote: null } as unknown as ChronologyEntry);

const revision = (rev: number, id: string, text: string) => ({ rev, createdAt: AT, paragraphs: [{ id, text, factIds: ['f1'], basis: null }],
  instruction: null, model: null, promptVersion: null });

describe('withSectionAnswer', () => {
  it('adds only the new revision and the new questions, so text typed during the call survives', () => {
    const sent = base();
    // What runSection returns: the snapshot it was given, plus one revision and one question.
    const answer: MatterBodyV1 = { ...sent, questions: [q('q1', 'Who served the notice?')],
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'p1', 'Drafted text.')] } } };
    // The advocate typed a new bare fact while the call ran.
    const typed: MatterBodyV1 = { ...sent, bareFacts: 'typed during the call' };

    const next = withSectionAnswer(typed, sent, answer, 'facts', 'the matter changed');

    expect(next?.bareFacts).toBe('typed during the call');
    expect(next?.sections.facts?.revisions).toHaveLength(1);
    expect(next?.sections.facts?.revisions[0]?.paragraphs[0]?.text).toBe('Drafted text.');
    expect(next?.questions.map((row) => row.id)).toEqual(['q1']);
    expect(next?.sections.facts?.status).toBe('drafted');
  });

  it('numbers the new revision from the highest one stored, never from the snapshot', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'n1', 'first, from the answer')] } } };
    // Another tab already added revision 2 while the call ran.
    const current = base({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null,
      revisions: [revision(1, 'a1', 'first'), revision(2, 'b1', 'second, made elsewhere')] } } });

    const next = withSectionAnswer(current, sent, answer, 'facts', 'the matter changed');

    expect(next?.sections.facts?.currentRev).toBe(3);
    expect(next?.sections.facts?.revisions.map((row) => row.rev)).toEqual([1, 2, 3]);
  });

  it('keeps at most 20 revisions, dropping the oldest when the answer adds a 21st', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'n1', 'the newest, from the answer')] } } };
    const many = Array.from({ length: 20 }, (_, i) => revision(i + 1, `p${i + 1}`, `wording ${i + 1}`));
    const current = base({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 20, staleBecause: null,
      revisions: many } } });

    const next = withSectionAnswer(current, sent, answer, 'facts', 'the matter changed');

    expect(next?.sections.facts?.revisions).toHaveLength(20);
    expect(next?.sections.facts?.revisions.map((row) => row.rev)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 2));
    expect(next?.sections.facts?.currentRev).toBe(21);
  });

  it('marks the new section stale when a fact or the register changed while the call ran', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'a1', 'from the old facts')] } } };
    const factMoved = base({ facts: [{ id: 'f1', text: 'a newer version of the fact', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }] });
    const partiesMoved = base({ parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Z. Q.'], description: '' }] });

    const staleByFact = withSectionAnswer(factMoved, sent, answer, 'facts', 'the facts changed');
    const staleByParty = withSectionAnswer(partiesMoved, sent, answer, 'facts', 'the parties changed');

    expect(staleByFact?.sections.facts?.status).toBe('stale');
    expect(staleByFact?.sections.facts?.staleBecause).toBe('the facts changed');
    expect(staleByParty?.sections.facts?.status).toBe('stale');
  });

  it('adds a revision whose same words stand on a different confirmed fact', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null,
        revisions: [revision(1, 'a1', 'once'), { ...revision(2, 'a1', 'once'), paragraphs: [{ id: 'a1', text: 'once', factIds: ['f9'], basis: null }] }] } } };
    const alreadyThere = base({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [revision(1, 'a1', 'once')] } } });

    const next = withSectionAnswer(alreadyThere, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.revisions).toHaveLength(2);
    expect(revisionInForce(next?.sections.facts)?.paragraphs[0]?.factIds).toEqual(['f9']);
  });

  it('keeps the advocate basis when an answer repeats the same words and links', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null,
        revisions: [revision(1, 'a1', 'once'), { ...revision(2, 'a1', 'once'), paragraphs: [{ id: 'a1', text: 'once', factIds: ['f1'], basis: null }] }] } } };
    const alreadyThere = base({ sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ ...revision(1, 'a1', 'once'), paragraphs: [{ id: 'a1', text: 'once', factIds: ['f1'], basis: 'records' }] }] } } });

    const next = withSectionAnswer(alreadyThere, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.revisions).toHaveLength(1);
    const inForce = revisionInForce(next?.sections.facts);
    expect(inForce?.paragraphs[0]?.basis).toBe('records');
    expect(next?.sections.facts?.status).toBe('approved');
  });

  it('does not add the same revision twice', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'a1', 'once')] } } };
    const alreadyThere = base({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [revision(1, 'a1', 'once')] } } });

    const next = withSectionAnswer(alreadyThere, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.revisions).toHaveLength(1);
  });

  it('adds a fresh answer whose words match an older revision while a newer one is in force', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'p1', 'the older wording')] } } };
    const current = base({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null,
      revisions: [revision(1, 'p1', 'the older wording'), revision(2, 'p1', 'the newer wording')] } } });

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.revisions.map((row) => row.rev)).toEqual([1, 2, 3]);
    expect(next?.sections.facts?.currentRev).toBe(3);
    expect(next?.sections.facts?.revisions[2]?.paragraphs[0]?.text).toBe('the older wording');
  });

  it('an answer with no section is not applied', () => {
    const sent = base();
    expect(withSectionAnswer(sent, sent, sent, 'facts', 'changed')).toBeNull();
  });

  // Finding 8: an answer that brought no paragraph keeps the revision in force and still keeps its questions.
  it('keeps the revision in force and its status when the answer added no revision', () => {
    const stored = { sectionId: 'facts' as const, status: 'approved' as const, currentRev: 2, staleBecause: null,
      revisions: [revision(1, 'p1', 'the first wording'), revision(2, 'p1', 'the approved wording')] };
    const current = base({ sections: { facts: stored } });
    // What runSection returns when every paragraph was dropped: the snapshot's own section plus the new question.
    const answer: MatterBodyV1 = { ...current, questions: [q('q1', 'Which fact supports it?')] };

    const next = withSectionAnswer(current, current, answer, 'facts', 'changed');

    expect(next?.sections.facts).toEqual(stored);
    expect(next?.questions.map((row) => row.id)).toEqual(['q1']);
  });

  it('keeps the questions of an empty answer for a section that held no draft', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent, questions: [q('q1', 'why')] };

    const next = withSectionAnswer(sent, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts).toBeUndefined();
    expect(next?.questions.map((row) => row.id)).toEqual(['q1']);
  });

  it('leaves a stale section stale when the answer added no revision', () => {
    const stored = { sectionId: 'facts' as const, status: 'stale' as const, currentRev: 1, staleBecause: 'a fact changed',
      revisions: [revision(1, 'p1', 'the stale wording')] };
    const current = base({ sections: { facts: stored } });
    const answer: MatterBodyV1 = { ...current, questions: [q('q1', 'why')] };

    const next = withSectionAnswer(current, current, answer, 'facts', 'the facts changed');

    expect(next?.sections.facts).toEqual(stored);
    expect(next?.questions.map((row) => row.id)).toEqual(['q1']);
  });

  it('applies nothing when the newest body already holds the question the answer brought', () => {
    const sent = base();
    const current = base({ questions: [q('q1', 'why')] });
    const answer: MatterBodyV1 = { ...sent, questions: [q('q1', 'why')] };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next).toBeNull();
  });
});

// Finding 5, second round: the guard belongs here too, not only in runSection. An answer whose new revision holds no
// words would make an empty revision the one in force, and an approved section would blank on screen.
describe('withSectionAnswer: a revision with no words is not applied (finding 5)', () => {
  const stored = { sectionId: 'facts' as const, status: 'approved' as const, currentRev: 2, staleBecause: null,
    revisions: [
      { rev: 1, createdAt: '2026-12-13T09:00:00.000Z', paragraphs: [{ id: 'p1', text: 'the first wording.', factIds: [], basis: null }],
        instruction: null, model: null, promptVersion: null },
      { rev: 2, createdAt: '2026-12-13T09:30:00.000Z', paragraphs: [{ id: 'p1', text: 'the approved wording.', factIds: [], basis: null }],
        instruction: null, model: null, promptVersion: null },
    ] };
  const current = (): MatterBodyV1 => base({ sections: { facts: stored } });
  /** The answer as runSection returns it when the last revision holds these paragraphs. */
  const answerOf = (paragraphs: { id: string; text: string; factIds: string[]; basis: null }[],
    questions: Question[] = []): MatterBodyV1 => ({
    ...current(),
    questions,
    sections: { facts: { ...stored, currentRev: 3, revisions: [...stored.revisions,
      { rev: 3, createdAt: '2026-12-13T10:00:00.000Z', paragraphs, instruction: null, model: null, promptVersion: null }] } },
  });

  it('keeps the revision in force when the new revision holds no paragraph', () => {
    const next = withSectionAnswer(current(), current(), answerOf([]), 'facts', 'changed');
    expect(next).toBeNull();
  });

  it('keeps the revision in force when every paragraph is blank or the clean-up placeholder', () => {
    for (const paragraphs of [
      [{ id: 'p3', text: '', factIds: [], basis: null }],
      [{ id: 'p3', text: '   ', factIds: [], basis: null }, { id: 'p4', text: '\n\t', factIds: [], basis: null }],
      [{ id: 'p3', text: '\u00a0\u2003', factIds: [], basis: null }],
      [{ id: 'p3', text: '[citation removed].', factIds: [], basis: null }],
      [{ id: 'p3', text: '([citation removed]),', factIds: [], basis: null }],
    ]) {
      const next = withSectionAnswer(current(), current(), answerOf(paragraphs), 'facts', 'changed');
      expect(next, JSON.stringify(paragraphs)).toBeNull();
    }
  });

  it('still applies the revision when one paragraph holds words', () => {
    const next = withSectionAnswer(current(), current(),
      answerOf([{ id: 'p3', text: '   ', factIds: [], basis: null },
        { id: 'p4', text: 'The ground as revised.', factIds: [], basis: null }]), 'facts', 'changed');
    expect(next?.sections.facts?.currentRev).toBe(3);
    expect(next?.sections.facts?.revisions.at(-1)?.paragraphs.map((row) => row.text))
      .toEqual(['   ', 'The ground as revised.']);
  });

  it('keeps the questions of a new revision with no words', () => {
    const next = withSectionAnswer(current(), current(), answerOf([], [q('q1', 'Which fact supports it?')]), 'facts',
      'changed');
    expect(next?.sections.facts).toEqual(stored);
    expect(next?.questions.map((row) => row.id)).toEqual(['q1']);
  });
});

describe('withExtractAnswer', () => {
  it('adds the new facts, chronology entries and questions, and keeps what was typed meanwhile', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent, bareFacts: 'typed before the call',
      facts: [{ id: 'f1', text: 'Zorvan Quillfeather was dismissed.', source: 'bare_facts', status: 'proposed', quote: null, createdAt: AT }],
      chronology: [chronologyEntry()],
      questions: [q('q1', 'When was the order served?')] };
    const typed: MatterBodyV1 = { ...sent, bareFacts: 'typed during the call' };

    const next = withExtractAnswer(typed, sent, answer);

    expect(next.bareFacts).toBe('typed during the call');
    expect(next.facts.map((row) => row.id)).toEqual(['f1']);
    expect(next.chronology.map((row) => row.id)).toEqual(['c1']);
    expect(next.questions.map((row) => row.id)).toEqual(['q1']);
  });

  it('never repeats a row the newest body already holds', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent, facts: [{ id: 'f1', text: 'a fact', source: 'bare_facts', status: 'proposed', quote: null, createdAt: AT }] };
    const alreadyThere = base({ facts: [{ id: 'f1', text: 'a fact', source: 'bare_facts', status: 'proposed', quote: null, createdAt: AT }] });

    const next = withExtractAnswer(alreadyThere, sent, answer);

    expect(next.facts).toHaveLength(1);
  });

  it('reports the same delta the runner buried in its answer', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent, questions: [q('q1', 'why')] };
    expect(extractDelta(sent, answer)).toEqual({ kind: 'extract', facts: [], chronology: [], questions: [q('q1', 'why')] });
  });
});

describe('rows with the same id are not new', () => {
  it('a fact whose id the snapshot already had is not added again', () => {
    const fact = { id: 'f1', text: 'same', source: 'bare_facts' as const, status: 'confirmed' as const, quote: null, createdAt: AT };
    const sent = base({ facts: [fact] });
    const answer: MatterBodyV1 = { ...sent, facts: [fact] };
    const next = withExtractAnswer(sent, sent, answer);
    expect(next.facts).toHaveLength(1);
  });
});

// The inputs of a section are everything the request carries: the parties, the confirmed facts, the confirmed
// chronology, the annexures, the interview answers, the impugned order, the relief, the stay and the answered
// questions. An answer made from inputs that have since moved must say so, whatever moved; text no request carries
// must never make it say so for no reason.
describe('withSectionAnswer: an answer made from inputs that moved meanwhile', () => {
  const confirmed = (over: Partial<ChronologyEntry> = {}): ChronologyEntry =>
    ({ id: 'c1', date: '2026-01-05', dateText: '5 January 2026', event: 'The order was served', factIds: [],
      annexureId: null, quote: null, status: 'confirmed', ...over });
  const annexure = () => ({ id: 'an1', label: 'Annexure 1', description: 'the order', date: null,
    attached: false, scanned: false });
  const answered = (): Question => ({ id: 'q1', origin: 'model', sectionId: 'facts', text: 'Who served it?',
    factKey: null, status: 'answered', answer: 'The clerk of the court', createdAt: AT, answeredAt: AT });
  const draftedAnswer = (from: MatterBodyV1): MatterBodyV1 => ({ ...from,
    sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [revision(1, 'a1', 'drafted from the old inputs')] } } });

  const moved: [string, MatterBodyV1][] = [
    ['a confirmed chronology entry', base({ chronology: [confirmed({ event: 'The order was served late' })] })],
    ['an annexure', base({ annexures: [annexure()] })],
    ['an interview answer', base({ interview: [{ key: 'urgency', answer: 'monetary loss', notApplicable: false,
      answeredAt: AT } as MatterBodyV1['interview'][number]] })],
    ['the impugned order', base({ impugnedOrder: { text: 'the order', date: null, authority: 'the court',
      reference: '1' } })],
    ['the relief sought', base({ reliefSought: 'a stay of the order' })],
    ['the stay', base({ stay: { sought: true, interimRelief: 'until the next date' } })],
    ['an answered question', base({ questions: [answered()] })],
    ['the parties', base({ parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather',
      aliases: ['Z. Q.'], description: '' }] })],
    ['a confirmed fact', base({ facts: [{ id: 'f1', text: 'a newer fact', source: 'bare_facts', status: 'confirmed',
      quote: null, createdAt: AT }] })],
  ];

  it.each(moved)('is stored, and marked out of date, when %s changed while the call ran', (_what, current) => {
    const sent = base();
    const next = withSectionAnswer(current, sent, draftedAnswer(sent), 'facts', 'an input changed');

    // Stored: the words are kept and the section holds the new revision.
    expect(next?.sections.facts?.revisions.map((row) => row.paragraphs[0]?.text)).toEqual(['drafted from the old inputs']);
    // Marked out of date, with the reason, so the advocate is not shown an answer as current when it is not.
    expect(next?.sections.facts?.status).toBe('stale');
    expect(next?.sections.facts?.staleBecause).toBe('an input changed');
  });

  it('marks stale when the draft language changed while the call ran', () => {
    const sent = base({ draftLanguage: 'en' });
    const current = base({ draftLanguage: 'hi' });
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [revision(1, 'a1', 'The notice was served.')] } } };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'inputs changed');

    expect(next?.sections.facts?.status).toBe('stale');
    expect(next?.sections.facts?.staleBecause).toBe('inputs changed');
  });

  it('marks stale when a section the request carries as context changed while the call ran', () => {
    const sent = base();
    const factsDraft = { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
      revisions: [revision(1, 'f1', 'The notice was served.')] };
    const current = base({ sections: { facts: factsDraft } });
    const answer: MatterBodyV1 = { ...sent,
      sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [revision(1, 'g1', 'Drafted grounds.')] } } };

    const next = withSectionAnswer(current, sent, answer, 'grounds', 'inputs changed');

    expect(next?.sections.grounds?.status).toBe('stale');
    expect(next?.sections.grounds?.staleBecause).toBe('inputs changed');
  });

  it('leaves the revision current when an authority whose passage text is not available is added', () => {
    const authority = { id: 'a1', ikDocId: 'doc-1', title: 'A reported decision', citation: '2033:DHC:1234',
      court: 'Delhi High Court', date: '2033-01-01', fetchedAt: AT };
    const entry = { authority, source: 'search' as const, addedAt: AT, identity: 'pending' as const,
      passages: [{ id: 'ps1', start: 0, end: 20, sha256: 'a'.repeat(64) }] };
    const sent = base();
    const current = base({ authorities: [entry] });

    const next = withSectionAnswer(current, sent, draftedAnswer(sent), 'facts', 'an input changed', undefined, () => null);

    expect(next?.sections.facts?.revisions.map((row) => row.paragraphs[0]?.text)).toEqual(['drafted from the old inputs']);
    expect(next?.sections.facts?.status).toBe('drafted');
    expect(next?.sections.facts?.staleBecause).toBeNull();
  });

  it('still marks stale when an authority whose passage text is verified changed while the call ran', () => {
    const authority = { id: 'a1', ikDocId: 'doc-1', title: 'A reported decision', citation: '2033:DHC:1234',
      court: 'Delhi High Court', date: '2033-01-01', fetchedAt: AT };
    const entry = (sha256: string) => ({ authority, source: 'search' as const, addedAt: AT,
      identity: 'pending' as const, passages: [{ id: 'ps1', start: 0, end: 20, sha256 }] });
    const sent = base({ authorities: [entry('a'.repeat(64))] });
    const current = base({ authorities: [entry('b'.repeat(64))] });

    const next = withSectionAnswer(current, sent, draftedAnswer(sent), 'facts', 'an input changed', undefined,
      () => 'the verified passage');

    expect(next?.sections.facts?.status).toBe('stale');
    expect(next?.sections.facts?.staleBecause).toBe('an input changed');
  });

  it('marks stale when an authority passage the request carries changed while the call ran', () => {
    const authority = { id: 'a1', ikDocId: 'doc-1', title: 'A reported decision', citation: '2033:DHC:1234',
      court: 'Delhi High Court', date: '2033-01-01', fetchedAt: AT };
    const entry = (sha256: string) => ({ authority, source: 'search' as const, addedAt: AT,
      identity: 'pending' as const, passages: [{ id: 'ps1', start: 0, end: 20, sha256 }] });
    const sent = base({ authorities: [entry('a'.repeat(64))] });
    const current = base({ authorities: [entry('b'.repeat(64))] });
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [revision(1, 'a1', 'Drafted facts.')] } } };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'inputs changed');

    expect(next?.sections.facts?.status).toBe('stale');
    expect(next?.sections.facts?.staleBecause).toBe('inputs changed');
  });

  it.each([
    ['the bare facts', base({ bareFacts: 'typed during the call' })],
    ['a chronology entry that is not confirmed', base({ chronology: [confirmed({ status: 'proposed',
      event: 'an unconfirmed note' })] })],
    ['a question that is only open', base({ questions: [q('q2', 'still open?')] })],
  ])('is stored as drafted when only %s changed, because no request carries it', (_what, current) => {
    const sent = base();
    const next = withSectionAnswer(current, sent, draftedAnswer(sent), 'facts', 'an input changed');

    expect(next?.sections.facts?.revisions.map((row) => row.paragraphs[0]?.text)).toEqual(['drafted from the old inputs']);
    expect(next?.sections.facts?.status).toBe('drafted');
    expect(next?.sections.facts?.staleBecause).toBeNull();
  });
});

describe('withSectionAnswer applied twice', () => {
  it('writes no duplicate when the answer matches the revision in force though its record sits earlier', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent,
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'a1', 'once')] } } };
    const current = base({ sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [revision(1, 'a1', 'once'), revision(2, 'b1', 'another wording')] } } });

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.revisions.map((row) => row.rev)).toEqual([1, 2]);
    expect(next?.sections.facts?.currentRev).toBe(1);
  });
});
