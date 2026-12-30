// Speed: a draft of 60 paragraphs. One key press (the state update and autosave scheduling) and one save are timed
// 20 times each on the hook with an in-memory store. Each step must stay under 50 ms.
// Invented names and sentences only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter';
import { editParagraph } from '@arzi/core/paragraphEdit';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const NOW_FN = () => NOW;
const NEW_ID = () => 'copy-1';

const SENTENCES = [
  'The petitioner served the notice on the made-up authority on 4 May 2031.',
  'The record shows the fee was paid and the receipt was kept in the file.',
  'The respondent did not deny the statement made in the reply.',
  'The shop was sealed on the day named in the notice and the goods were listed.',
];

const paragraph = (index: number): Paragraph => ({
  id: `facts-${index + 1}`,
  text: `${SENTENCES[index % SENTENCES.length]} Clause ${index + 1} of the invented draft.`,
  factIds: [],
  basis: 'records',
});

const sectionDraft = (paragraphs: Paragraph[]): SectionDraft => ({
  sectionId: 'facts',
  status: 'drafted',
  currentRev: 1,
  revisions: [{
    rev: 1, createdAt: NOW, paragraphs, instruction: null, model: 'made-up-model', promptVersion: 'made-up-1',
  }],
  staleBecause: null,
});

const sixtyParagraphMatter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  sections: { facts: sectionDraft(Array.from({ length: 60 }, (_, i) => paragraph(i))) },
});

const withFirstParagraphTyped = (matter: MatterBodyV1): MatterBodyV1 => {
  const first = (matter.sections.facts as SectionDraft).revisions[0]!.paragraphs[0]!;
  const outcome = editParagraph(matter, {
    sectionId: 'facts', paragraphId: first.id, text: `${first.text} a`, at: NOW,
  });
  return outcome.ok ? outcome.matter : matter;
};

// The 50 ms check: fails when any step took 50 ms or more.
const expectEveryStepUnder = (times: number[], limitMs = 50): void => {
  for (const t of times) expect(t).toBeLessThan(limitMs);
};

afterEach(() => cleanup());

describe('a draft of 60 paragraphs', () => {
  it('types one key press and saves once in under 50 ms over 20 runs each', async () => {
    const opening: DraftRecord = record({}, sixtyParagraphMatter() as unknown as Record<string, unknown>);
    const fake = fakeStore([opening]);
    const h = renderHook(() => useMatterAutosave({
      store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: NOW_FN, newId: NEW_ID,
    }));
    expect(h.result.current.matter.sections.facts?.revisions[0]?.paragraphs).toHaveLength(60);

    const pressTimes: number[] = [];
    const saveTimes: number[] = [];
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    for (let i = 0; i < 20; i += 1) {
      // One key press: the state update and autosave scheduling.
      const pressStart = performance.now();
      act(() => {
        h.result.current.editWith(withFirstParagraphTyped);
      });
      pressTimes.push(performance.now() - pressStart);
      // The press scheduled a write and did not write by itself.
      expect(h.result.current.pending).toBe(true);
      expect(fake.store.replaceIf).toHaveBeenCalledTimes(i);

      // One save: the write of that change to the store.
      const saveStart = performance.now();
      await act(async () => {
        await h.result.current.flush();
      });
      saveTimes.push(performance.now() - saveStart);
    }
    const idleTimers = timeoutSpy.mock.calls.filter(([, ms]) => ms === 1000).length;
    timeoutSpy.mockRestore();
    const bestPress = Math.min(...pressTimes);
    const bestSave = Math.min(...saveTimes);
    process.stderr.write(`TIMES key press best ${bestPress.toFixed(2)} ms max ${Math.max(...pressTimes).toFixed(2)} ms; ` +
      `save best ${bestSave.toFixed(2)} ms max ${Math.max(...saveTimes).toFixed(2)} ms\n`);
    // Every edit scheduled the idle save timer.
    expect(idleTimers).toBeGreaterThanOrEqual(20);
    const stored = fake.rows.get('d1') as DraftRecord;
    const storedParagraphs = (stored.body as unknown as MatterBodyV1).sections.facts?.revisions[0]?.paragraphs ?? [];
    expect(storedParagraphs).toHaveLength(60);
    expect(storedParagraphs.map((p) => p.id)).toEqual(Array.from({ length: 60 }, (_, i) => `facts-${i + 1}`));
    expect(storedParagraphs.map((p) => p.text)).toEqual(
      Array.from({ length: 60 }, (_, i) => (i === 0 ? `${paragraph(0).text}${' a'.repeat(20)}` : paragraph(i).text)));
    expect(fake.store.replaceIf).toHaveBeenCalledTimes(20);
    expectEveryStepUnder(pressTimes);
    expectEveryStepUnder(saveTimes);
  });

  it('fails the 50 ms check when one of 20 saves takes 82 ms', async () => {
    expect(() => expectEveryStepUnder([1, 2, 82])).toThrow();
    const opening: DraftRecord = record({}, sixtyParagraphMatter() as unknown as Record<string, unknown>);
    const fake = fakeStore([opening]);
    const realReplace = fake.store.replaceIf.getMockImplementation()!;
    let calls = 0;
    fake.store.replaceIf.mockImplementation(async (id, expected, next) => {
      calls += 1;
      if (calls === 5) await new Promise((r) => setTimeout(r, 80));
      return realReplace(id, expected, next);
    });
    const h = renderHook(() => useMatterAutosave({
      store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: NOW_FN, newId: NEW_ID,
    }));
    const saveTimes: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      act(() => {
        h.result.current.editWith(withFirstParagraphTyped);
      });
      const saveStart = performance.now();
      await act(async () => {
        await h.result.current.flush();
      });
      saveTimes.push(performance.now() - saveStart);
    }
    process.stderr.write(`SPIKE save max ${Math.max(...saveTimes).toFixed(2)} ms\n`);
    expect(() => expectEveryStepUnder(saveTimes)).toThrow();
  });
});
