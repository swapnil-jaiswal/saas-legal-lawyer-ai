// The found-name role buttons on the Parties step inside the workspace: an old general-application draft (no
// applicationSides on it) keeps Petitioner and Respondent; a draft marked applicationSides 'applicant' offers
// Applicant and Opposite party. The register takes the draft's answer from the workspace, not from its own default.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftMeta } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const FOUND = 'Mirel Tandakar';
const FACTS = `${FOUND} filed this application on 3 March 2026.`;

const body = (): MatterBodyV1 => ({ ...emptyMatter(), docTypeId: 'misc_application', bareFacts: FACTS });

const renderDraft = (meta: Partial<DraftMeta>) => {
  const store = fakeStore([record({ id: 'd1', title: 'Invented application', docType: 'misc_application', ...meta },
    body())]).store;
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
    />,
  );
};

afterEach(() => {
  cleanup();
});

describe('MatterWorkspace: found-name roles for a general application draft', () => {
  it('keeps Petitioner and Respondent for an old draft with no parties yet', async () => {
    renderDraft({});
    const line = await screen.findByRole('button', { name: 'Add parties' });
    line.click();
    const group = await screen.findByRole('group', { name: `Role of ${FOUND}` });
    const roles = within(group).getAllByRole('button').map((button) => button.textContent);
    expect(roles).toContain('Petitioner');
    expect(roles).toContain('Respondent');
    expect(roles).not.toContain('Applicant');
  });

  it('names Applicant and Opposite party for a draft marked applicationSides applicant', async () => {
    renderDraft({ applicationSides: 'applicant' });
    const line = await screen.findByRole('button', { name: 'Add parties' });
    line.click();
    const group = await screen.findByRole('group', { name: `Role of ${FOUND}` });
    const roles = within(group).getAllByRole('button').map((button) => button.textContent);
    expect(roles).toContain('Applicant');
    expect(roles).toContain('Opposite party');
  });
});
