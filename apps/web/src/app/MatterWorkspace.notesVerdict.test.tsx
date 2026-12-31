// The verdict at the top of Check and download counts the notes still open on both screens: the version 1 panel and
// the panel of a document type other than version 1. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { buildSampleBody } from '@arzi/core/sampleCase';
import { setParagraphBasis } from '@arzi/core/paragraphEdit';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '@arzi/core/matter';
import type { UiLang } from '@arzi/core/signaturesNext';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.setConfig({ testTimeout: 20000 });

const AT = '2031-03-01T10:00:00.000Z';
let ownScroll: PropertyDescriptor | undefined;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;

beforeEach(() => {
  ownScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: () => {} });
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: (query: string) => ({
    matches: true, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }) });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (ownScroll === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  else Object.defineProperty(Element.prototype, 'scrollIntoView', ownScroll);
  Reflect.deleteProperty(window, 'matchMedia');
});

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });
const sec = (sectionId: SectionId, id: string, text = 'An invented paragraph of this draft.'): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1,
  staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(id, text)] }] });

// The sample case is complete once its verification paragraph has a basis and its sections are approved; one row
// added at the end of its list of dates reads earlier than the row above it, which is one open note (and the one
// open thing on the paper, so the verdict is the ready one that counts the note).
const readyWithOneNote = (): MatterBodyV1 => {
  const withBasis = setParagraphBasis(buildSampleBody('en', AT), 'verification', null, 'personal_knowledge');
  const approved = Object.fromEntries(Object.entries(withBasis.sections)
    .map(([key, draft]) => [key, { ...draft, status: 'approved' as const }]));
  return { ...withBasis, sections: approved as MatterBodyV1['sections'], chronology: [...withBasis.chronology, { id: 'c-extra', date: '2031-02-01',
    dateText: '1 February 2031', event: 'A made-up event.', factIds: [], annexureId: null, quote: null,
    status: 'confirmed' as const }] };
};
const petitionBody = (): MatterBodyV1 => readyWithOneNote();
const applicationBody = (): MatterBodyV1 => {
  const base = readyWithOneNote();
  return { ...base, docTypeId: 'misc_application',
    docAnswers: { filed_under: 'Section 22 of the Invented Act' },
    sections: {
    ...base.sections,
    application: sec('application' as SectionId, 'a1', 'The order was passed on [date].'),
    application_affidavit: sec('application_affidavit' as SectionId, 'aa1') } };
};

const verdictOnCheckScreen = async (body: MatterBodyV1, docType: string, uiLang: UiLang): Promise<string> => {
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented draft', docType }, body)]);
  render(
    <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={noFetch} now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined}
      onClose={() => undefined} uiLang={uiLang} />,
  );
  await waitFor(() => expect(screen.queryByText(uiLang === 'hi' ? 'मसौदा खुल रहा है…' : 'Opening draft…')).toBeNull(),
    { timeout: 10_000 });
  const tab = uiLang === 'hi' ? 'जाँच और डाउनलोड' : 'Check and download';
  fireEvent.click(await screen.findByRole('tab', { name: tab }, { timeout: 10_000 }));
  const panel = document.getElementById('panel-check') as HTMLElement;
  await waitFor(() => expect(panel.querySelector('.check-verdict')).not.toBeNull(), { timeout: 10_000 });
  return panel.querySelector('.check-verdict')!.textContent ?? '';
};

describe('the verdict counts the open notes on both Check and download panels', () => {
  it.each([
    ['en', 'Ready to download. 1 thing to look at first.'],
    ['hi', translate('hi', 'polish_q2.verdict.things_one')],
  ] as const)('shows the same one-note words on the version 1 panel and a document type panel (%s)', async (lang, words) => {
    const petition = await verdictOnCheckScreen(petitionBody(), 'petition', lang);
    cleanup();
    const application = await verdictOnCheckScreen(applicationBody(), 'misc_application', lang);
    expect(petition).toBe(words);
    expect(application).toBe(petition);
  });
});
