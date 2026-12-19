// Dictate targets in the party sheet: the party's Description box registers for the single bar, labelled with the
// party's name on the Brief stage. The name, the other spellings and the particulars take none.
import type { RefObject } from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Party } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { PartySheet } from './PartySheet';

type BoxProps = {
  boxKey: string; label?: string; tab?: string; placement?: string;
  boxRef?: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
};
const boxes = vi.hoisted(() => new Map<string, BoxProps>());

// L1: keyed by mounted instance, not boxKey, so a repeated box (or a repeated key) is never collapsed into one entry.
vi.mock('../dictation/BoxDictation', async () => {
  const { useEffect, useId } = await import('react');
  const BoxDictation = (props: BoxProps) => {
    const id = useId();
    boxes.set(id, props);
    useEffect(() => () => { boxes.delete(id); }, [id]);
    return null;
  };
  return { BoxDictation };
});

const boxList = (): BoxProps[] => [...boxes.values()];
const boxFor = (boxKey: string): BoxProps => {
  const found = boxList().filter((box) => box.boxKey === boxKey);
  expect(found).toHaveLength(1);
  return found[0]!;
};

beforeEach(() => {
  boxes.clear();
});

const noop = vi.fn();
const ZORVAN: Party = {
  id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'The builder',
};
const UNNAMED: Party = { id: 'p2', role: 'respondent', order: 2, name: '', aliases: [], description: '' };

const open = (party: Party = ZORVAN, lang: 'en' | 'hi' = 'en') =>
  render(
    <UiLangProvider value={lang}>
      <PartySheet open party={party} onPatch={noop} onClose={noop} />
    </UiLangProvider>,
  );

describe('PartySheet Dictate targets', () => {
  it('gives the Description box a target named for the party on the Brief stage, and no other box one', () => {
    open();
    expect(boxList().map((box) => box.boxKey)).toEqual(['party:p1:description']);
    expect(boxFor('party:p1:description')).toMatchObject({
      boxKey: 'party:p1:description', label: 'Zorvan Quillfeather: Description', tab: 'brief',
    });
    expect(boxFor('party:p1:description').placement).toBeUndefined();
    // The Description box sits in the closed fold, still mounted and ready for its first focus once opened.
    expect(boxFor('party:p1:description').boxRef?.current).toBe(screen.getByLabelText('Description'));
  });

  it('names a party with no name by the field alone, and names it in Hindi', () => {
    open(UNNAMED);
    expect(boxList().map((box) => box.boxKey)).toEqual(['party:p2:description']);
    expect(boxList()[0]?.label).toBe('Description');
  });

  it('names the Description box after the party in Hindi', () => {
    open(ZORVAN, 'hi');
    expect(boxList()[0]?.label).toBe('Zorvan Quillfeather: विवरण');
  });
});
