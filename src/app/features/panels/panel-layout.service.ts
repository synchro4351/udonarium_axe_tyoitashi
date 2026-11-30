import { inject, Injectable, signal } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelService } from '@axe/application/ui/panel.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { downloadBlob } from '@axe/core/util/download-blob';
import type { ChatMessage } from '@axe/domain/chat/chat-message';
import type { ChatTab } from '@axe/domain/chat/chat-tab';
import {
  encodePanelLayout,
  PANEL_LAYOUT_TITLE_MAX,
  type PanelLayout,
  type PanelLayoutEntry,
  parsePanelLayout,
  placeAsFractions,
  placeOnScreen,
} from '@axe/domain/ui/panel-layout';
import { ROOM_PANELS, type RoomPanelName } from '@axe/domain/ui/room-panel';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** The most layouts a browser keeps. */
const KEPT_LAYOUTS_MAX = 20;

/**
 * Layouts of the room's panels: reading which panels stand on the table and where, standing them so
 * from a layout, and putting back the arrangement a layout replaced. A master keeps the layouts they
 * made in this browser, by name, apart from any room, so a room saved keeps no arrangement of anybody's
 * screen.
 */
@Injectable({ providedIn: 'root' })
export class PanelLayoutService {
  private readonly panels = inject(PanelService);
  private readonly rooms = inject(RoomPanelService);
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  /** The arrangement the last layout taken replaced, to put back; null where there is none. */
  private readonly before = signal<PanelLayout | null>(null);
  /** Whether there is an arrangement to put back. */
  readonly canUndo = (): boolean => this.before() !== null;

  private readonly kept = signal<PanelLayout[]>(readKept());
  /** The layouts kept in this browser, by their names. */
  readonly keptLayouts = this.kept.asReadonly();

  /** Which of the room's panels stand on the table now and where, bottom first; none in a window of its own. */
  capture(title: string): PanelLayout {
    const screen = { width: window.innerWidth, height: window.innerHeight };
    const known = new Set<string>(ROOM_PANELS);
    const entries: PanelLayoutEntry[] = [];
    const taken = new Set<string>();
    for (const panel of this.panels.roomPanelsStanding()) {
      const frame = panel.standingFrame;
      if (!frame || panel.windowed() || !known.has(panel.roomPanel) || taken.has(panel.roomPanel)) continue;
      taken.add(panel.roomPanel);
      entries.push({
        panel: panel.roomPanel as RoomPanelName,
        ...placeAsFractions({ ...frame.framePlace(), ...frame.frameSize() }, screen),
      });
    }
    return { title: title.trim().slice(0, PANEL_LAYOUT_TITLE_MAX), panels: entries };
  }

  /**
   * Stands the room's panels as a layout lays them out: the room's panels on the table that it does not
   * name are put away, and those it names are opened afresh where it puts them. What stood before is
   * kept, to be put back with `undo`. Panels in windows of their own and any other panel are left as
   * they are.
   */
  apply(layout: PanelLayout): void {
    this.before.set(this.capture(''));
    this.stand(layout);
  }

  /** Puts back the arrangement the last layout taken replaced. False where there is none. */
  undo(): boolean {
    const before = this.before();
    if (!before) return false;
    this.before.set(null);
    this.stand(before);
    return true;
  }

  /** Keeps the arrangement on the table now under a name, over one kept by that name before; null where no panel stands. */
  keep(title: string): PanelLayout | null {
    const layout = this.capture(title);
    if (layout.panels.length < 1 || layout.title.length < 1) return null;
    const rest = this.kept().filter((one) => one.title !== layout.title);
    this.save([...rest, layout].slice(-KEPT_LAYOUTS_MAX));
    return layout;
  }

  /** Hands a layout round a tab, for the players to stand their panels so; null where the reader may not speak there. */
  offer(tab: ChatTab, layout: PanelLayout): ChatMessage | null {
    const words = this.t('feature.panelLayout.offer.words', {
      title: layout.title || this.t('feature.panelLayout.offer.untitled'),
      count: layout.panels.length,
    });
    return this.chat.sendLayoutOffer(tab, words, encodePanelLayout(layout));
  }

  /** Stands the panels as the layout a line carries lays them out. False for a line that carries none. */
  take(raw: string): boolean {
    const layout = parsePanelLayout(raw);
    if (!layout) return false;
    this.apply(layout);
    return true;
  }

  /**
   * Writes a layout kept to a file of its own, to hand on with a scenario or to another browser. It is a
   * file apart from the room's save, so a scenario that cares nothing for layouts carries none.
   */
  exportFile(layout: PanelLayout): void {
    const name = (layout.title || 'layout').replace(/[/\\:*?"<>|]/g, '_');
    downloadBlob(new Blob([encodePanelLayout(layout)], { type: 'application/json' }), `${name}.axe-layout.json`);
  }

  /**
   * Keeps the layout a file written by `exportFile` holds, under its own name, over one kept by that name
   * before. Null, keeping nothing, for a file that holds no layout this version can stand.
   */
  importFile(text: string): PanelLayout | null {
    const read = parsePanelLayout(text);
    if (!read) return null;
    const layout = { ...read, title: read.title || this.t('feature.panelLayout.offer.untitled') };
    const rest = this.kept().filter((one) => one.title !== layout.title);
    this.save([...rest, layout].slice(-KEPT_LAYOUTS_MAX));
    return layout;
  }

  /** Forgets the layout kept under a name. */
  forget(title: string): void {
    this.save(this.kept().filter((one) => one.title !== title));
  }

  /** The layout kept under a name, or null. */
  keptNamed(title: string): PanelLayout | null {
    return this.kept().find((one) => one.title === title) ?? null;
  }

  private stand(layout: PanelLayout): void {
    for (const panel of this.panels.roomPanelsStanding()) {
      if (!panel.windowed()) panel.close();
    }
    const screen = { width: window.innerWidth, height: window.innerHeight };
    this.rooms.openInTurn(layout.panels.map((entry) => [entry.panel, placeOnScreen(entry, screen)] as const));
  }

  private save(layouts: PanelLayout[]): void {
    this.kept.set(layouts);
    writeLocal(
      STORAGE_KEYS.panelLayouts,
      layouts.length > 0 ? JSON.stringify(layouts.map((one) => encodePanelLayout(one))) : null
    );
  }
}

function readKept(): PanelLayout[] {
  try {
    const stored: unknown = JSON.parse(readLocal(STORAGE_KEYS.panelLayouts) ?? '[]');
    if (!Array.isArray(stored)) return [];
    return stored.map((one) => parsePanelLayout(one)).filter((one): one is PanelLayout => one !== null);
  } catch {
    return [];
  }
}
