// H5: a very large draft (300 paragraphs, 60 annexures, 40 parties, 80 dates, 50 authorities). The checks the
// workspace runs on every change to the matter — the detail gaps above the Facts list, the notes before the download,
// the export gate and the contradiction list — are the cost of one keystroke. maskDeep runs only when the masked
// preview, the extraction sheet or a send is opened, never on a key typed. Each check here is timed on the large draft.
// Invented names only; every citation is put together from parts.
import { describe, expect, it } from 'vitest';
import { detailGaps } from './factDetails';
import { notesBeforeDownload } from './notesBeforeDownload';
import { exportGate } from './exportGate';
import { inputs, makeMatter, SHAPE } from './checks.speedFixture';

const bestOf = (runs: number, work: () => void): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    work();
    best = Math.min(best, performance.now() - started);
  }
  return best;
};

describe('the checks of a very large draft', () => {
  it('costs one keystroke: the detail gaps, notes, gate and contradictions on 300 paragraphs', () => {
    const { matter, template, contradictionsTemplate } = makeMatter(20310501, SHAPE);
    const built = inputs(matter, template, contradictionsTemplate, 'petition', () => 'made-up');
    const detail = bestOf(3, () => detailGaps(built.detail));
    const notes = bestOf(3, () => notesBeforeDownload(built.notes));
    const gate = bestOf(3, () => exportGate(built.gate));
    const contradictions = bestOf(3, () => built.contradictions());
    console.log(`detailGaps ${detail.toFixed(1)} ms; notesBeforeDownload ${notes.toFixed(1)} ms; `
      + `exportGate ${gate.toFixed(1)} ms; findContradictions ${contradictions.toFixed(1)} ms`);
    expect(detailGaps(built.detail).length).toBeGreaterThan(0);
    expect(notesBeforeDownload(built.notes).length).toBeGreaterThan(0);
    expect(exportGate(built.gate).items.length).toBeGreaterThan(0);
    expect(built.contradictions().length).toBeGreaterThan(0);
    expect(detail).toBeLessThan(60);
    expect(notes).toBeLessThan(140);
    expect(gate).toBeLessThan(120);
    expect(contradictions).toBeLessThan(60);
  }, 30000);
});
