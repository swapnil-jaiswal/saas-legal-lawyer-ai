// Stage-2 stubs. Each contract line is kept word for word as an overload signature.
export interface MaskEntry { original: string; token: string }   // token format: [[PARTY_<n>]]
export interface MaskMap { entries: MaskEntry[] }
export function buildMaskMap(names: string[]): MaskMap;
export function buildMaskMap(): MaskMap { throw new Error("not built yet"); }
export function mask(text: string, map: MaskMap): string;
export function mask(): string { throw new Error("not built yet"); }
export function unmask(text: string, map: MaskMap): string;
export function unmask(): string { throw new Error("not built yet"); }
export function findUnmasked(text: string, map: MaskMap): string[];
export function findUnmasked(): string[] { throw new Error("not built yet"); }
