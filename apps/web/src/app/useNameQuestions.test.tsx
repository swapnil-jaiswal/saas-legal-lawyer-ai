// The name questions of one linked paper: a request waits for the card, each answer is saved, and the action goes
// on once, built afresh. Invented names only.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useRef } from 'react';
import type { CasePerson } from '@arzi/core/caseTypes';
import { matterOf, personOf } from '@arzi/core/caseFixtures';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import { readNameChoices } from '@arzi/core/nameChoices';
import { guardLinkedRequest } from '../drafting/caseGuardRequest';
import type { NameChoicesPort } from '../drafting/nameChoicesPort';
import { NameQuestionsCard } from '../features/caseNames/NameQuestionsCard';
import { UiLangProvider } from '../i18n/language';
import { useNameQuestions } from './useNameQuestions';

const PEOPLE: CasePerson[] = [personOf('p1', 'Mirel Tandakar'), personOf('p2', 'Quenby Sorvath')];
const visible = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const linked = () => matterOf({
  docTypeId: 'petition',
  parties: [{ ...visible }],
  caseLink: { root: 'c1', sourceDraftId: 'c1' },
  caseRegister: { version: 1, state: 'in', links: [] },
} as unknown as Partial<MatterBodyV1>);

const portOf = (initial: CaseNameChoices | null, fail = false, storageRefused = false): { port: NameChoicesPort; saves: CaseNameChoices[]; item: () => CaseNameChoices | null } => {
  let held = initial;
  const saves: CaseNameChoices[] = [];
  const port: NameChoicesPort = {
    ready: true,
    storageRefused,
    get item() { return held; },
    async save(change) {
      if (fail) throw new Error('no space');
      const next = change(held);
      saves.push(next);
      held = next;
    },
  };
  return { port, saves, item: () => held };
};

let sent: string[] = [];
let seq = 0;
const ids = (): string => `id-${(seq += 1)}`;

function Harness({ port, text, matter, people = PEOPLE }: { port: NameChoicesPort | undefined; text: { current: string };
  matter: { current: MatterBodyV1 }; people?: CasePerson[] }) {
  const nq = useNameQuestions({
    port, active: true, caseId: 'c1', paperId: 'm1', people,
    now: () => '2026-12-24T00:00:00.000Z', saveFailedText: () => 'The answer could not be saved. Nothing was sent.',
  });
  const send = (): void => {
    const guarded = guardLinkedRequest({
      matter: matter.current, people, build: () => ({ text: text.current }), newId: ids,
      names: nq.gate.names(),
    });
    if (guarded.open.length > 0) {
      nq.gate.ask(guarded.open, () => { retry.current(); });
      return;
    }
    if (guarded.added.length > 0) matter.current = guarded.matter;
    sent.push(guarded.request.text);
  };
  const retry = useRef(send);
  retry.current = send;
  return (
    <UiLangProvider value="en">
      <button type="button" onClick={send}>send</button>
      {nq.open.length === 0 ? null : (
        <NameQuestionsCard open={nq.open} answeredBefore={nq.answeredBefore} storageRefused={nq.storageRefused} onHide={nq.onHide} onLeave={nq.onLeave}
          onHideAll={nq.onHideAll} paperOnly={nq.paperOnly} onCancel={nq.onCancel} />
      )}
      {nq.error === null ? null : <p role="alert">{nq.error}</p>}
    </UiLangProvider>
  );
}

const setup = (text: string, initial: CaseNameChoices | null = null, fail = false, storageRefused = false) => {
  sent = [];
  const { port, saves, item } = portOf(initial, fail, storageRefused);
  const textRef = { current: text };
  const matterRef = { current: linked() };
  render(<Harness port={port} text={textRef} matter={matterRef} />);
  return { saves, item, textRef, matterRef };
};

afterEach(() => { cleanup(); });

