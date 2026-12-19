// The elements registered as Dictate boxes, so the foot mic can tell a Dictate box from a field Dictate does not
// write in without marking the page (the DOM stays exactly as it was when dictation is off). Weakly held: an element
// that leaves the page is forgotten with it.
export const dictationBoxes = new WeakSet<Element>()
