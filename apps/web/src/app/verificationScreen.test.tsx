// The screen shows the blank the paper prints for a link to a verification paragraph, in an old draft and a new one.
// Made-up draft data only (the invented fixture in oldDrafts.fixtures.json with one added verification link).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { BLANK_DETAIL } from '@arzi/core/parts';
import { openDraftStore } from '../storage/draftStore';
import { MatterWorkspace } from './MatterWorkspace';
import fixturesJson from './oldDrafts.fixtures.json';

const fixtures = fixturesJson as unknown as DraftRecord[];
const NOW = '2026-12-21T10:00:00.000Z';
let account = 0;
const freshKey = (): string => `verification-screen-${Date.now()}-${account++}`;
const SENTENCE = `As sworn in paragraph ${BLANK_DETAIL} of the verification.`;

interface LooseParagraph { id: string; text: string }
interface LooseSection { revisions: { paragraphs: LooseParagraph[] }[] }
const recordFor = (id: string, newDraft: boolean): DraftRecord => {
  const found = fixtures.find((one) => one.meta.id === 'old-petition');
  if (found === undefined) throw new Error('missing old-petition fixture');
  const record = structuredClone(found);
  record.meta.id = id;
  const body = record.body as unknown as { paperLayout?: number; sections: Record<string, LooseSection | undefined> };
  if (newDraft) body.paperLayout = 2;
  else delete body.paperLayout;
  const last = (key: string): LooseParagraph[] => {
    const section = body.sections[key];
    const revision = section?.revisions[section.revisions.length - 1];
    if (revision === undefined) throw new Error(`missing section ${key}`);
    return revision.paragraphs;
  };
  const affidavit = last('affidavit');
  const second = affidavit[1] ?? affidavit[0];
  if (second === undefined) throw new Error('missing affidavit paragraph');
  second.text = 'As sworn in paragraph {{para:p-v1}} of the verification.';
  const verification = last('verification');
  const first = verification[0];
  if (first === undefined) throw new Error('missing verification paragraph');
  verification.push({ ...first, id: 'p-v2', text: 'I verify that the statement at {{para:p-v1}} is true.' });
  return record;
};

describe('a verification link on the screen', () => {
  vi.setConfig({ testTimeout: 20000 });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const stableFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
  const mount = async (record: DraftRecord) => {
    const store = await openDraftStore(freshKey());
    await store.put(structuredClone(record));
    render(
      <MatterWorkspace
        draftId={record.meta.id}
        store={store}
        deviceId="device-test"
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-verification-screen"
        fetchImpl={stableFetch}
        now={() => NOW}
        newId={() => 'id-next'}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  };

  it.each([['old', false], ['new', true]] as const)('shows the paper\'s blank in an %s draft', async (label, newDraft) => {
    await mount(recordFor(`verification-link-${label}`, newDraft));
    const shown = document.body.textContent ?? '';
    expect(shown).toContain(SENTENCE);
    expect(shown).not.toContain('As sworn in paragraph [?]');
  });
});
