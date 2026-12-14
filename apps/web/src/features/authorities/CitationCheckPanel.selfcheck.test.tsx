// S2-6: the citation check panel with the advocate's own check beside the app's. A screen that hands no controls over
// renders exactly as it did before; one that does says "Checked by you, not by the app" on the row it belongs to, and
// never calls it Confirmed. Every name and case here is made up for this test.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import type { SelfCheckRecord } from '@arzi/core/selfCheck';
import type { CitationCheck } from '@arzi/core/citations';
import { englishLeft, renderHindi } from '../../i18n/testing';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import type { SelfCheckControls } from './SelfCheckBadge';
import { CitationCheckPanel } from './CitationCheckPanel';

type Props = CitationCheckPanelProps & SupportControls & { selfCheck?: SelfCheckControls };

const w = (key: string): string => s2CiteWords[key]?.en ?? key;
const hi = (key: string): string => s2CiteWords[key]?.hi ?? key;

const key = ['p1', 'plain', '0'].join(':');
// The advocate's own words: data, so they stay as written in both languages.
const proposition = 'A transfer without reasons is arbitrary.';
const passage = 'an order of transfer must record reasons';
const record: SelfCheckRecord = {
  key, paragraphId: 'p1', citationHash: 'c'.repeat(64), paragraphHash: 'a'.repeat(64), propositionHash: 'b'.repeat(64),
  where: 'book', reference: 'page 14', checkedOn: '2031-03-10', affirmed: true, recordedAt: '2031-03-14T10:00:00.000Z',
};

const check = (over: Partial<CitationCheck> = {}): CitationCheck => ({
  occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition, identity: 'found', quotation: 'exact', support: 'supported', laterTreatment: 'not_checked',
  differingFields: [], firstDifferenceAt: null, supportReason: null, supportOutcome: 'supports',
  passageStatus: 'available', ...over,
});

const props = (over: Partial<Props> = {}): Props => ({
  checks: [check()], status: () => 'found', states: new Map([[key, 'missing']]),
  passageText: () => passage, gate: { allowed: true, blocking: [], unlisted: 0 },
  hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, ...over,
});

/** The controls of a screen that knows the draft's self-checks, with the outcome this test wants. */
const controls = (over: Partial<SelfCheckControls> = {}): SelfCheckControls => ({
  outcomeOf: vi.fn(() => ({ status: 'self_checked' as const, blocks: null, mayRecord: true })),
  recordOf: vi.fn(() => record),
  onOpenForm: vi.fn(),
  ...over,
});

const listName = (): string => UI_CATALOGUE['citations.list_label']?.en ?? '';
const item = () => within(within(screen.getByRole('list', { name: listName() })).getAllByRole('listitem')[0]!);

