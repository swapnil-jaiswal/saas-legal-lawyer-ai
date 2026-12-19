// The fact the advocate must confirm before drafting (decision 6.8). Contract stub, already correct.
import type { Fact } from '@arzi/core/matter';

export const firstUnconfirmedFact = (facts: readonly Fact[]): string | null =>
  facts.find((fact) => fact.status !== 'confirmed')?.id ?? null;
