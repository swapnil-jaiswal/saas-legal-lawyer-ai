// Taking a fact out after Use this fact reopens the linked dates that no other confirmed fact names.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { ChronologyEntry, Fact } from '@arzi/core/matter';
import { FactsAndDates } from './FactsAndDates';

const at = '2026-01-05T09:00:00.000Z';
const f1: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order', status: 'proposed',
  quote: 'the petitioner is hereby transferred', createdAt: at };
const f2: Fact = { id: 'f2', text: 'The notice was served in May.', source: 'bare_facts', status: 'confirmed',
  quote: null, createdAt: at };
const c1: ChronologyEntry = { id: 'c1', date: '2025-04-10', dateText: '10 April 2025', event: 'Transfer order',
  factIds: ['f1'], annexureId: null, quote: 'dated 10.04.2025', status: 'proposed' };
const c2: ChronologyEntry = { id: 'c2', date: '2025-05-01', dateText: '1 May 2025', event: 'Notice sent',
  factIds: ['f1', 'f2'], annexureId: null, quote: 'notice dated 1.05.2025', status: 'proposed' };

let latest: { facts: Fact[]; chronology: ChronologyEntry[] } = { facts: [], chronology: [] };
const Screen = () => {
  const [facts, setFacts] = useState<Fact[]>([f1, f2]);
  const [chronology, setChronology] = useState<ChronologyEntry[]>([c1, c2]);
  latest = { facts, chronology };
  return <FactsAndDates facts={facts} chronology={chronology} contradictions={[]}
    onChange={(patch) => {
      if (patch.facts !== undefined) setFacts(patch.facts);
      if (patch.chronology !== undefined) setChronology(patch.chronology);
    }} />;
};

describe('Take out after Use this fact', () => {
  it('reopens the linked date no other confirmed fact names, and keeps the date another confirmed fact names', () => {
    render(<Screen />);
    fireEvent.click(screen.getByRole('button', { name: 'Use this fact' }));
    expect(latest.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'confirmed'], ['f2', 'confirmed']]);
    expect(latest.chronology.map((c) => [c.id, c.status])).toEqual([['c1', 'confirmed'], ['c2', 'confirmed']]);
    fireEvent.click(screen.getByRole('button', { name: 'Take out' }));
    expect(latest.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'proposed'], ['f2', 'confirmed']]);
    expect(latest.chronology.map((c) => [c.id, c.status])).toEqual([['c1', 'proposed'], ['c2', 'confirmed']]);
  });
});
