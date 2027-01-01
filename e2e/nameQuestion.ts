// The question "Is any of these a person's name?" on the sheet before the facts are read, answered in a walk whose
// subject is something else: every word on screen is said to be no name, until the question is gone.
import { expect, type Locator } from '@playwright/test';

export const NAME_QUESTION = "Is any of these a person's name?";

export const answerNoNames = async (sheet: Locator): Promise<void> => {
  const question = sheet.getByRole('heading', { name: NAME_QUESTION });
  await expect(question).toBeVisible();
  await sheet.getByRole('button', { name: 'Not names for all the rest' }).click();
  await expect(question).toHaveCount(0);
};
