// F1: the tick list of "New paper from this case", with the roles to confirm. Contract: ../../contractNewPaper.ts.
//
// One checkbox for each offer, named by new_paper.carry.<key>. The hidden words are ticked and disabled, with
// new_paper.hidden_always beside them. While the parties are ticked: one select for each party, named by the party's
// name, with the roleOptions (parties.role.<role>), the party's stored role when the options lack it, and
// new_paper.role_not_chosen (empty value, null in roles); then the checkbox new_paper.roles_confirm. A change of a role
// takes the confirmation back.
import type { FC } from 'react';
import type { CarryListProps } from '../../contractNewPaper';

export const CarryList: FC<CarryListProps> = () => { throw new Error('not built yet'); };
