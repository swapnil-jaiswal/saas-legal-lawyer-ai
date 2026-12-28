// Typing in a long draft that has several contradictions numbers its paragraphs once for each document, not once for
// every contradiction on every letter. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type * as Labels from '@arzi/core/paragraphLabels';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const numbered = vi.hoisted((): string[] => []);
vi.mock('@arzi/core/paragraphLabels', async (original) => {
  const real = await original<typeof Labels>();
  const paragraphLabels: typeof real.paragraphLabels = (m, document, numbering) => {
    numbered.push(document);
    return real.paragraphLabels(m, document, numbering);
  };
  return { ...real, paragraphLabels };
});

const now = (): string => NOW;
let made = 0;
const nextId = (): string => `id-${made += 1}`;
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

afterEach(cleanup);

describe('MatterWorkspace: typing with contradictions on the list', () => {
  it('numbers each document at most once for a letter, and still names the paragraph', async () => {
    const paragraphs = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `p${n}`, text: `It was done on ${n} May 2025.`, factIds: [], basis: null }));
    const body = { ...emptyMatter(), sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1,
      staleBecause: null, revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] } } };
    const fake = fakeStore([record({ id: 'd1' }, body as unknown as Record<string, unknown>)]);
    render(
      <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
        fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />,
    );
    const box = await screen.findByLabelText('Bare facts');
    expect(screen.getAllByText(/^Grounds, paragraph [A-F]$/)).toHaveLength(6);
    numbered.length = 0;
    fireEvent.change(box, { target: { value: 'a' } });
    // The list on screen, the one pass for all six places, and the annexure list's own two readings (petition, stay).
    expect(numbered.length).toBeLessThanOrEqual(4);
  }, 15000);
});
