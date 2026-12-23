import { describe, expect, it } from 'vitest';
import { readingResultWords } from '../i18n-areas/reading_result';
import type { ReadingResult } from './contract';
import { readingNoteText } from './readingResult';

const stoppedReview = {
  task: 'review', question: null, points: [], notFound: [], unread: [], lookedAt: null,
  stopped: { limit: 'day_drafts', untilMs: null, partsDone: 1, of: 2 },
} as unknown as ReadingResult;

describe('a review stopped by a limit with no points', () => {
  it('says the headings may not have been assessed, never that nothing was found', () => {
    const note = readingNoteText('reply.pdf', stoppedReview);
    expect(note).not.toContain('Nothing was found under this heading.');
    expect(note).toContain('This heading may not have been assessed');
  });

  it('says the same in Hindi', () => {
    const note = readingNoteText('reply.pdf', stoppedReview, 'hi');
    expect(note).toContain(readingResultWords['reading_result.heading_not_assessed']?.hi ?? '');
    expect(note).not.toContain(readingResultWords['reading_result.heading_empty']?.hi ?? '');
  });
});
