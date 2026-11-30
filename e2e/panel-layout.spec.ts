import { expect, test } from '@playwright/test';

import { becomeGm, closeFabMenu, openPanel, waitAppReady } from './helpers';

test('keeps the arrangement of the panels, hands it round the chat, and stands the panels so from the line', async ({
  page,
}) => {
  await waitAppReady(page);
  await becomeGm(page);
  await openPanel(page, 'インベントリ');
  await closeFabMenu(page);
  await openPanel(page, 'レイアウト');
  await closeFabMenu(page);

  const panel = page.locator('panel-layout-panel');
  await expect(panel).toBeVisible({ timeout: 10000 });
  await panel.getByTestId('panel-layout-name').fill('戦闘');
  await panel.getByTestId('panel-layout-keep-button').click();
  await expect(panel.getByTestId('panel-layout-entry')).toHaveCount(1);
  await expect(panel.getByTestId('panel-layout-entry')).toContainText('インベントリ');

  await panel.getByTestId('panel-layout-offer').click();
  const card = page.getByTestId('chat-message-layout-offer').last();
  await expect(card).toBeVisible({ timeout: 10000 });
  await expect(card).toContainText('戦闘');

  // Put away, the inventory comes back where the layout put it once the line's layout is taken.
  await page
    .locator('ui-panel')
    .filter({ has: page.locator('game-object-inventory') })
    .locator('button')
    .filter({ hasText: /^\s*close\s*$/ })
    .first()
    .dispatchEvent('click');
  await expect(page.locator('game-object-inventory')).toHaveCount(0, { timeout: 5000 });

  await page.getByTestId('chat-message-layout-offer').last().getByTestId('layout-offer-take').dispatchEvent('click');
  await expect(page.locator('game-object-inventory')).toHaveCount(1, { timeout: 10000 });

  // The arrangement it replaced comes back.
  await page.getByTestId('chat-message-layout-offer').last().getByTestId('layout-offer-undo').dispatchEvent('click');
  await expect(page.locator('game-object-inventory')).toHaveCount(0, { timeout: 10000 });
});
