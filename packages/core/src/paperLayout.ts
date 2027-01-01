// The layout of a draft's paper, marked in the saved body when a draft is created (useDrafts.createDraft) and by
// nothing else. A draft created now carries 2: its notice prints the app's opening and its gate reads only the typed
// fields. A draft without the mark, or with any other value, is an old draft and keeps the build it was written in.
export const NEW_PAPER_LAYOUT = 2;

export const isNewPaperLayout = (matter: { paperLayout?: unknown }): boolean =>
  matter.paperLayout === NEW_PAPER_LAYOUT;

// One line for old drafts: whether a word two parties share keeps its own mark. Today only a new draft does;
// later this line alone can become "return true".
export const sharedWordKeepsOwnMark = (matter: { paperLayout?: unknown }): boolean => {
  return isNewPaperLayout(matter);
};

// A stored body that holds nothing but the layout mark: an empty body, the same as {} on every path that reads or
// judges a body (parseMatterBody, sync, repair, conflict copies, backup restore/import). The mark itself is kept
// so the draft stays a new one when it is saved back.
export const isOnlyPaperLayoutMark = (body: Readonly<Record<string, unknown>>): boolean => {
  const keys = Object.keys(body);
  return keys.length === 1 && keys[0] === 'paperLayout';
};
