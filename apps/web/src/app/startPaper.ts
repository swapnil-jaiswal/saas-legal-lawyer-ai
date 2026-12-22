// F1: one press of Create in "New paper from this case". Contract: ../contractNewPaper.ts.
//
// The order is fixed: flush the open draft, read its stored record, read the body with parseMatterBody, build the new
// body with buildPaperFromCase, create. A step that fails or throws stops with its reason and nothing is created. The
// open draft is only read. Nothing here reaches the relay. A record without a body, which version 1 stores for an
// untouched draft, is an empty matter and not a failure.
import type { StartPaper } from '../contractNewPaper';

export const startPaper: StartPaper = async () => { throw new Error('not built yet'); };
