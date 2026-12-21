// Review 22 (Opus m1, DeepSeek N3, Sol 4): the phone's Outline sheet closes for good when the screen becomes wide, so
// it never reopens by itself back on a phone, holds no jump, and leaves the focus on the paper; and a press on the
// "Reading | Edit" switch, whose button goes with the view on a phone, puts the focus on the new view's switch.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { DraftView } from '../../app/stages';
import { PaperSheet, DraftViewSwitch } from './PaperSheet';

const spec = (id: SectionSpec['id'], document: SectionSpec['document'], title: string, source: SectionSpec['source']): SectionSpec =>
  ({ id, document, title, source, requiresFacts: false, contextFrom: [] });
const catalogue: SectionSpec[] = [
  spec('cause_title', 'petition', 'Cause title', 'code'),
  spec('synopsis', 'petition', 'Synopsis', 'model'),
  spec('grounds', 'petition', 'Grounds', 'model'),
];
const at = '2026-02-01T10:00:00.000Z';
const rev = (texts: readonly string[]) => ({ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
  paragraphs: texts.map((text, index) => ({ id: `p${String(index + 1)}`, text, factIds: [], basis: null })) });
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [rev(['The notice was served.'])] };
const labels = new Map<string, string>([['p1', '1']]);
const renderText = (text: string): string => text;
const onOpenParagraph = vi.fn();
const onOpenSection = vi.fn();
const onView = vi.fn();

const Sheet = ({ wide }: { wide: boolean }) => (
  <PaperSheet catalogue={catalogue} document="petition" sections={{ grounds }} labels={labels} render={renderText}
    wide={wide} onOpenParagraph={onOpenParagraph} onOpenSection={onOpenSection} view="sheet" onView={onView} />
);

