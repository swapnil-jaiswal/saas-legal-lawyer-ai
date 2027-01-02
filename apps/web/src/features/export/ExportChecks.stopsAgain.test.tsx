// The live region of "Show what stops the download": each press is read again, and a text said for one screen never
// comes back when the button is drawn again for another.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { UiLangProvider } from '../../i18n/language';
import { DownloadAction } from './ExportChecks';

const Screen = ({ canExport, busy, stop }: { canExport: boolean; busy: boolean; stop: string | null }) => (
  <UiLangProvider value="en">
    <div role="tabpanel">
      {stop === null ? null : <p data-export-stop="">{stop}</p>}
      <DownloadAction canExport={canExport} busy={busy} onExport={() => undefined} />
    </div>
  </UiLangProvider>
);
const live = (): HTMLElement => document.querySelector('[aria-live="polite"]') as HTMLElement;

describe('what stops the download: the live region', () => {
  it('a second press on the same stop puts a new text node in the live region', () => {
    render(<Screen canExport={false} busy={false} stop="Invented stop one." />);
    const press = () => fireEvent.click(screen.getByRole('button', { name: 'Show what stops the download' }));
    press();
    const first = live().firstChild;
    expect(live().textContent).toBe('First stop: Invented stop one.');
    press();
    expect(live().textContent).toBe('First stop: Invented stop one.');
    expect(live().firstChild).not.toBe(first);
  });

  it('what was said for one stop is gone when the button comes back for another', () => {
    const view = render(<Screen canExport={false} busy={false} stop="Invented stop one." />);
    fireEvent.click(screen.getByRole('button', { name: 'Show what stops the download' }));
    expect(live().textContent).toBe('First stop: Invented stop one.');
    view.rerender(<Screen canExport={false} busy stop="Invented stop one." />);
    expect(screen.queryByRole('button', { name: 'Show what stops the download' })).toBeNull();
    view.rerender(<Screen canExport={false} busy={false} stop="Invented stop two." />);
    expect(screen.getByRole('button', { name: 'Show what stops the download' })).toBeTruthy();
    expect(live().textContent).toBe('');
  });
});
