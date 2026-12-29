// One list of the month names every reader of a written date accepts: the English full and short forms and the Hindi
// spellings an advocate uses, January first. A reader derives its own lookup from this list instead of writing one,
// so a spelling one reader accepts is accepted by all of them (अप्रैल and अप्रेल, फ़रवरी and फरवरी, अक्टूबर, अक्तूबर
// and अक्टोबर, सितंबर and सितम्बर, नवंबर and नवम्बर, दिसंबर and दिसम्बर).
export const MONTH_NAMES: readonly (readonly string[])[] = [
  ['january', 'jan'], ['february', 'feb'], ['march', 'mar'], ['april', 'apr'], ['may'], ['june', 'jun'],
  ['july', 'jul'], ['august', 'aug'], ['september', 'sept', 'sep'], ['october', 'oct'], ['november', 'nov'],
  ['december', 'dec'],
];
export const MONTH_NAMES_HI: readonly (readonly string[])[] = [
  ['जनवरी'], ['फ़रवरी', 'फरवरी'], ['मार्च'], ['अप्रैल', 'अप्रेल'], ['मई'], ['जून'], ['जुलाई'], ['अगस्त'],
  ['सितंबर', 'सितम्बर'], ['अक्टूबर', 'अक्तूबर', 'अक्टोबर'], ['नवंबर', 'नवम्बर'], ['दिसंबर', 'दिसम्बर'],
];
