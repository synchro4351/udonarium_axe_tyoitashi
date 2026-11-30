import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import type { ChatTab } from '@axe/domain/chat/chat-tab';
import { encodePanelLayout, type PanelLayout } from '@axe/domain/ui/panel-layout';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A stand-in for one of the room's panels on the table, at a place in pixels. */
function standing(roomPanel: string, place: { left: number; top: number; width: number; height: number }) {
  return {
    roomPanel,
    windowed: signal(false),
    standingFrame: { framePlace: () => ({ left: place.left, top: place.top }), frameSize: () => place },
    close: vi.fn(),
  };
}

describe('PanelLayoutService', () => {
  let open: ReturnType<typeof standing>[];
  let openInTurn: ReturnType<typeof vi.fn>;
  let sendLayoutOffer: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.panelLayouts);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1000);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(500);
    open = [
      standing('chatWindow', { left: 0, top: 250, width: 400, height: 250 }),
      standing('inventory', { left: 600, top: 0, width: 400, height: 500 }),
    ];
    openInTurn = vi.fn();
    sendLayoutOffer = vi.fn(() => ({}));
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(PanelService, { useValue: { roomPanelsStanding: () => open } });
    TestBed.overrideProvider(RoomPanelService, { useValue: { openInTurn } });
    TestBed.overrideProvider(ChatMessageService, { useValue: { sendLayoutOffer } });
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.panelLayouts);
    vi.restoreAllMocks();
  });

  it('reads the room panels on the table as fractions of the screen, leaving out one in a window of its own', () => {
    open.push(standing('jukebox', { left: 0, top: 0, width: 100, height: 100 }));
    open[2].windowed.set(true);

    expect(TestBed.inject(PanelLayoutService).capture('戦闘')).toEqual({
      title: '戦闘',
      panels: [
        { panel: 'chatWindow', left: 0, top: 0.5, width: 0.4, height: 0.5 },
        { panel: 'inventory', left: 0.6, top: 0, width: 0.4, height: 1 },
      ],
    });
  });

  it('puts the room panels away and opens those a layout names where it puts them, and puts back the arrangement it replaced', () => {
    const layouts = TestBed.inject(PanelLayoutService);
    const layout: PanelLayout = {
      title: '探索',
      panels: [{ panel: 'jukebox', left: 0.5, top: 0.5, width: 0.5, height: 0.5 }],
    };

    layouts.apply(layout);

    expect(open.every((panel) => panel.close.mock.calls.length === 1)).toBe(true);
    expect(openInTurn).toHaveBeenCalledWith([['jukebox', { left: 500, top: 250, width: 500, height: 250 }]]);
    expect(layouts.canUndo()).toBe(true);

    expect(layouts.undo()).toBe(true);
    expect(openInTurn.mock.calls[1][0].map(([name]: [string]) => name)).toEqual(['chatWindow', 'inventory']);
    expect(layouts.canUndo()).toBe(false);
    expect(layouts.undo()).toBe(false);
  });

  it('keeps the arrangement under a name in this browser, over one of that name, and forgets it', () => {
    const layouts = TestBed.inject(PanelLayoutService);

    expect(layouts.keep('戦闘')?.panels).toHaveLength(2);
    expect(layouts.keep('戦闘')).not.toBeNull();
    expect(layouts.keptLayouts().map((one) => one.title)).toEqual(['戦闘']);
    expect(localStorage.getItem(STORAGE_KEYS.panelLayouts)).toContain('chatWindow');

    layouts.forget('戦闘');
    expect(layouts.keptLayouts()).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEYS.panelLayouts)).toBeNull();
  });

  it('keeps nothing without a name or with no panel on the table', () => {
    const layouts = TestBed.inject(PanelLayoutService);
    expect(layouts.keep('  ')).toBeNull();
    open.length = 0;
    expect(layouts.keep('空')).toBeNull();
  });

  it('hands a layout round a tab, and stands the panels as a line carrying one lays them out', () => {
    const layouts = TestBed.inject(PanelLayoutService);
    const layout: PanelLayout = {
      title: '戦闘',
      panels: [{ panel: 'inventory', left: 0, top: 0, width: 0.5, height: 1 }],
    };
    const tab = {} as ChatTab;

    expect(layouts.offer(tab, layout)).not.toBeNull();
    expect(sendLayoutOffer.mock.calls[0][0]).toBe(tab);
    expect(sendLayoutOffer.mock.calls[0][2]).toBe(encodePanelLayout(layout));

    expect(layouts.take(encodePanelLayout(layout))).toBe(true);
    expect(openInTurn).toHaveBeenCalledWith([['inventory', { left: 0, top: 0, width: 500, height: 500 }]]);
    expect(layouts.take('not a layout')).toBe(false);
  });

  it('keeps the layout a file holds under its own name, and keeps nothing from a file that holds none', () => {
    const layouts = TestBed.inject(PanelLayoutService);
    const layout: PanelLayout = {
      title: '戦闘',
      panels: [{ panel: 'inventory', left: 0, top: 0, width: 0.5, height: 1 }],
    };

    expect(layouts.importFile(encodePanelLayout(layout))).toEqual(layout);
    expect(layouts.keptLayouts()).toEqual([layout]);
    expect(layouts.importFile('{"title":"x","panels":[]}')).toBeNull();
    expect(layouts.keptLayouts()).toHaveLength(1);
  });
});
