import { TestBed } from '@angular/core/testing';
import { AgentToolError } from '@axe/core/agent/agent-error';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { AgentBuildTools } from '@axe/features/agent-tools/agent-build-tools.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;
const signal = new AbortController().signal;

describe('AgentBuildTools', () => {
  let tools: AgentBuildTools;
  let table: GameTable;

  async function call(tool: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return (await tools.handlers[tool](args, { signal })) as Record<string, unknown>;
  }

  beforeEach(() => {
    setPeerContextProvider({
      peerContext: { userId: 'gm-user' } as IPeerContext,
      peerContexts: [],
      peerIds: [],
      peerId: 'gm-peer',
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 20;
    table.height = 20;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    tools = TestBed.inject(AgentBuildTools);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('lays an area out as a grid of masks, each the size asked, the last cut to the area', async () => {
    const result = await call('place_masks', { col: 2, row: 3, width: 5, height: 4, size: 2, name: '霧' });

    expect(result).toMatchObject({ masks: 6, across: 3, down: 2 });
    const masks = table.masks;
    expect(masks).toHaveLength(6);
    const corner = masks.find((mask) => mask.name === '霧 2-3')!;
    expect([corner.location.x, corner.location.y, corner.width, corner.height]).toEqual([GRID, 2 * GRID, 2, 2]);
    const edge = masks.find((mask) => mask.name === '霧 6-3')!;
    expect(edge.width).toBe(1);
  });

  it('refuses to lay more masks than it may at once', async () => {
    await expect(call('place_masks', { col: 1, row: 1, width: 30, height: 30 })).rejects.toBeInstanceOf(AgentToolError);
    expect(table.masks).toHaveLength(0);
  });

  it('takes off the masks within an area, leaving the rest', async () => {
    await call('place_masks', { col: 1, row: 1, width: 4, height: 1, name: '霧' });

    const result = await call('remove_masks', { col: 1, row: 1, width: 2, height: 1 });

    expect(result['removed']).toBe(2);
    expect(table.masks.map((mask) => mask.name).sort()).toEqual(['霧 3-1', '霧 4-1']);
  });

  it('scratches squares of a mask open and covers them again, leaving the mask', async () => {
    await call('place_masks', { col: 1, row: 1, width: 4, height: 4, size: 4, name: '霧' });
    const mask = table.masks[0];

    expect(await call('scratch_masks', { col: 2, row: 2, width: 2, height: 1 })).toEqual({ changed: 2 });
    expect(mask.scratchedGrids).toBe('1:1,2:1');

    await call('scratch_masks', { col: 2, row: 2, width: 1, height: 1, open: false });
    expect(mask.scratchedGrids).toBe('2:1');
    expect(table.masks).toHaveLength(1);
  });

  it('turns a piece and lays it down', async () => {
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.location.name = 'table';

    expect(await call('turn_piece', { piece: 'ゴブリン', facing: 450, lying: true })).toEqual({
      piece: 'ゴブリン',
      facing: 90,
      lying: true,
    });
    expect(piece.roll).toBe(90);
  });
});
