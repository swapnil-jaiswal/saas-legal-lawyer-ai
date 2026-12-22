// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { focusIsFree } from './focusIsFree';

afterEach(() => { document.body.innerHTML = ''; });

describe('focusIsFree', () => {
  it('is free when focus is on the body', () => {
    const form = document.createElement('form');
    document.body.append(form);
    expect(focusIsFree(form)).toBe(true);
  });

  it('is free when focus is inside the form itself', () => {
    const form = document.createElement('form');
    const button = document.createElement('button');
    form.append(button);
    document.body.append(form);
    button.focus();
    expect(focusIsFree(form)).toBe(true);
  });

  it('is not free while the admin types somewhere else on the page', () => {
    const form = document.createElement('form');
    const note = document.createElement('textarea');
    document.body.append(form, note);
    note.focus();
    expect(focusIsFree(form)).toBe(false);
    expect(focusIsFree(null)).toBe(false);
  });
});
