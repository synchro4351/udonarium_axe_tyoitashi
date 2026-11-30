import { inject, Injectable } from '@angular/core';
import { AgentPersonaService } from '@axe/application/agent/agent-persona.service';
import type { AgentHandler } from '@axe/application/agent/agent-tool-runner.service';
import { AgentViews } from '@axe/application/agent/agent-views.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { StampPackService } from '@axe/application/chat/stamp-pack.service';
import { StampRulesService } from '@axe/application/chat/stamp-rules.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BUILTIN_STAMPS, stampNameKey } from '@axe/domain/chat/stamp-catalog';
import { STAMP_WORDS, stampMatchesQuery } from '@axe/domain/chat/stamp-words';
import { DataElement } from '@axe/domain/data/data-element';
import { SortOrder } from '@axe/domain/data/data-summary-setting';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { findOne, textArg } from '@axe/features/agent-tools/agent-lookup';
import { AgentReadTools } from '@axe/features/agent-tools/agent-read-tools.service';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';

/** The sheet item the turn order is written into where the inventory sorts by none. */
const TURN_ORDER_KEY = '行動順';
/** How many stamps list_stamps gives at most. */
const STAMPS_LISTED = 200;

/** A stamp as it is offered to the AI. */
interface AgentStamp {
  readonly id: string;
  readonly name: string;
}

/**
 * The tools that set the table up in plain words: the turn order and the inventory's
 * order, alarms, votes and stamps, each done as the menus do it, as the linked seat.
 */
@Injectable({ providedIn: 'root' })
export class AgentTableTools {
  private readonly read = inject(AgentReadTools);
  private readonly views = inject(AgentViews);
  private readonly inventory = inject(GameObjectInventoryService);
  private readonly objectStore = inject(ObjectStore);
  private readonly chat = inject(ChatMessageService);
  private readonly stampPacks = inject(StampPackService);
  private readonly stampRules = inject(StampRulesService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly persona = inject(AgentPersonaService);
  private readonly layouts = inject(PanelLayoutService);

  readonly handlers: Readonly<Record<string, AgentHandler>> = {
    set_turn_order: (args) => this.setTurnOrder(args),
    list_stamps: (args) => {
      const query = textArg(args, 'name');
      // Found by the words a stamp goes by as well as its name, as the picker finds them.
      const fits = this.stamps().filter((stamp) =>
        stampMatchesQuery([stamp.name, ...(STAMP_WORDS[stamp.id] ?? [])], query)
      );
      return { stamps: fits.slice(0, STAMPS_LISTED) };
    },
    send_stamp: (args) => this.sendStamp(args),
    list_layouts: () => ({
      layouts: this.layouts.keptLayouts().map((layout) => ({
        name: layout.title,
        panels: layout.panels.map((entry) => entry.panel),
      })),
    }),
    offer_layout: (args) => {
      const name = textArg(args, 'name').trim();
      const layout = this.layouts.keptNamed(name);
      if (!layout) throw new AgentToolError('not_found', `No layout named ${name} is kept here (see list_layouts).`);
      const tab = this.read.tab(textArg(args, 'tab'));
      // Marked as the AI's, as the chat tool marks the lines it sends.
      if (!this.chat.asAiWords(() => this.layouts.offer(tab, layout))) {
        throw new AgentToolError('not_allowed', `This seat may not speak in ${tab.name}.`);
      }
      return { offered: layout.title, panels: layout.panels.length, tab: tab.name };
    },
  };

  private setTurnOrder(args: Readonly<Record<string, unknown>>): unknown {
    const pieces = (args['pieces'] as readonly string[]).map((reference) => this.read.piece(reference));
    const seen = new Set<string>();
    for (const piece of pieces) {
      if (seen.has(piece.identifier)) {
        throw new AgentToolError('invalid_input', `${this.views.nameOf(piece)} is named twice in the order.`);
      }
      seen.add(piece.identifier);
      if (!this.views.sheetOpen(piece)) {
        throw new AgentToolError('not_allowed', `This seat may not open the sheet of ${this.views.nameOf(piece)}.`);
      }
    }
    const key = textArg(args, 'key').trim() || this.inventory.sortTag || TURN_ORDER_KEY;
    pieces.forEach((piece, index) => this.writeNumber(piece, key, pieces.length - index));
    this.inventory.sortTag = key;
    this.inventory.sortOrder = SortOrder.DESC;
    return { key, order: pieces.map((piece) => this.views.nameOf(piece)), inventory: this.inventoryOrder() };
  }

  /** Writes a number into a piece's sheet item, adding the item at the end of its sheet where it lacks it. */
  private writeNumber(piece: GameCharacter, key: string, value: number): void {
    const root = piece.detailDataElement;
    if (!root) throw new AgentToolError('failed', `${this.views.nameOf(piece)} has no sheet to write into.`);
    const item = DataElement.findElementByReference(root, key);
    if (item) item.value = value;
    else root.appendChild(DataElement.create(key, value, {}));
  }

  private inventoryOrder(): unknown {
    return {
      by: this.inventory.sortTag,
      order: this.inventory.sortOrder === SortOrder.DESC ? 'descending' : 'ascending',
      thenBy: this.inventory.sortTag2nd,
      thenOrder: this.inventory.sortOrder2nd === SortOrder.DESC ? 'descending' : 'ascending',
    };
  }

  private stamps(): AgentStamp[] {
    const builtin = BUILTIN_STAMPS.map((stamp) => ({ id: stamp.id, name: this.t(stampNameKey(stamp)) }));
    const room = this.stampPacks
      .packs()
      .flatMap((pack) => pack.stamps.map((stamp) => ({ id: stamp.stampId, name: stamp.name })));
    return [...builtin, ...room].filter((stamp) => this.stampRules.allows('line', stamp.id));
  }

  private sendStamp(args: Readonly<Record<string, unknown>>): unknown {
    const stamp = findOne(
      this.stamps(),
      textArg(args, 'stamp'),
      (one) => one.id,
      (one) => one.name,
      'stamp'
    );
    const tab = this.read.tab(textArg(args, 'tab'));
    // Marked as the AI's, as the chat tool marks the lines it sends.
    const sent = this.chat.asAiWords(() =>
      this.chat.sendStamp(
        tab,
        stamp.id,
        stamp.name,
        PeerCursor.myCursor.identifier,
        undefined,
        undefined,
        undefined,
        undefined,
        this.persona.speakAs()
      )
    );
    if (!sent) throw new AgentToolError('not_allowed', `The stamp ${stamp.name} cannot be sent here.`);
    return { sent: stamp.name, tab: tab.name };
  }
}