describe('the phone Outline sheet when the screen becomes wide', () => {
  it('closes, puts the focus on the paper, and does not come back on a phone', async () => {
    const view = render(<Sheet wide={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Outline' }));
    expect(screen.getByRole('dialog', { name: 'Outline' })).toBeInTheDocument();
    view.rerender(<Sheet wide />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('article', { name: 'Reading view' })).toHaveFocus();
    view.rerender(<Sheet wide={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    // Opened again by the advocate, it works as before.
    await userEvent.click(screen.getByRole('button', { name: 'Outline' }));
    expect(screen.getByRole('dialog', { name: 'Outline' })).toBeInTheDocument();
  });

  it('holds no jump: an outline row chosen on a phone never moves the focus after the change to wide', async () => {
    const view = render(<Sheet wide={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Outline' }));
    view.rerender(<Sheet wide />);
    view.rerender(<Sheet wide={false} />);
    expect(screen.getByRole('heading', { name: 'Grounds' })).not.toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves the focus alone when it is elsewhere on the page', async () => {
    const view = render(<><button type="button">Elsewhere</button><Sheet wide={false} /></>);
    await userEvent.click(screen.getByRole('button', { name: 'Outline' }));
    view.rerender(<><button type="button">Elsewhere</button><Sheet wide /></>);
    // The sheet went; with the focus on the body, the paper takes it.
    expect(screen.getByRole('article', { name: 'Reading view' })).toHaveFocus();
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    view.rerender(<><button type="button">Elsewhere</button><Sheet wide={false} /></>);
    view.rerender(<><button type="button">Elsewhere</button><Sheet wide /></>);
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });

  // Review 28, n2: narrowing with the focus on a row only the laptop draws puts it on the phone row's Outline
  // button (the same outline one tap away), never on BODY; a focus still on the page is left alone.
  it('narrowing with the focus on an outline rail row moves it to the phone Outline button', async () => {
    const view = render(<><button type="button">Elsewhere</button><Sheet wide /></>);
    const row = view.container.querySelector<HTMLButtonElement>('[data-outline="grounds"]');
    expect(row).not.toBeNull();
    row?.focus();
    expect(row).toHaveFocus();
    view.rerender(<><button type="button">Elsewhere</button><Sheet wide={false} /></>);
    expect(screen.getByRole('button', { name: 'Outline' })).toHaveFocus();
    // And an advocate elsewhere on the page keeps the focus on narrowing again.
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    view.rerender(<><button type="button">Elsewhere</button><Sheet wide /></>);
    view.rerender(<><button type="button">Elsewhere</button><Sheet wide={false} /></>);
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });
});

describe('the Reading | Edit switch keeps the keyboard', () => {
  // As on a phone: each view draws its own switch in a different place, so the pressed button goes with its view.
  function TwoPlaces() {
    const [view, setView] = useState<DraftView>('cards');
    return view === 'cards'
      ? <div data-place="cards"><DraftViewSwitch view={view} onView={setView} compact /></div>
      : <section data-place="sheet"><p>Paper</p><DraftViewSwitch view={view} onView={setView} compact /></section>;
  }

  it('Enter on a half that removes the switch puts the focus on the pressed half of the new one', async () => {
    render(<TwoPlaces />);
    screen.getByRole('button', { name: 'Reading view' }).focus();
    await userEvent.keyboard('{Enter}');
    const reading = screen.getByRole('button', { name: 'Reading view' });
    expect(reading.closest('[data-place]')?.getAttribute('data-place')).toBe('sheet');
    expect(reading).toHaveAttribute('aria-pressed', 'true');
    expect(reading).toHaveFocus();
    await userEvent.keyboard('{Tab}{Enter}');
    const edit = screen.getByRole('button', { name: 'Edit sections' });
    expect(edit.closest('[data-place]')?.getAttribute('data-place')).toBe('cards');
    expect(edit).toHaveFocus();
  });

  it('a switch that stays (a laptop) keeps the focus on the half pressed', async () => {
    function OnePlace() {
      const [view, setView] = useState<DraftView>('cards');
      return <DraftViewSwitch view={view} onView={setView} />;
    }
    render(<OnePlace />);
    await userEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    expect(screen.getByRole('button', { name: 'Reading view' })).toHaveFocus();
    expect(within(screen.getByRole('group', { name: 'Draft view' })).getByRole('button', { name: 'Reading view' }))
      .toHaveAttribute('aria-pressed', 'true');
    // Review 28, n1: the group has its own name, not the first button's spoken twice in a row.
    expect(screen.queryByRole('group', { name: 'Reading view' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draft view' })).toBeNull();
  });
});

// Review 24, Sol 1: on a phone in the Reading view the switch stands in the paper's top row; on a laptop it stands
// above the paper in the workspace. Crossing the 1024 px breakpoint while a half has the focus must put the focus on
// the same half in the other layout, never leave it on the body.
describe('the Reading | Edit switch across the laptop breakpoint', () => {
  function AcrossWidth({ wide }: { wide: boolean }) {
    const [view, setView] = useState<DraftView>('sheet');
    return (
      <>
        <button type="button">Elsewhere</button>
        {wide
          ? <div data-place="laptop"><DraftViewSwitch view={view} onView={setView} /></div>
          : <div data-place="phone"><span>Paper</span><DraftViewSwitch view={view} onView={setView} compact /></div>}
      </>
    );
  }

  it('keeps the focus on the same half when the screen widens and when it narrows again', () => {
    const view = render(<AcrossWidth wide={false} />);
    screen.getByRole('button', { name: 'Reading view' }).focus();
    view.rerender(<AcrossWidth wide />);
    const laptopReading = screen.getByRole('button', { name: 'Reading view' });
    expect(laptopReading.closest('[data-place]')?.getAttribute('data-place')).toBe('laptop');
    expect(laptopReading).toHaveAttribute('aria-pressed', 'true');
    expect(laptopReading).toHaveFocus();
    view.rerender(<AcrossWidth wide={false} />);
    const phoneReading = screen.getByRole('button', { name: 'Reading view' });
    expect(phoneReading.closest('[data-place]')?.getAttribute('data-place')).toBe('phone');
    expect(phoneReading).toHaveFocus();
    // The Edit half too: widening with the other half focused lands on that half, not always on the pressed one.
    screen.getByRole('button', { name: 'Edit sections' }).focus();
    view.rerender(<AcrossWidth wide />);
    expect(screen.getByRole('button', { name: 'Edit sections' })).toHaveFocus();
  });

  it('leaves the focus alone when it was elsewhere, and takes nothing later when no switch took the handoff', async () => {
    const view = render(<AcrossWidth wide={false} />);
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    view.rerender(<AcrossWidth wide />);
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
    // The switch goes with the Draft stage while its half holds the focus: no other switch mounts in that commit.
    screen.getByRole('button', { name: 'Reading view' }).focus();
    view.rerender(<button type="button">Elsewhere</button>);
    await Promise.resolve();
    render(<DraftViewSwitch view="sheet" onView={vi.fn()} />);
    // Returning later does not pull the keyboard onto the switch on its own.
    expect(document.activeElement).toBe(document.body);
  });
});
