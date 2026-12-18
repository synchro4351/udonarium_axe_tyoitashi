import { expect, Locator, Page, test } from '@playwright/test';

import { NEW_CHARACTER, pickFromDeck, putCardInCharacterHand } from './card-hand-helpers';
import { becomeGm, createCardStack, openPanel, tableMenuSpot, waitAppReady } from './helpers';

/**
 * Looks at the table as a guest would, from the game master's toolbar. The toolbar may lie under a
 * panel, so the presses are sent to its buttons directly.
 */
async function lookAsGuest(page: Page): Promise<void> {
  await page.locator('gm-toolbar button[title="ペルソナ（プレイヤー視点でレビュー）"]').dispatchEvent('click');
  await page.locator('gm-toolbar [data-testid="persona-guest"]').dispatchEvent('click');
  await expect(page.locator('gm-toolbar').getByText('見学', { exact: true })).toBeVisible({ timeout: 5000 });
}

/**
 * Closes a panel, which may lie over the hand rail and would take the pointer meant for a card of it.
 * Its close button may lie under the toolbar, so the press is sent to it directly.
 */
async function putAway(panel: Locator): Promise<void> {
  await panel.getByTestId('panel-close').dispatchEvent('click');
  await expect(panel).toHaveCount(0, { timeout: 5000 });
}

test.describe('the hands of the room', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ui-lang', 'ja'));
    await waitAppReady(page);
  });

  test('shows the cards of a hand face up in the list of everyone’s hands once the room shows every hand', async ({
    page,
  }) => {
    await becomeGm(page);
    await createCardStack(page);
    await pickFromDeck(page, '全員に配り切る');
    await openPanel(page, '全員の手札');
    const cards = page.getByTestId('hand-overview-card');
    await expect(cards).toHaveCount(53, { timeout: 15000 });
    await expect(page.getByTestId('hand-overview-revealed')).toHaveCount(0);

    await lookAsGuest(page);
    await expect(page.locator('[data-testid="hand-overview-card"][data-side="front"]')).toHaveCount(0, {
      timeout: 5000,
    });

    await openPanel(page, '部屋設定');
    await page.getByTestId('hand-reveal').selectOption({ label: '全員公開' });

    await expect(page.locator('[data-testid="hand-overview-card"][data-side="front"]')).toHaveCount(53, {
      timeout: 10000,
    });
    await expect(page.getByTestId('hand-overview-revealed')).toHaveCount(53);
  });

  test('keeps hand targets still during a character transfer and plays from the overview', async ({ page }, info) => {
    await putCardInCharacterHand(page);
    await openPanel(page, '全員の手札');
    const sections = page.getByTestId('hand-overview-section');
    const character = sections.filter({ hasText: NEW_CHARACTER });
    const mine = sections.first();
    const tile = character.getByTestId('hand-overview-card');
    await expect(tile).toBeVisible();
    await tile.scrollIntoViewIfNeeded();
    const bounds = () =>
      sections.evaluateAll((nodes) =>
        nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        })
      );
    const before = await bounds();
    await tile.hover();
    await page.mouse.down();
    await page.mouse.move(before[0].x + 25, before[0].y + 20, { steps: 8 });
    await expect(mine).toHaveClass(/ring-2/);
    expect(await bounds()).toEqual(before);
    await page.mouse.up();
    await expect(mine.getByTestId('hand-overview-card')).toHaveCount(1);
    await expect(tile).toHaveCount(0);
    const spot = await tableMenuSpot(page);
    const layer = (await page.locator('#app-table-layer').boundingBox())!;
    const target = { x: layer.x + spot.x, y: layer.y + spot.y };
    await mine.getByTestId('hand-overview-card').hover();
    await page.mouse.down();
    await page.mouse.move(target.x, target.y, { steps: 10 });
    await page.mouse.up();
    const menu = page.locator('context-menu');
    await expect(menu.getByText('裏向きで場に出す', { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('hand-play.png') });
    await menu.getByText('表向きで場に出す', { exact: true }).click();
    await expect(page.locator('card')).toHaveCount(1);
    await expect(mine.getByTestId('hand-overview-card')).toHaveCount(0);
  });

  test('lets the owner give a character a hand, put a card from the table into it and play it from the rail', async ({
    page,
  }) => {
    await putCardInCharacterHand(page);

    await openPanel(page, '手札');
    const rail = page.locator('hand-rail .hand-rail');
    await expect(rail).toBeVisible({ timeout: 5000 });
    await expect(rail).toContainText('手札 0枚');
    await rail.getByTestId('hand-whose').click();
    await page.locator('context-menu').getByText(NEW_CHARACTER, { exact: true }).click();
    await expect(rail.getByTestId('hand-title-character')).toHaveText(`${NEW_CHARACTER}の手札 1枚`, {
      timeout: 5000,
    });

    await rail.getByTestId('hand-open-overview').click();
    const overview = page.locator('ui-panel').filter({ has: page.locator('hand-overview-panel') });
    const section = overview.getByTestId('hand-overview-section').filter({ hasText: NEW_CHARACTER });
    await expect(section.getByTestId('hand-overview-character')).toBeVisible({ timeout: 10000 });
    await expect(section.locator('[data-testid="hand-overview-card"][data-side="front"]')).toHaveCount(1);
    await putAway(overview);

    await rail.locator('.hand-card').first().hover();
    await rail.locator('button[title="表向きで場に出す"]').click();

    await expect(page.locator('card')).toHaveCount(1, { timeout: 5000 });
    await expect(rail.getByTestId('hand-title-character')).toHaveText(`${NEW_CHARACTER}の手札 0枚`);
  });
});
