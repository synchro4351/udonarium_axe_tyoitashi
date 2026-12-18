import { inject, Injectable } from '@angular/core';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { Card } from '@axe/domain/card/card';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { buildPlayDroppedCardMenu } from '@axe/features/card/hand-rail/hand-card-context-menu';

/** Both hand views use the same landing point, permission check and choice of facing. */
@Injectable({ providedIn: 'root' })
export class HandPlayService {
  private readonly hands = inject(CardHandsService);
  private readonly tablePick = inject(TablePickService);
  private readonly tabletop = inject(TabletopService);
  private readonly menu = inject(ContextMenuService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly selectionSignalService = inject(SelectionSignalService);
  private readonly tableFocus = inject(TableFocusService);

  offer(card: Card, from: string, event: PointerEvent): void {
    const { clientX: x, clientY: y } = event;
    if (!this.hands.canPlayFrom(card, from) || !this.tablePick.faceAt(x, y)) return;
    const at = this.tablePick.landingAt(x, y);
    const menu = buildPlayDroppedCardMenu((faceUp) => {
      if (!this.hands.canPlayFrom(card, from)) return;
      const offset = (card.size * this.tabletop.gridSize()) / 2;
      card.location.x = at.x - offset;
      card.location.y = at.y - offset;
      card.posZ = at.z;
      this.play(card, faceUp, false);
    }, this.t);
    this.menu.open({ x, y }, menu, card.name || this.t('feature.card.hand.unnamed'));
  }

  play(card: Card, faceUp: boolean, focus: boolean): void {
    if (faceUp) card.playFaceUp();
    else card.playFaceDown();
    SoundEffect.play(faceUp ? PresetSound.cardDraw : PresetSound.cardPut);
    card.toTopmost();
    card.update();
    this.objectChange.notifyChanged(card.identifier);
    this.selectionSignalService.selectObject(card.identifier, card.aliasName);
    if (focus) this.tableFocus.focusOn(card);
  }
}
