// The whole workspace read in Hindi, for a petition: every tab is opened and every word on it is looked at, and the
// only English left is what the advocate typed and the names of things that keep their name in any language.
// The English lines each area already translated are its own tests' business; this one asks the joined screen the
// question no single area can answer: with all six tabs put together and read in Hindi, is anything still English?
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { englishLeft } from '../i18n/testing';

// The two builders of hidden words belong to the piece that builds them (V6A). Until it lands they are stood in for
// here, so this file proves the workspace's own wiring; nothing else of '@arzi/core/hiddenWords' is replaced.
vi.mock('@arzi/core/hiddenWords', async (importOriginal) => {
  const real = await importOriginal<typeof import('@arzi/core/hiddenWords')>();
  return {
    ...real,
    addHiddenWord: (parties: readonly { order: number; name: string; aliases: string[] }[], text: string,
      newId: () => string) => {
      const word = text.trim().replace(/\s+/g, ' ');
      const order = parties.reduce((top, party) => Math.max(top, party.order), 0) + 1;
      return { ok: true as const, parties: [...parties, {
        id: newId(), role: 'other_person' as const, order, name: word, aliases: [], description: '', hidden: true as const,
      }] };
    },
    suggestPlaces: (text: string): string[] =>
      [...text.matchAll(/(?:\p{Lu}[\p{L}]*\s+){1,3}(?:school|college|office|bank)/gu)].map((match) => match[0].trim()),
  };
});

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const TITLE = 'The test petition of a made-up matter';
const FACTS = 'The order came by hand on a Tuesday.';
const COURT = 'Delhi High Court';
const PLACE = 'Delhi';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'p2', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];

const matter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  bareFacts: FACTS,
  caseDetails: { court: COURT, place: PLACE },
  annexures: [{ id: 'a1', label: '', description: 'The order under challenge', date: null, attached: false, scanned: false }],
  facts: [{ id: 'f1', text: FACTS, quote: FACTS, source: 'advocate', status: 'confirmed', createdAt: NOW }],
});

// What may stay in Latin letters: the words the test itself put on the screen, and the fixed signs the screens print
// beside them — a mask token, a paper size, a file kind and the names Arzi, Google and Word, which are not translated.
const DATA: readonly (string | RegExp)[] = [
  TITLE, NAME_A, NAME_B, FACTS, COURT, PLACE, 'The order under challenge',
  /\[\[PARTY_\d+\]\]/, 'Arzi', 'Google', 'Word', 'PDF', 'A4', 'Draft',
  // A file kind and a media type are file names, not words: the sentence around them is the app's and reads in Hindi.
  '.txt', '.docx', '.pdf', 'text/plain', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  // The label the template makes for the annexure in the list is the template's data, not this screen's words.
  /Annexure No\. \d+/,
  // The file name is made from the typed title, so it carries that title and the date, and nothing else.
  /The-test-petition-of-a-made-up-matter-[\d-]+/,
  // The export panel lists the format values nobody has checked yet by the path each one has in the format, and the
  // case details still to fill in by the name of the field. Both are the format's and the matter's own names, which
  // identify a value and are never translated; the words around them are the app's.
  /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/,
  'Legal', 'bench', 'case number', 'advocate name', 'advocate enrolment', 'counsel for', 'deponent', 'date',
  'header', 'footer',
  // The name of the format the draft was written with is the format's own, and this one is made up.
  'Lucknow Bench (provisional)',
];

const TABS = ['प्रविष्टि', 'पूर्वावलोकन', 'खंड', 'प्रश्न', 'प्राधिकार', 'निर्यात'];

const mount = () => {
  const { store } = fakeStore([record({ id: 'd1', title: TITLE, docType: 'petition' }, { ...matter() })]);
  return render(
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      uiLang="hi"
    />,
  );
};

afterEach(() => {
  cleanup();
});

describe('the whole workspace in Hindi', () => {
  it('leaves no English on any tab of a petition but the typed words and the names that keep their name', async () => {
    mount();
    // Every tab answers for itself in Hindi, so the tab list is the first thing proved.
    for (const name of TABS) expect(await screen.findByRole('tab', { name })).toBeTruthy();

    for (const name of TABS) {
      fireEvent.click(screen.getByRole('tab', { name }));
      // The pane of the chosen tab is the one shown; the other five are empty and hidden.
      const pane = document.querySelector('[role="tabpanel"]:not([hidden])');
      expect(pane).not.toBeNull();
      expect(englishLeft(pane as Element, DATA), `English left on the ${name} tab`).toEqual([]);
    }
  });
});
