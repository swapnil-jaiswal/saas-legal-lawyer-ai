// Final design check, item 9: the Settings phone rules live in settingsScreen.css, which no unit test renders, so
// read its text. On a phone the top bar's Sign out is hidden while Settings is the screen in front (the body mark is
// set by LanguageSettings); a laptop keeps its bar. Account and the two usage meters stand in one card.
import { describe, expect, it } from 'vitest';

interface NodeFs { readFileSync(path: URL, encoding: string): string }

const readCss = async (file: string): Promise<string> => {
  const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as NodeFs;
  return fs.readFileSync(new URL(file, import.meta.url), 'utf8');
};

describe('Settings phone styles (item 9)', () => {
  it('hides the top bar Sign out on a phone only while the body is marked as Settings', async () => {
    const css = await readCss('./settingsScreen.css');
    const media = css.slice(css.indexOf('@media (max-width: 639.98px)'));
    expect(media).toMatch(/@media \(max-width: 639\.98px\) \{\s*body\[data-screen='settings'\] \.app-layout__signout \{\s*display: none;/);
    // Outside the phone media query the rule hides nothing: the laptop keeps its Sign out in the bar.
    const before = css.slice(0, css.indexOf('@media (max-width: 639.98px)'));
    expect(before).not.toMatch(/app-layout__signout/);
    // The rule stays tied to the Settings mark, never to every screen.
    expect(css).toMatch(/body\[data-screen='settings'\] \.app-layout__signout/);
  });

  it('gives Account the top of one card and the usage meter the foot of the same card', async () => {
    const css = await readCss('./settingsScreen.css');
    const account = css.slice(css.indexOf('> .settings-account {'));
    expect(account).toMatch(/padding:\s*16px;/);
    expect(account).toMatch(/background:\s*var\(--card\);/);
    expect(account).toMatch(/border:\s*1px solid var\(--line\);/);
    expect(account).toMatch(/border-bottom:\s*0;/);
    expect(account).toMatch(/border-radius:\s*var\(--radius-card\) var\(--radius-card\) 0 0;/);
    const meter = css.slice(css.indexOf('> .usage-meter {'));
    expect(meter).toMatch(/padding:\s*16px;/);
    expect(meter).toMatch(/background:\s*var\(--card\);/);
    expect(meter).toMatch(/border:\s*1px solid var\(--line\);/);
    expect(meter).toMatch(/border-radius:\s*var\(--radius-card\);/);
    // The two halves meet with no gap and no double hairline.
    const joined = css.slice(css.indexOf('> .settings-account + .usage-meter {'));
    expect(joined).toMatch(/margin-top:\s*0;/);
    expect(joined).toMatch(/padding-top:\s*0;/);
    expect(joined).toMatch(/border-top:\s*0;/);
    expect(joined).toMatch(/border-radius:\s*0 0 var\(--radius-card\) var\(--radius-card\);/);
  });
});
