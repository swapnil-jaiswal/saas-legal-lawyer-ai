// Part A finding 2: the citation result the export gate gets covers only the texts the selected file prints.
// The reviewer opened a petition draft, put an invented citation in the stay application only, and found the
// Petition download blocked with "Citations need work"; the other way round is the same defect. A citation in a
// text both files share (here the case details) still blocks each file that prints it, and a marker in a printed
// text the check does not read is never let through. The Authorities tab keeps its view of the whole matter.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Basis, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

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

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];

// An invented reporter citation, in the shape the shared scanner reads as a citation and the list does not hold.
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');

const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph =>
  ({ id, text, factIds: [], basis });

const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }],
});

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });

const mount = (body: MatterBodyV1) => {
  const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented petition', docType: 'petition' }, { ...body })]);
  render(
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
    />,
  );
  return { store, rows };
};

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// The one control that says which file the Export screen is about.
const chooseDocument = async (label: string) => {
  fireEvent.change(screen.getByLabelText('Document'), { target: { value: label } });
  await tick(10);
};

const download = () => screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement;
const citationsText = () => screen.queryAllByText(/Citations need work/).map((node) => node.textContent ?? '').join(' ');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the export gate reads the citations of the file it is about', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  it('lets the petition download with a citation that stands only in the stay, and stops the stay', async () => {
    mount(matter({ sections: {
      stay_application: section('stay_application', [para('s-1', `The order is reported in ${CITE}.`)]),
      stay_affidavit: section('stay_affidavit', [para('sa-1', 'An invented affidavit.', 'personal_knowledge')]),
    } }));
    await tick(10);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(10);

    expect(download()).toBeEnabled();
    expect(citationsText()).toBe('');

    await chooseDocument('stay');
    expect(download()).toBeDisabled();
    expect(citationsText()).toContain('Citations need work');
  });

  it('lets the stay download with a citation that stands only in the petition, and stops the petition', async () => {
    mount(matter({ sections: {
      facts: section('facts', [para('f-1', `The order is reported in ${CITE}.`)]),
      stay_application: section('stay_application', [para('s-1', 'An invented application.')]),
      stay_affidavit: section('stay_affidavit', [para('sa-1', 'An invented affidavit.', 'personal_knowledge')]),
    } }));
    await tick(10);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(10);

    // The petition is the file this screen starts on, and its own text holds the citation.
    expect(download()).toBeDisabled();
    expect(citationsText()).toContain('Citations need work');

    await chooseDocument('stay');
    expect(download()).toBeEnabled();
    expect(citationsText()).toBe('');
  });

  it('stops both files for a citation in a text both print, and shows it on each', async () => {
    mount(matter({
      caseDetails: { counselFor: `Zq Invented Side, per ${CITE}` },
      sections: {
        facts: section('facts', [para('f-1', 'An invented fact.')]),
        stay_application: section('stay_application', [para('s-1', 'An invented application.')]),
        stay_affidavit: section('stay_affidavit', [para('sa-1', 'An invented affidavit.', 'personal_knowledge')]),
      },
    }));
    await tick(10);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(10);

    expect(download()).toBeDisabled();
    expect(citationsText()).toContain('Citations need work');

    await chooseDocument('stay');
    expect(download()).toBeDisabled();
    expect(citationsText()).toContain('Citations need work');
  });

  it('stops both files for a citation marker in a printed text the check does not read', async () => {
    mount(matter({
      caseDetails: { counselFor: 'Zq Invented Side {{cite:a1#ps1}}' },
      sections: {
        facts: section('facts', [para('f-1', 'An invented fact.')]),
        stay_application: section('stay_application', [para('s-1', 'An invented application.')]),
        stay_affidavit: section('stay_affidavit', [para('sa-1', 'An invented affidavit.', 'personal_knowledge')]),
      },
    }));
    await tick(10);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(10);

    const places = () => screen.getAllByRole('region', { name: 'Before the file is written' })
      .map((region) => within(region).getByText('Citations need work: add the missing authorities to the list, then export again.'))
      .map((node) => node.closest('li')?.textContent ?? '');
    expect(download()).toBeDisabled();
    expect(places().join(' ')).toContain('Case details, counsel for');

    await chooseDocument('stay');
    expect(download()).toBeDisabled();
    expect(places().join(' ')).toContain('Case details, counsel for');
  });
});
