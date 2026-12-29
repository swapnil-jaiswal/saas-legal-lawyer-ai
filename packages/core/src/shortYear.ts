// A year written with two digits: 50 to 99 is the last century and 00 to 49 this one. In a court paper an old deed
// of '55 is likelier than 2055, so one rule decides every short year, whoever reads it.
export const shortYearOf = (twoDigits: number): number =>
  (twoDigits < 50 ? 2000 : 1900) + twoDigits
