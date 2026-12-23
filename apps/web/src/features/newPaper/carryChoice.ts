// F1: the start of the tick list and its one rule. Contract: ../../contractNewPaper.ts.
import type { CarryKey } from '@arzi/core/newPaperTypes';
import type { CarryChoiceReadyFn, FirstCarryChoiceFn } from '../../contractNewPaper';

// The tick each row starts with is the one its offer names; a row the offers lack is left unticked.
export const firstCarryChoice: FirstCarryChoiceFn = (offers) => {
  const tickOf = (key: CarryKey): boolean => offers.find((offer) => offer.key === key)?.ticked ?? false;
  return {
    picks: {
      parties: tickOf('parties'),
      court: tickOf('court'),
      case_number: tickOf('case_number'),
      advocate: tickOf('advocate'),
      facts: tickOf('facts'),
      chronology: tickOf('chronology'),
      impugned_order: tickOf('impugned_order'),
      bare_facts: tickOf('bare_facts'),
    },
    roles: {},
    rolesConfirmed: false,
  };
};

// Create may go on when the parties stay behind, or when the advocate has confirmed their roles and none of the
// ticked parties is left on "Role not chosen".
export const carryChoiceReady: CarryChoiceReadyFn = (choice) => {
  if (!choice.picks.parties) return true;
  if (!choice.rolesConfirmed) return false;
  return Object.values(choice.roles).every((role) => role !== null);
};
