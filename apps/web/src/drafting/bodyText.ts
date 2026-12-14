// The words of a request body, read for the warnings of a preview. The body itself is JSON: a line break stands in it as
// the two characters \\n, so a name or a number at the start of a line would read as "nBalmir" and be missed.

/** Every text of the body, each on lines of its own. A body that is no JSON is read as it stands. */
export const textOfBody = (json: string): string => {
  const texts: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'string') texts.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (typeof value === 'object' && value !== null) Object.values(value).forEach(walk);
  };
  try {
    walk(JSON.parse(json));
  } catch {
    return json;
  }
  // An id made of hexadecimal groups is no telephone or Aadhaar number.
  return texts.join('\n').replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/giu, ' ');
};
