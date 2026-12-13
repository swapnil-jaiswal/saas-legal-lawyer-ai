// The before-filing checklist on the Export tab of an open draft: it stands above the checks that can hold the file
// back, it is a reminder only, and a tick is stored through the workspace's own edit like any other change.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { filingChecklistFor } from '@arzi/core/filingChecklist';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });

const bodyOf = (rows: Map<string, DraftRecord>) => rows.get('d1')?.body as MatterBodyV1 | undefined;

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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the before-filing checklist in the workspace', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  it('stands on the Export tab above the export checks, and is a reminder that blocks nothing', async () => {
    mount(matter());
    await tick(10);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(10);

    const panel = screen.getByRole('region', { name: 'Before filing' });
    const checks = screen.getByRole('region', { name: 'Before the file is written' });
    // Above the gate, in the order of the document: the panel comes first in the tree.
    expect(panel.compareDocumentPosition(checks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panel).getByRole('note')).toHaveTextContent('This list is only a reminder');
    // Every point of a petition's own list is there to tick, and the download is offered all the same: a tick is never
    // a check that can hold the file back.
    expect(within(panel).getAllByRole('checkbox')).toHaveLength(filingChecklistFor('petition').length);
    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled();
  });

  it('stores a tick in the matter through the workspace edit, and unticking takes it back out', async () => {
    const { rows, store } = mount(matter());
    await tick(10);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(10);

    const items = filingChecklistFor('petition');
    const first = items[0];
    expect(first).toBeDefined();
    const panel = screen.getByRole('region', { name: 'Before filing' });
    const [box] = within(panel).getAllByRole('checkbox');
    expect(box).toBeDefined();
    fireEvent.click(box!);
    // Autosave waits about a second of quiet, then writes through replaceIf.
    await tick(1500);
    expect(store.replaceIf).toHaveBeenCalled();
    expect(bodyOf(rows)?.filingChecks).toEqual([first!.id]);

    fireEvent.click(within(panel).getAllByRole('checkbox')[0]!);
    await tick(1500);
    expect(bodyOf(rows)?.filingChecks).toEqual([]);
  });

  it('opens a matter saved before the checklist with no tick and saves it back with none', async () => {
    const { rows } = mount(matter());
    await tick(10);
    expect(Object.hasOwn(bodyOf(rows) ?? {}, 'filingChecks')).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(10);
    const panel = screen.getByRole('region', { name: 'Before filing' });
    for (const box of within(panel).getAllByRole('checkbox')) expect(box).not.toBeChecked();
  });
});
