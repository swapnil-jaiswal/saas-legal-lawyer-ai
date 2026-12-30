// Repair in Draft for a sworn paragraph without a basis lands on that paragraph's basis choice, not the top of Draft.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const sworn = (sectionId: SectionId): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text: 'An invented sworn paragraph.', factIds: [], basis: null }] }],
});
const mount = (over: Partial<MatterBodyV1>) => {
  const body = { ...emptyMatter(), ...over } as unknown as Record<string, unknown>;
  const s = fakeStore([record({ id: 'd1', title: 'Invented draft', docType: 'petition' }, body)]);
  render(<MatterWorkspace draftId="d1" store={s.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
    now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} />);
};
const tick = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('a repair link into Draft', () => {
  it('focuses the basis choice of the sworn paragraph without a basis, in view', async () => {
    mount({ sections: { affidavit: sworn('affidavit') } });
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    const repair = screen.getAllByRole('button', { name: /^Repair in Draft$/ })[0]!;
    fireEvent.click(repair);
    await tick(20);
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    const active = document.activeElement as HTMLElement | null;
    expect(active?.tagName).toBe('SELECT');
    expect(active?.id).toContain('-basis-affidavit-p1');
    expect(active?.closest('[hidden]')).toBeNull();
    expect(active?.closest('#section-affidavit')).not.toBeNull();
  });

  it('focuses the basis choice of a verification paragraph as well', async () => {
    mount({ sections: { verification: sworn('verification') } });
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    const repair = screen.getAllByRole('button', { name: /^Repair in Draft$/ })[0]!;
    fireEvent.click(repair);
    await tick(20);
    const active = document.activeElement as HTMLElement | null;
    expect(active?.tagName).toBe('SELECT');
    expect(active?.id).toContain('-basis-verification-p1');
  });

  it('opens the party the register row numbers, not the first one stored with the same order', async () => {
    const second = { id: 'p2', role: 'respondent' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
    const first = { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Mirel Tandakar [[PARTY_9]]', aliases: [], description: '' };
    mount({ parties: [second, first] });
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    const repair = screen.getAllByRole('button', { name: /^Fix this in Brief$/ })[0]!;
    fireEvent.click(repair);
    await tick(20);
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('Mirel Tandakar [[PARTY_9]]');
  });
});
