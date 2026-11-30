import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { BUILTIN_STAMPS } from '@axe/domain/chat/stamp-catalog';
import { DataElement } from '@axe/domain/data/data-element';
import { SortOrder } from '@axe/domain/data/data-summary-setting';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { AgentTableTools } from '@axe/features/agent-tools/agent-table-tools.service';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const signal = new AbortController().signal;

describe('AgentTableTools', () => {
  let tools: AgentTableTools;
  let inventory: GameObjectInventoryService;

  async function call(tool: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return (await tools.handlers[tool](args, { signal })) as Record<string, unknown>;
  }

  function piece(name: string): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    made.location = { name: 'table', x: 0, y: 0 };
    made.update();
    return made;
  }

  function valueOf(one: GameCharacter, key: string): unknown {
    return DataElement.findElementByReference(one.detailDataElement!, key)?.value;
  }

  beforeEach(() => {
    setPeerContextProvider({
      peerContext: { userId: 'gm-user' } as IPeerContext,
      peerContexts: [],
      peerIds: [],
      peerId: 'gm-peer',
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.name = 'AI GM';
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const main = new ChatTab();
    main.name = 'メイン';
    main.initialize();
    ChatTabList.instance.addChatTab(main);
    tools = TestBed.inject(AgentTableTools);
    inventory = TestBed.inject(GameObjectInventoryService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('writes the turn order into the item the inventory sorts by, highest first, and sorts by it', async () => {
    const a = piece('戦士');
    const b = piece('魔法使い');
    const c = piece('盗賊');
    inventory.sortTag = 'イニシアティブ';

    const result = await call('set_turn_order', { pieces: ['盗賊', '戦士', '魔法使い'] });

    expect(result['key']).toBe('イニシアティブ');
    expect([valueOf(c, 'イニシアティブ'), valueOf(a, 'イニシアティブ'), valueOf(b, 'イニシアティブ')]).toEqual([
      3, 2, 1,
    ]);
    expect(inventory.sortOrder).toBe(SortOrder.DESC);
  });

  it('sorts by its own item where the inventory sorts by none', async () => {
    const a = piece('戦士');
    inventory.sortTag = '';

    await call('set_turn_order', { pieces: ['戦士'] });

    expect(valueOf(a, '行動順')).toBe(1);
    expect(inventory.sortTag).toBe('行動順');
  });

  it('refuses a piece named twice in the order', async () => {
    piece('戦士');

    await expect(call('set_turn_order', { pieces: ['戦士', '戦士'] })).rejects.toBeInstanceOf(AgentToolError);
  });

  it('lists the built-in stamps and sends one by its id', async () => {
    const listed = (await call('list_stamps'))['stamps'] as { id: string; name: string }[];
    expect(listed.length).toBeGreaterThan(0);
    const sent = vi
      .spyOn(TestBed.inject(ChatMessageService), 'sendStamp')
      .mockReturnValue({} as unknown as ChatMessage);

    await call('send_stamp', { stamp: BUILTIN_STAMPS[0].id });

    expect(sent.mock.calls[0][1]).toBe(BUILTIN_STAMPS[0].id);
  });

  it('finds stamps by the words they go by, not only their names', async () => {
    const listed = (await call('list_stamps', { name: 'アイデア' }))['stamps'] as { id: string }[];

    expect(listed.map((stamp) => stamp.id)).toEqual(expect.arrayContaining(['sfx:idea', 'explore:idea']));
  });

  it("marks the stamp it sends as the AI's, as the lines it says are", async () => {
    await call('send_stamp', { stamp: BUILTIN_STAMPS[0].id });

    const line = ObjectStore.instance.getObjects<ChatMessage>(ChatMessage).find((one) => one.sentStamp)!;
    expect(line.isByAi).toBe(true);
  });

  it("lists the layouts kept, and hands one round the chat marked as the AI's, refusing a name not kept", async () => {
    const layouts = TestBed.inject(PanelLayoutService);
    const layout = {
      title: '戦闘',
      panels: [{ panel: 'inventory' as const, left: 0, top: 0, width: 0.5, height: 1 }],
    };
    vi.spyOn(layouts, 'keptLayouts').mockReturnValue([layout]);
    vi.spyOn(layouts, 'keptNamed').mockImplementation((name) => (name === '戦闘' ? layout : null));

    expect(await call('list_layouts')).toEqual({ layouts: [{ name: '戦闘', panels: ['inventory'] }] });

    const result = await call('offer_layout', { name: '戦闘' });
    expect(result).toEqual({ offered: '戦闘', panels: 1, tab: 'メイン' });
    const lines = ObjectStore.instance.getObjects<ChatMessage>(ChatMessage);
    const line = lines[lines.length - 1];
    expect(line.layoutOffer).toContain('inventory');
    expect(line.isByAi).toBe(true);

    await expect(call('offer_layout', { name: 'ない' })).rejects.toBeInstanceOf(AgentToolError);
  });
});
