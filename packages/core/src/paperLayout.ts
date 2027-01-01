// The layout of a draft's paper, marked in the saved body when a draft is created (useDrafts.createDraft) and by
// nothing else. A draft created now carries 2: its notice prints the app's opening and its gate reads only the typed
// fields. A draft without the mark, or with any other value, is an old draft and keeps the build it was written in.
export const NEW_PAPER_LAYOUT = 2;

export const isNewPaperLayout = (matter: { paperLayout?: unknown }): boolean =>
  matter.paperLayout === NEW_PAPER_LAYOUT;

// Whether a word two parties share keeps its own mark when text goes to the AI, so that it comes back as written and
// never as one party's full name. True for every draft, new and old: words already saved in a draft are not touched.
export const sharedWordKeepsOwnMark = (_matter: { paperLayout?: unknown }): boolean => true;

// A stored body that holds nothing but the layout mark: an empty body, the same as {} on every path that reads or
// judges a body (parseMatterBody, sync, repair, conflict copies, backup restore/import). The mark itself is kept
// so the draft stays a new one when it is saved back.
export const isOnlyPaperLayoutMark = (body: Readonly<Record<string, unknown>>): boolean => {
  const keys = Object.keys(body);
  return keys.length === 1 && keys[0] === 'paperLayout';
};
