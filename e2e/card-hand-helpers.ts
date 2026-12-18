import { expect, Locator, Page } from '@playwright/test';

import { createCardStack, openTableContextMenu, revealMenuEntry, rightClickPiece } from './helpers';

/** The name a character made from the table's menu goes by. */
export const NEW_CHARACTER = '新しいキャラクター';

async function openMenuOf(piece: Locator): Promise<Locator> {
  await rightClickPiece(piece);
  const menu = piece.page().locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 5000 });
  return menu;
}

export async function pickFromDeck(page: Page, entry: string): Promise<void> {
  const menu = await openMenuOf(page.locator('card-stack').first());
  const item = menu.getByText(entry, { exact: true });
  await item.scrollIntoViewIfNeeded();
  await item.click();
  await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });
}

/** Makes a character from the table's menu, which belongs to whoever made it, and gives it back. */
async function makeOwnCharacter(page: Page): Promise<Locator> {
  const menu = await openTableContextMenu(page);
  await menu.getByText('キャラクターを作成', { exact: true }).click();
  const made = page.locator('game-character').filter({ has: page.getByTestId('piece-name').getByText(NEW_CHARACTER) });
  await expect(made).toHaveCount(1, { timeout: 10000 });
  return made;
}

export async function putCardInCharacterHand(page: Page) {
  const piece = await makeOwnCharacter(page);
  const pieceMenu = await openMenuOf(piece);
  await (await revealMenuEntry(page, pieceMenu, '手札を持たせる')).click();
  await expect(page.locator('context-menu')).toHaveCount(0, { timeout: 5000 });

  await createCardStack(page);
  await pickFromDeck(page, '１枚引く');
  const drawn = page.locator('card').first();
  await expect(drawn).toBeAttached({ timeout: 5000 });
  const cardMenu = await openMenuOf(drawn);
  await (await revealMenuEntry(page, cardMenu, '…の手札に加える')).hover();
  await cardMenu.getByText(NEW_CHARACTER, { exact: true }).click();
  await expect(page.locator('card')).toHaveCount(0, { timeout: 5000 });
}
