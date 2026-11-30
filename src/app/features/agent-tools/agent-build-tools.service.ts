import { inject, Injectable } from '@angular/core';
import type { AgentHandler } from '@axe/application/agent/agent-tool-runner.service';
import { AgentViews } from '@axe/application/agent/agent-views.service';
import { ImageTagLockService } from '@axe/application/file/image-tag-lock.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { findOne, numberArg, textArg } from '@axe/features/agent-tools/agent-lookup';
import { AgentReadTools } from '@axe/features/agent-tools/agent-read-tools.service';

/** The most masks one call lays. */
const MAX_MASKS = 400;

/**
 * The tools that help build the table: new tables, map masks laid out in a grid, and
 * notes, each made the way the menus make them, as the linked seat.
 */
@Injectable({ providedIn: 'root' })
export class AgentBuildTools {
  private readonly tabletop = inject(TabletopService);
  private readonly actions = inject(TabletopActionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly disclosure = inject(DisclosureService);
  private readonly permission = inject(RolePermissionService);
  private readonly tagLock = inject(ImageTagLockService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly read = inject(AgentReadTools);
  private readonly views = inject(AgentViews);

  readonly handlers: Readonly<Record<string, AgentHandler>> = {
    place_masks: (args) => this.placeMasks(args),
    remove_masks: (args) => this.removeMasks(args),
    scratch_masks: (args) => this.scratchMasks(args),
    turn_piece: (args) => this.turnPiece(args),
  };

  /** A table by name or id, or the one in view where none is named. */
  private tableOf(args: Readonly<Record<string, unknown>>): GameTable {
    const reference = textArg(args, 'table').trim();
    if (!reference) {
      const table = this.tabletop.currentTable;
      if (!table) throw new AgentToolError('failed', 'No table is in view.');
      return table;
    }
    return findOne(
      this.objectStore.getObjects<GameTable>(GameTable),
      reference,
      (table) => table.identifier,
      (table) => table.name,
      'table'
    );
  }

  private scratchMasks(args: Readonly<Record<string, unknown>>): unknown {
    const table = this.tableOf(args);
    const grid = table.gridSize || this.tabletop.gridSize();
    const left = Math.floor(numberArg(args, 'col', 1)) - 1;
    const top = Math.floor(numberArg(args, 'row', 1)) - 1;
    const right = left + Math.floor(numberArg(args, 'width', 1));
    const bottom = top + Math.floor(numberArg(args, 'height', 1));
    const open = args['open'] !== false;
    let changed = 0;
    for (const mask of table.masks) {
      const maskCol = Math.round(mask.location.x / grid);
      const maskRow = Math.round(mask.location.y / grid);
      const cells = new Set(mask.scratchedGrids ? mask.scratchedGrids.split(',').filter(Boolean) : []);
      const before = cells.size;
      for (let col = Math.max(left, maskCol); col < Math.min(right, maskCol + mask.width); col++) {
        for (let row = Math.max(top, maskRow); row < Math.min(bottom, maskRow + mask.height); row++) {
          const key = `${col - maskCol}:${row - maskRow}`;
          if (open) cells.add(key);
          else cells.delete(key);
        }
      }
      if (cells.size === before) continue;
      changed += Math.abs(cells.size - before);
      mask.scratchedGrids = [...cells].sort().join(',');
      mask.update();
    }
    return { changed };
  }

  private turnPiece(args: Readonly<Record<string, unknown>>): unknown {
    const piece = this.read.piece(textArg(args, 'piece'));
    if (!this.views.sheetOpen(piece)) {
      throw new AgentToolError('not_allowed', `This seat may not move ${this.views.nameOf(piece)}.`);
    }
    if (typeof args['facing'] === 'number') piece.rotate = ((args['facing'] % 360) + 360) % 360;
    if (typeof args['lying'] === 'boolean') piece.roll = args['lying'] ? 90 : 0;
    piece.update();
    return { piece: this.views.nameOf(piece), facing: piece.rotate, lying: piece.roll !== 0 };
  }

  private placeMasks(args: Readonly<Record<string, unknown>>): unknown {
    const table = this.tableOf(args);
    const grid = table.gridSize || this.tabletop.gridSize();
    const col = Math.floor(numberArg(args, 'col', 1));
    const row = Math.floor(numberArg(args, 'row', 1));
    const width = Math.floor(numberArg(args, 'width', 1));
    const height = Math.floor(numberArg(args, 'height', 1));
    const size = Math.max(1, Math.floor(numberArg(args, 'size', 1)));
    const across = Math.ceil(width / size);
    const down = Math.ceil(height / size);
    if (across * down > MAX_MASKS) {
      throw new AgentToolError(
        'invalid_input',
        `That makes ${across * down} masks; lay at most ${MAX_MASKS} at once, or make each one larger with size.`
      );
    }
    const name = textArg(args, 'name').trim() || this.t('feature.tabletop.action.defaultMaskName');
    const colour = textArg(args, 'colour').trim();
    const opacity = Math.floor(numberArg(args, 'opacity', 100));
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const w = Math.min(size, width - x * size);
        const h = Math.min(size, height - y * size);
        const mask = GameTableMask.create(`${name} ${col + x * size}-${row + y * size}`, w, h, opacity);
        mask.location.x = (col - 1 + x * size) * grid;
        mask.location.y = (row - 1 + y * size) * grid;
        if (colour) mask.paintColor(colour);
        table.appendChild(mask);
      }
    }
    return { masks: across * down, across, down };
  }

  private removeMasks(args: Readonly<Record<string, unknown>>): unknown {
    const table = this.tableOf(args);
    const grid = table.gridSize || this.tabletop.gridSize();
    const prefix = textArg(args, 'name').trim();
    const hasArea = typeof args['col'] === 'number' && typeof args['row'] === 'number';
    if (!hasArea && !prefix) throw new AgentToolError('invalid_input', 'Give an area of squares, a name, or both.');
    const left = (numberArg(args, 'col', 1) - 1) * grid;
    const top = (numberArg(args, 'row', 1) - 1) * grid;
    const right = left + numberArg(args, 'width', 1) * grid;
    const bottom = top + numberArg(args, 'height', 1) * grid;
    const masks = table.masks.filter((mask) => {
      if (prefix && !mask.name.startsWith(prefix)) return false;
      if (!hasArea) return true;
      const x = mask.location.x;
      const y = mask.location.y;
      return x >= left && y >= top && x + mask.width * grid <= right && y + mask.height * grid <= bottom;
    });
    for (const mask of masks) mask.destroy();
    return { removed: masks.length };
  }
}
