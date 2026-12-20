// S2-6: the download checks of an export. The self-check line appears under the citations row while that row warns,
// and a screen that hands nothing over reads exactly as before. Every name and detail here is made up for this test.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { ExportChecks } from './ExportChecks';

const w = (key: string): string => s2CiteWords[key]?.en ?? key;
const hi = (key: string): string => s2CiteWords[key]?.hi ?? key;
const nameOf = (id: ExportGateItemId): string => UI_CATALOGUE[`export_panel.check.${id}`]?.en ?? '';
const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`;
const item = (id: ExportGateItemId, status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail });
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] });

const line = (): HTMLElement | null => screen.queryByText(w('s2cite.export.self_checked'));
const rowOf = (id: ExportGateItemId): HTMLElement => {
  // The red panel names a blocked check too; the row read here is the one in the checks list, never the verdict.
  const hit = screen.getAllByText(nameOf(id)).find((node) => node.closest('.check-verdict') === null)
  const row = hit?.closest('li')
  if (row === null || row === undefined) throw new Error(`no check row for ${id}`)
  return row as HTMLElement
};

describe('the download checks with a citation the advocate checked himself', () => {
  it('reads exactly as before when the screen says nothing of a self-check', () => {
    const { container } = render(<ExportChecks gate={gateOf([item('citations', 'warn', ['List of dates, row 3'])])}
      gateText={gateText} />);
    expect(line()).toBeNull();
    expect(container.textContent ?? '').not.toContain(w('s2cite.export.self_checked'));
    expect(rowOf('citations')).toHaveTextContent(gateText('citations'));
  });

  it('says some citations were checked by you, not by the app, under the citations row', () => {
    render(<ExportChecks gate={gateOf([item('citations', 'warn', ['List of dates, row 3'])])} gateText={gateText}
      selfChecked />);
    const said = line();
    expect(said).not.toBeNull();
    // The line stands in the citations row itself, so it is read with the check it belongs to.
    expect(rowOf('citations')).toContainElement(said);
    // The row still says its step and its status word: the line is added, nothing is replaced.
    expect(rowOf('citations')).toHaveTextContent(gateText('citations'));
    expect(rowOf('citations')).toHaveTextContent(UI_CATALOGUE['export_panel.status.warn']?.en ?? '');
    // And it does not move the court paper: the same row keeps warning, the file is not blocked by it.
    expect(screen.getByText(nameOf('citations'))).toBeInTheDocument();
  });

  it('says nothing when the citations check passed', () => {
    render(<ExportChecks gate={gateOf([item('citations', 'pass'), item('annexures', 'warn', ['ann-1'])])}
      gateText={gateText} selfChecked />);
    expect(line()).toBeNull();
    expect(rowOf('annexures')).not.toHaveTextContent(w('s2cite.export.self_checked'));
  });

  it('says nothing when the citations check blocks the file: the block is the thing to read', () => {
    render(<ExportChecks gate={gateOf([item('citations', 'block', ['List of dates, row 3'])])} gateText={gateText}
      selfChecked />);
    expect(line()).toBeNull();
    expect(rowOf('citations')).toHaveTextContent(UI_CATALOGUE['export_panel.status.block']?.en ?? '');
  });

  it('puts the line under the citations only, never under another check', () => {
    render(<ExportChecks gate={gateOf([item('annexures', 'warn', ['ann-1']), item('citations', 'warn')])}
      gateText={gateText} selfChecked />);
    expect(rowOf('citations')).toContainElement(line());
    expect(rowOf('annexures')).not.toContainElement(line());
  });

  it('reads in Hindi with no English left', () => {
    const detail = 'List of dates, row 3';
    const { container } = renderHindi(<ExportChecks gate={gateOf([item('citations', 'warn', [detail])])}
      gateText={gateText} selfChecked />);
    expect(screen.getByText(hi('s2cite.export.self_checked'))).toBeInTheDocument();
    expect(englishLeft(container, [gateText('citations'), detail])).toEqual([]);
  });

  it('sets no fixed width on the line, so a 375 px screen never scrolls sideways', () => {
    render(<ExportChecks gate={gateOf([item('citations', 'warn', ['List of dates, row 3'])])} gateText={gateText}
      selfChecked />);
    const said = line() as HTMLElement;
    expect(said.style.width).toBe('');
    expect(said.style.maxWidth).toBe('100%');
    expect(said.style.overflowWrap).toBe('anywhere');
  });
});
