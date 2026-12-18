import { expect, Page, test } from '@playwright/test';

import { openChatSettingsMenuItem, say, waitAppReady } from './helpers';

async function chooseRuby(page: Page, part: string, value: string) {
  await page.locator(`chat-message-setting select[name="ruby-${part}"]`).selectOption(value);
}

test('reads compact ruby with a local voice on request', async ({ page }) => {
  await page.addInitScript(() => {
    // The native setter only accepts voices supplied by the operating system.
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { writable: true, value: null });
    Object.defineProperty(window.speechSynthesis, 'getVoices', {
      value: () => [{ voiceURI: 'local', name: 'local', lang: 'ja-JP', localService: true, default: true }],
    });
    Object.defineProperty(window.speechSynthesis, 'speak', {
      value: (utterance: SpeechSynthesisUtterance) => {
        document.documentElement.dataset['spoken'] = utterance.text;
        utterance.onend?.call(utterance, new SpeechSynthesisEvent('end', { utterance }));
      },
    });
  });
  await waitAppReady(page);
  await say(page, '|山<やま>に行く');
  const line = page.locator('chat-tab chat-message').filter({ hasText: 'に行く' }).last();
  await line.hover();
  await expect(page.locator('html')).not.toHaveAttribute('data-spoken', /.+/);
  await line.getByTestId('chat-message-action-speak').click({ timeout: 5000 });
  await expect(page.locator('html')).toHaveAttribute('data-spoken', /やまに行く/);
});

test.describe('ruby', () => {
  test('shows compact ruby alongside traditional ruby', async ({ page }) => {
    await waitAppReady(page);
    await say(page, '|山<やま>と|海《うみ》');
    const line = page.locator('chat-tab chat-message').filter({ hasText: 'やま' });
    await expect(line.locator('ruby.chat-ruby rt')).toHaveText(['やま', 'うみ']);
  });

  test("sorts out group and mono ruby, and changes their spacing, alignment and display by the reader's settings", async ({
    page,
  }) => {
    await waitAppReady(page);
    await say(page, '|一二三四五《あい》と|漢字《かん|じ》');
    const message = page.locator('chat-tab chat-message').filter({ hasText: '一二三四五' });
    const rubies = message.locator('ruby.chat-ruby');
    await expect(rubies).toHaveCount(2);
    await expect(rubies.nth(1).locator('rb')).toHaveText(['漢', '字']);
    await expect(rubies.nth(1).locator('rt')).toHaveText(['かん', 'じ']);
    const align = () => rubies.first().evaluate((ruby) => getComputedStyle(ruby).getPropertyValue('ruby-align'));
    expect(await align()).toBe('space-around');

    await openChatSettingsMenuItem(page, 'チャット設定');
    await expect(page.getByTestId('chat-ruby-settings')).toBeVisible({ timeout: 10000 });
    await chooseRuby(page, 'spacing', 'tight');
    await expect.poll(align, { timeout: 5000 }).toBe('center');
    await chooseRuby(page, 'align', 'start');
    await expect.poll(align, { timeout: 5000 }).toBe('start');

    await chooseRuby(page, 'show', 'brackets');
    const reading = rubies.first().locator('rt');
    await expect.poll(() => reading.evaluate((rt) => getComputedStyle(rt).display), { timeout: 5000 }).toBe('inline');
    expect(await reading.evaluate((rt) => getComputedStyle(rt, '::before').content)).toBe('"（"');

    await chooseRuby(page, 'show', 'hidden');
    await expect.poll(() => reading.evaluate((rt) => getComputedStyle(rt).display), { timeout: 5000 }).toBe('none');
  });
});
