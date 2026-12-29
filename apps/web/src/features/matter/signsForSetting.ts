// Whether the party sheet offers a deponent who signs for another person (guardian or next friend) and the box for
// that person's name. On unless the build says VITE_SIGNS_FOR=off. A stored choice is always shown and kept.
type Env = Record<string, unknown>;

export const signsForOffered = (env: Env = import.meta.env as unknown as Env): boolean =>
  String(env.VITE_SIGNS_FOR ?? '').trim().toLowerCase() !== 'off';
