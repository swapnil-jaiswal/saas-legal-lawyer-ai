import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { matterOf, paperOf } from '@arzi/core/caseFixtures';
import { CaseMenuButton, CasePanel } from './CasePanel';
import { world } from './testHost';
afterEach(cleanup);
it('focus returns to the More button after the panel was opened from the menu', () => {
  const w = world({ records: [], drafts: [paperOf('d1', matterOf())], matter: matterOf() });
  const host = w.host(); const paper = w.paper();
  const App = () => {
    const [menu, setMenu] = useState(true); const [open, setOpen] = useState(false);
    return (<>
      <div className="draft-header__more"><button type="button">More</button>
        {menu ? <div onClick={() => setMenu(false)}><CaseMenuButton host={host} onOpen={() => setOpen(true)} /></div> : null}</div>
      <CasePanel host={host} paper={paper} open={open} guard={(a) => a()} onOpen={() => {}} onClose={() => setOpen(false)} />
    </>);
  };
  render(<App />);
  const item = screen.getByRole('button', { name: /case/i }); item.focus(); fireEvent.click(item);
  fireEvent.click(screen.getByRole('button', { name: 'Back to this paper' }));
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More' }));
});
