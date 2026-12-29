// The heading of the list of dates reads on the screen as the Word file prints it: in Hindi for a Hindi paper.
import { describe, expect, it } from 'vitest';
import { hindiHeading } from '@arzi/core/hindiPrint';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { paperListOfDates } from './PaperSheet';

const template = { sectionTitles: { list_of_dates: 'LIST OF DATES AND EVENTS' }, listOfDates: { title: 'LIST OF DATES', columns: [] } } as unknown as CourtTemplateV1;
const matter = (draftLanguage: 'en' | 'hi') => ({ draftLanguage, chronology: [], annexures: [], parties: [] }) as unknown as MatterBodyV1;
const petition = ALL_DEFINITIONS.find((definition) => definition.id === 'petition')!;

describe('the heading of the list of dates', () => {
  it('is Hindi in a Hindi paper and the template\'s own in an English one', () => {
    expect(paperListOfDates(matter('hi'), template, petition).title).toBe(hindiHeading('LIST OF DATES AND EVENTS', 'list_of_dates'));
    expect(paperListOfDates(matter('hi'), template, petition).title).toMatch(/^[\u0900-\u097F ]+$/);
    expect(paperListOfDates(matter('en'), template, petition).title).toBe('LIST OF DATES AND EVENTS');
  });
});
