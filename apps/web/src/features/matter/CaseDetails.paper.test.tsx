// The stay application's number and the declaration about an earlier petition print only in a writ petition and its
// stay application, so no other paper is asked for them. One already given stays on screen.
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { CaseDetails } from './CaseDetails';
import type { MatterBodyV1 } from '@arzi/core/matter';

type CaseDetailsValue = NonNullable<MatterBodyV1['caseDetails']>;

afterEach(cleanup);

function Court({ docType, held = {} }: { docType: string; held?: CaseDetailsValue }) {
  const [details, setDetails] = useState<CaseDetailsValue>(held);
  return <CaseDetails docType={docType} details={details} onChange={setDetails} />;
}

const number = () => screen.queryByRole('textbox', { name: 'Stay application number' });
const earlier = () => screen.queryByRole('group', { name: /earlier/i });

describe('the court step asks a paper only for what it uses', () => {
  it.each(ALL_DEFINITIONS.map((definition) => definition.id))('%s', (docType) => {
    render(<Court docType={docType} />);
    const writ = docType === 'petition' || docType === 'stay';
    expect(number() !== null).toBe(writ);
    expect(earlier() !== null).toBe(writ);
  });

  it('keeps on screen what another paper already holds, also while it is changed', () => {
    render(<Court docType="notice_ni_138" held={{ applicationNumber: '12 of 2031', earlierPetition: 'none_filed' }} />);
    expect(earlier()).not.toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /not answered/i }));
    expect(earlier()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    fireEvent.change(number()!, { target: { value: '' } });
    expect(number()).not.toBeNull();
  });
});
