// Checks on an answer before anything of it is read.

/** True when the answer names the task and the request of the very body that was sent. */
export const answersThis = (body: string, answer: { task: string; requestId: string }): boolean => {
  try {
    const sent = JSON.parse(body) as { task?: unknown; requestId?: unknown };
    return sent.task === answer.task && sent.requestId === answer.requestId;
  } catch {
    return false;
  }
};

/** True when the text holds a placeholder, whole or damaged, that stands for no party of this matter. */
export const hasStrangeToken = (text: string, known: ReadonlySet<string>): boolean =>
  (text.match(/\[\[[^\]"]*\]{0,2}/gu) ?? []).some((token) => !known.has(token));