describe('CitationCheckPanel with the advocate own check', () => {
  it('reads exactly as before when the screen hands no controls over', () => {
    render(<CitationCheckPanel {...props()} />);
    // Nothing of the self-check is on the screen, in either language, and no form can be opened from it.
    expect(screen.queryByText(w('s2cite.status.self_checked'))).not.toBeInTheDocument();
    expect(screen.queryByText(w('s2cite.form.open'))).not.toBeInTheDocument();
    expect(screen.queryByText(/page 14/)).not.toBeInTheDocument();
    expect(item().getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    expect(item().getByText('Overall: Found')).toBeInTheDocument();
  });

  it('says checked by you, not by the app, with where and when it was checked', () => {
    render(<CitationCheckPanel {...props({ selfCheck: controls() })} />);
    expect(item().getByText(w('s2cite.status.self_checked'))).toBeInTheDocument();
    expect(item().getByText(w('s2cite.form.where.book'))).toBeInTheDocument();
    expect(item().getByText('page 14')).toBeInTheDocument();
    // The date as the advocate entered it: no age is worked out from it.
    expect(item().getByText('2031-03-10')).toBeInTheDocument();
    expect(item().queryByText(/day|ago|since/i)).not.toBeInTheDocument();
    // The app's own four checks are untouched: a self-check adds a line, it does not replace them.
    expect(item().getByRole('row', { name: /^Identity/ })).toHaveTextContent('Found');
    expect(item().getByRole('row', { name: /^Exact quotation/ })).toHaveTextContent('Matches');
  });

  it('never calls a self-checked row Confirmed, and never dresses it in the app confirmation style', () => {
    render(<CitationCheckPanel {...props({ selfCheck: controls() })} />);
    expect(screen.queryByText(/^Confirmed$/i)).toBeNull();
    const badge = item().getByText(w('s2cite.status.self_checked'));
    // A dashed grey outline of its own: the solid green of a confirmation never reaches this row.
    expect(badge.style.border).toContain('dashed');
    const row = screen.getByRole('list', { name: listName() }).children[0] as HTMLElement;
    const painted = [...row.querySelectorAll<HTMLElement>('*')]
      .map((element) => `${element.style.color} ${element.style.border} ${element.style.background}`)
      .join(' ');
    expect(painted).not.toMatch(/green|#0a0|#080|rgb\(0, ?1[0-9]{2}/i);
  });

  it('a row that cannot be recorded offers no form, even when the screen would allow one', () => {
    const stubborn = controls({
      outcomeOf: () => ({ status: 'problem', blocks: 'not_found', mayRecord: true }),
    });
    render(<CitationCheckPanel {...props({ selfCheck: stubborn })} />);
    expect(item().getByText(w('s2cite.status.problem'))).toBeInTheDocument();
    expect(item().queryByRole('button', { name: w('s2cite.form.open') })).toBeNull();
    // The panel's own buttons are still there: the app's path is not taken away by a self-check.
    expect(item().getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });

  it('opens the form for the citation whose row it stands in, and asks about that one only', async () => {
    const selfCheck = controls();
    render(<CitationCheckPanel {...props({ selfCheck })} />);
    await userEvent.click(item().getByRole('button', { name: w('s2cite.form.open') }));
    expect(selfCheck.onOpenForm).toHaveBeenCalledWith(key);
    expect(selfCheck.onOpenForm).toHaveBeenCalledTimes(1);
    expect(selfCheck.recordOf).toHaveBeenCalledWith(key);
  });

  it('a lapsed check keeps its row and offers the form again', () => {
    const lapsed = controls({ outcomeOf: () => ({ status: 'lapsed', blocks: 'lapsed', mayRecord: true }) });
    render(<CitationCheckPanel {...props({ selfCheck: lapsed })} />);
    expect(item().getByText(w('s2cite.status.self_lapsed'))).toBeInTheDocument();
    expect(item().getByRole('button', { name: w('s2cite.form.open') })).toBeInTheDocument();
  });

  it('an Indian Kanoon confirmation shows nothing of the self-check', () => {
    const confirmed = controls({ outcomeOf: () => ({ status: 'confirmed', blocks: null, mayRecord: false }) });
    render(<CitationCheckPanel {...props({ selfCheck: confirmed })} />);
    expect(screen.queryByText(w('s2cite.status.self_checked'))).not.toBeInTheDocument();
  });

  it('reads in Hindi with the form button and the recorded facts, and no English left', () => {
    const { container } = renderHindi(<CitationCheckPanel {...props({ selfCheck: controls() })} />);
    const hindiItem = within(within(screen.getByRole('list', { name: UI_CATALOGUE['citations.list_label']?.hi ?? '' }))
      .getAllByRole('listitem')[0]!);
    expect(hindiItem.getByText(hi('s2cite.status.self_checked'))).toBeInTheDocument();
    expect(hindiItem.getByText(hi('s2cite.form.where.book'))).toBeInTheDocument();
    expect(hindiItem.getByText(hi('s2cite.form.date'))).toBeInTheDocument();
    expect(englishLeft(container, [proposition, passage, 'page 14', /\d/, '2031-03-10'])).toEqual([]);
  });

  it('shows nothing of the self-check on a row that carries none', () => {
    const quiet = controls({ outcomeOf: () => ({ status: 'unchecked', blocks: 'missing', mayRecord: false }),
      recordOf: () => null });
    const bare = render(<CitationCheckPanel {...props()} />);
    const bareRow = (bare.container.querySelector('li') as HTMLElement).textContent;
    bare.unmount();
    const { container } = render(<CitationCheckPanel {...props({ selfCheck: quiet })} />);
    const row = container.querySelector('li') as HTMLElement;
    expect(within(row).queryByText(w('s2cite.status.self_checked'))).not.toBeInTheDocument();
    expect(within(row).queryByText(w('s2cite.form.open'))).not.toBeInTheDocument();
    // Not even an empty wrapper: the row reads as the one without any controls over it.
    expect(row.textContent).toBe(bareRow);
  });

  it('a damaged record drops the facts it cannot read and still shows the check of the app', () => {
    // Stored data can be older or damaged: a place this build does not know, and no date at all.
    const damaged = { ...record, where: 'a_place_from_a_later_build', checkedOn: '' } as unknown as SelfCheckRecord;
    const odd = controls({ outcomeOf: () => ({ status: 'self_checked', blocks: null, mayRecord: false }),
      recordOf: () => damaged });
    render(<CitationCheckPanel {...props({ selfCheck: odd })} />);
    expect(item().getByText(w('s2cite.status.self_checked'))).toBeInTheDocument();
    // Nothing is invented for a value it cannot read, in either language.
    expect(item().queryByText(/a_place_from_a_later_build/)).not.toBeInTheDocument();
    expect(item().queryByText(w('s2cite.form.date'))).not.toBeInTheDocument();
    expect(item().getByRole('row', { name: /^Identity/ })).toHaveTextContent('Found');
  });

  it('sets no fixed width on anything it adds, so a 375 px screen never scrolls sideways', () => {
    const { container } = render(<CitationCheckPanel {...props({ selfCheck: controls() })} />);
    const box = item().getByText(w('s2cite.status.self_checked')).closest('div') as HTMLElement;
    const added = [box, ...box.querySelectorAll<HTMLElement>('p, dl, dt, dd, span, button')];
    expect(added.length).toBeGreaterThan(3);
    for (const element of added) {
      expect(element.style.width, element.tagName).toBe('');
      expect(element.style.minWidth, element.tagName).toBe('');
      expect(element.style.maxWidth, element.tagName).toBe('100%');
      expect(element.style.overflowWrap, element.tagName).toBe('anywhere');
    }
    // Nothing is pinned to a pixel width anywhere in the row either.
    const row = screen.getByRole('list', { name: listName() }).children[0] as HTMLElement;
    for (const element of row.querySelectorAll<HTMLElement>('*')) expect(element.style.width).not.toMatch(/\d+px/);
    expect(container.ownerDocument.body.style.width).toBe('');
  });
});