describe('useNameQuestions', () => {
  it('holds the request while a word is open, then sends once after Hide saves the word for its person', async () => {
    const { saves } = setup('Notice to Mirel Tandakar was served. Tandakar signed it.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getByRole('dialog', { name: 'Is this a person in your case?' })).toBeVisible();
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toHaveLength(1);
    expect(saves[0]!.people.p1!.words.tandakar!.choice).toBe('hide');
    expect(sent).toHaveLength(1);
  });

  it('sends once after Leave keeps the word for this paper', async () => {
    const { saves, item } = setup('Notice to Mirel Tandakar was served. Tandakar signed it.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toHaveLength(1);
    const read = readNameChoices(item());
    expect(read?.papers?.m1?.tandakar?.length).toBeGreaterThan(0);
    expect(sent).toHaveLength(1);
  });

  it('promises to hide in the case only what the case keeps, and in this paper anything else', () => {
    setup('मिरेल टंडाकर signed it.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getAllByRole('button', { name: /^Hide in this paper: / }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Hide in this case: / })).toBeNull();
    cleanup();
    setup('Tandakar signed it.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getByRole('button', { name: 'Hide in this case: Tandakar' })).toBeVisible();
  });

  it('says that a word was left before when a new sentence brings it back', async () => {
    const { textRef } = setup('Notice to Mirel Tandakar was served. Tandakar signed it.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.queryByText(/^You left this word before/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Leave Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toHaveLength(1);
    textRef.current = 'Notice to Mirel Tandakar was served. Tandakar signed it. Later Tandakar left the shop.';
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getByText(/^You left this word before/)).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  it('Hide all saves every open word and then sends once', async () => {
    const { saves } = setup('Tandakar spoke. Quenby signed.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide all' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('Cancel sends nothing and saves nothing', async () => {
    const { saves } = setup('Tandakar signed.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toEqual([]);
    expect(sent).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a failed save sends nothing and says so in plain words', async () => {
    const { saves } = setup('Tandakar signed.', null, true);
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toEqual([]);
    expect(sent).toEqual([]);
    expect(screen.getByRole('alert').textContent).toContain('could not be saved');
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('decides the paper again when it changed while the card was open', async () => {
    const { textRef } = setup('Tandakar signed.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Tandakar' })).toBeVisible();
    textRef.current = 'Quenby signed.';
    fireEvent.click(screen.getByRole('button', { name: 'Leave Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toEqual([]);
    expect(screen.getByRole('heading', { level: 3, name: 'Quenby' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Quenby' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toEqual(['Quenby signed.']);
  });

  it('two presses in a row send one request only', async () => {
    setup('Tandakar signed.');
    const press = screen.getByRole('button', { name: 'send' });
    fireEvent.click(press);
    fireEvent.click(press);
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toHaveLength(1);
  });

  it('opens the card and sends nothing when there is no port at all', async () => {
    sent = [];
    const textRef = { current: 'Tandakar signed.' };
    const matterRef = { current: linked() };
    render(<Harness port={undefined} text={textRef} matter={matterRef} />);
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toEqual(['Tandakar signed.']);
  });

  it('keeps the answers in memory, says so on the card and goes on when this device refuses storage', async () => {
    const { item } = setup('Tandakar signed.', null, false, true);
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getByText(/could not be saved on this device/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sent).toEqual(['Tandakar signed.']);
    expect(readNameChoices(item())?.people.p1?.words.tandakar?.choice).toBe('hide');
  });

  it('hides the joined word as it stands on Hide and never brings the same row back after Hide, Leave or Hide all', async () => {
    sent = [];
    const { port } = portOf(null);
    const textRef = { current: '' };
    const matterRef = { current: linked() };
    const lettersOf = (n: number): string => {
      let x = n
      let out = ''
      do { out = String.fromCharCode(97 + (x % 26)) + out; x = Math.floor(x / 26) } while (x > 0)
      return out
    }
    const view = render(<Harness port={port} text={textRef} matter={matterRef} />);
    for (let i = 0; i < 300; i += 1) {
      const base = `tandak${lettersOf(i + 1)}`
      const people = [personOf('p1', base)]
      const kinds = [
        `${base} signed.`,
        `${base}i came.`,
        `2${base} spoke.`,
        `m${base}@example.com wrote.`,
        `Mirel${base}.pdf is filed.`,
        `X${base} arrived.`,
      ]
      const text = `Matter ${i + 1}: ${kinds[i % kinds.length]!}`
      textRef.current = text
      view.rerender(<Harness port={port} text={textRef} matter={matterRef} people={people} />)
      fireEvent.click(screen.getByRole('button', { name: 'send' }))
      const dialog = screen.getByRole('dialog')
      const heading = dialog.querySelector('h3')?.textContent ?? ''
      expect(heading, text).not.toBe('')
      const action = i % 3
      if (action === 0) fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Hide in this case: ${heading}$`) }))
      else if (action === 1) fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Leave ${heading}$`) }))
      else fireEvent.click(screen.getByRole('button', { name: 'Hide all' }))
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(screen.queryByRole('dialog'), `the card came back for ${text}`).toBeNull()
      expect(screen.queryByRole('heading', { level: 3, name: heading }), `the same row came back for ${text}`).toBeNull()
      expect(sent, `nothing sent for ${text}`).toHaveLength(i + 1)
      expect(sent[i]).toBe(text)
    }
  }, 60000);

  it('keeps an answer pressed while another one is being saved', async () => {
    const { saves, matterRef } = setup('Notice to Tandakar was served. Sorvath signed it.');
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave Sorvath' }));
    await waitFor(() => { expect(sent).toHaveLength(1); });
    expect(saves).toHaveLength(2);
    const hidden = matterRef.current.parties.filter((party) => party.hidden === true).map((party) => party.name);
    expect(hidden.join()).toContain('Tandakar');
    expect(hidden.join()).not.toContain('Sorvath');
  });
});
