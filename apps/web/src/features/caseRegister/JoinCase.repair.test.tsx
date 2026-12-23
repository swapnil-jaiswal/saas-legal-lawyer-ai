// C3b-3 repair: a closed "Add to a case" screen starts nothing, even when its guard entry is still answered.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useState } from 'react';
import { UnsavedEditsContext, useUnsavedGuard } from '../../app/unsavedEdits';
import { JoinCase } from './JoinCase';
import { t } from './testWords';

function Host({ onStart }: { onStart: (n: string) => Promise<boolean> }) {
  const { edits, guard, choice } = useUnsavedGuard();
  const [open, setOpen] = useState(true);
  return <UnsavedEditsContext.Provider value={edits}>
    {open ? <JoinCase t={t} paperTitle="P" cases={[{ id: 'd1', name: 'Invented', papers: 1 }]} onStart={onStart}
      onJoin={async () => { setOpen(false); return true; }} onCancel={() => setOpen(false)} /> : null}
    <button onClick={() => guard(() => {})}>leave</button>{choice}
  </UnsavedEditsContext.Provider>;
}

for (const how of ['Cancel', 'Join']) {
  it(`after ${how}, a later Save changes cannot start a case from the closed screen`, async () => {
    const onStart = vi.fn(() => Promise.resolve(true));
    render(<Host onStart={onStart} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Other case' } });
    if (how === 'Join') {
      fireEvent.click(screen.getByRole('radio'));
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Join/ })); });
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    }
    fireEvent.click(screen.getByText('leave'));
    const save = screen.queryByRole('button', { name: /^Save/ });
    if (save) await act(async () => { fireEvent.click(save); });
    expect(onStart).not.toHaveBeenCalled();
  });
}
