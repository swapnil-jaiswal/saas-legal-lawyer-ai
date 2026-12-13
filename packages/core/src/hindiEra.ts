// The era words a Hindi date may carry before its year: सन्, its plainer spelling सन, ईस्वी or ईसवी, and ई. or ई०, one
// of them or two together (ईस्वी सन्). A joiner some keyboards leave after सन् counts as nothing. One pattern for every
// reader of dates, so a spelling one of them knows is never a warning from another.
const WORD = '(?:ईस्वी|ईसवी|सन्|सन|ई(?=[.०0]))[.०0\\u200c\\u200d]?\\s*'
export const HINDI_ERA_WORD = `(?:${WORD}){1,2}`
export const HINDI_ERA = `(?:${HINDI_ERA_WORD})?`
