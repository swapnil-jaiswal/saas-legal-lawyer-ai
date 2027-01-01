// A miscellaneous application whose affidavit opening line prints blanks for the deponent's age, parentage and
// address must not show "Ready to download." while those blanks stand.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
];
const para = (id: string, text: string): Paragraph =>
  ({ id, text, factIds: [], basis: 'personal_knowledge' });
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const misc = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'misc_application',
  paperLayout: 2,
  parties,
  docAnswers: { filed_under: 'Invented provision of the Invented Act, 2026' },
  caseDetails: { court: 'Invented District Court', advocateName: 'Invented Mira', advocateEnrolment: 'UP 0000/2020',
    counselFor: 'the applicant', caseNumber: 'MIsc 000 of 2026', deponent: 'Zorvan Quillfeather',
    place: 'Invented Town', date: '2026-12-30' },
  sections: {
    application: section('application', [para('application-p1', 'The applicant seeks an invented order.')]),
    application_affidavit: section('application_affidavit',
      [para('application_affidavit-p1', 'The deponent states the invented facts.')]),
  },
});

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the miscellaneous application export screen and the blanks in the affidavit opening', () => {
  it('keeps an older draft downloadable and only warns of the same blanks', async () => {
    const { paperLayout: _layout, ...old } = misc();
    const s = fakeStore([record({ id: 'd1', title: 'Invented application', docType: 'misc_application' },
      old as unknown as Record<string, unknown>)]);
    render(
      <MatterWorkspace draftId="d1" store={s.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
        fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
        now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} />,
    );
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    expect((screen.getByRole('button', { name: 'Download Word file' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('blocks the download and names each blank instead of saying Ready to download', async () => {
    const s = fakeStore([record({ id: 'd1', title: 'Invented application', docType: 'misc_application' },
      misc() as unknown as Record<string, unknown>)]);
    render(
      <MatterWorkspace draftId="d1" store={s.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
        fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
        now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} />,
    );
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    expect(screen.queryByText('Ready to download.')).toBeNull();
    expect(screen.getByText('Not ready. 1 thing to fix before download')).toBeInTheDocument();
    expect((screen.getByRole('button', { name: 'Download Word file' }) as HTMLButtonElement).disabled).toBe(true);
    for (const label of [/Affidavit opening, line \d+, deponent age/, /Affidavit opening, line \d+, deponent parentage/,
      /Affidavit opening, line \d+, deponent address/]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});
