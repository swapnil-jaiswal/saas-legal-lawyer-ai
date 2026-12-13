// Point 2: a broken shipped template must not stop the workspace from opening.
// The shipped template data is mocked here with an invalid margin (topMm far above the allowed maximum), which is
// the same fault a mistyped data file makes. Before the fix, importing '@arzi/core/template' threw while the module
// loaded, so MatterWorkspace could not render at all. Now the stage-2 default falls back to a plain template: no
// numbering (every section unnumbered), no layout, and no court value is invented anywhere.
// Labels chosen for this test: tab "Export"; ExportPanel button "Download"; the Entry tab's "Bare facts" textarea.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { emptyMatter } from '@arzi/core/matterOps';
import { messageFor } from '@arzi/core/messages';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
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

vi.mock('@arzi/core/templateData', async (importOriginal) => {
  const real = await importOriginal<typeof import('@arzi/core/templateData')>();
  const broken = structuredClone(real.COURT_TEMPLATE_DATA[0]) as Record<string, unknown> & {
    margins: Record<string, number> };
  // A margin the validator refuses: far past the largest allowed value, so no template in the catalogue loads.
  broken.margins = { ...broken.margins, topMm: 9999 };
  return { ...real, COURT_TEMPLATE_DATA: [broken] };
});

const TYPED = 'Invented facts typed by the advocate before the template fault showed.';

const mount = (body: Record<string, unknown>) => {
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented writ' }, body)]);
  return render(
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }),
        { status: 500, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );
};

describe('a broken shipped template', () => {
  it('does not stop the module from loading, and leaves the screens unnumbered', () => {
    expect(DEFAULT_TEMPLATE.numbering).toEqual({});
    expect(DEFAULT_TEMPLATE.layout).toBeUndefined();
    expect(DEFAULT_TEMPLATE.annexure.pattern).toBe('{n}');
  });

  it('opens the workspace, keeps the typed facts and blocks Download with the template message', async () => {
    mount({ ...emptyMatter(), bareFacts: TYPED });
    // The workspace rendered at all: the tabs are there, and the typed text survived.
    await waitFor(() => { expect(screen.getByRole('tab', { name: 'Export' })).toBeTruthy(); });
    expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe(TYPED);

    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    const download = await screen.findByRole('button', { name: 'Download' });
    expect((download as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => { expect(document.body.textContent).toContain(messageFor('template_invalid')); });
    // Nothing is guessed in place of the court values: no template name or revision is shown as if it loaded.
    expect(document.body.textContent).not.toContain('revision');
  });
});
