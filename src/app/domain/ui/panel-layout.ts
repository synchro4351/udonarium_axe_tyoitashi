import { ROOM_PANELS, type RoomPanelName } from '@axe/domain/ui/room-panel';

/** The longest title a layout carries. */
export const PANEL_LAYOUT_TITLE_MAX = 60;

/** The most panels a layout lays out, which no screen has room for more of. */
export const PANEL_LAYOUT_PANELS_MAX = 16;

/**
 * Where one of the room's panels stands in a layout, as fractions of the screen it was laid out on:
 * 0 is the left or top edge and 1 the right or bottom one. Fractions rather than pixels, so a layout
 * made on one screen stands the same way on another of a different size.
 */
export interface PanelLayoutEntry {
  panel: RoomPanelName;
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * An arrangement of the room's panels, which panels are open and where, for the master to hand round
 * the room: a player who takes it has the same panels where the master put them, rather than being
 * told where to find each. The panels are listed bottom first, the last standing over the rest.
 */
export interface PanelLayout {
  title: string;
  panels: PanelLayoutEntry[];
}

/** A panel's place and size in pixels, on a screen of the size given. */
export interface PanelPlace {
  left: number;
  top: number;
  width: number;
  height: number;
}

const fraction = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/** A panel's place in pixels as fractions of the screen it stands on. */
export function placeAsFractions(
  place: PanelPlace,
  screen: { width: number; height: number }
): Omit<PanelLayoutEntry, 'panel'> {
  const width = Math.max(1, screen.width);
  const height = Math.max(1, screen.height);
  return {
    left: fraction(place.left / width),
    top: fraction(place.top / height),
    width: fraction(place.width / width),
    height: fraction(place.height / height),
  };
}

/**
 * A layout's place for a panel in pixels on a screen of the size given, kept on the screen: a panel
 * laid out wider than the screen is narrowed, and one that would stand past an edge is drawn back.
 */
export function placeOnScreen(
  entry: Omit<PanelLayoutEntry, 'panel'>,
  screen: { width: number; height: number }
): PanelPlace {
  const width = Math.round(Math.min(screen.width, fraction(entry.width) * screen.width));
  const height = Math.round(Math.min(screen.height, fraction(entry.height) * screen.height));
  const left = Math.round(Math.min(Math.max(0, screen.width - width), fraction(entry.left) * screen.width));
  const top = Math.round(Math.min(Math.max(0, screen.height - height), fraction(entry.top) * screen.height));
  return { left, top, width, height };
}

/** Writes a layout as the JSON string a chat line or the browser keeps, the reverse of `parsePanelLayout`. */
export function encodePanelLayout(layout: PanelLayout): string {
  return JSON.stringify({
    title: layout.title.trim().slice(0, PANEL_LAYOUT_TITLE_MAX),
    panels: layout.panels.slice(0, PANEL_LAYOUT_PANELS_MAX).map((entry) => ({
      panel: entry.panel,
      left: fraction(entry.left),
      top: fraction(entry.top),
      width: fraction(entry.width),
      height: fraction(entry.height),
    })),
  });
}

/**
 * Reads a layout back. Null for anything that lays out no panel this version has; a panel it does not
 * know, or one given twice, is left out, so a layout made by a newer version still lays out the rest.
 */
export function parsePanelLayout(raw: unknown): PanelLayout | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const held = parsed as Record<string, unknown>;
  if (!Array.isArray(held['panels'])) return null;

  const known = new Set<string>(ROOM_PANELS);
  const taken = new Set<string>();
  const panels: PanelLayoutEntry[] = [];
  for (const one of held['panels'] as unknown[]) {
    if (panels.length >= PANEL_LAYOUT_PANELS_MAX) break;
    const record = (one ?? {}) as Record<string, unknown>;
    const name = record['panel'];
    if (typeof name !== 'string' || !known.has(name) || taken.has(name)) continue;
    const numbers = ['left', 'top', 'width', 'height'].map((key) => Number(record[key]));
    if (numbers.some((value) => !Number.isFinite(value))) continue;
    const [left, top, width, height] = numbers.map(fraction);
    if (width <= 0 || height <= 0) continue;
    taken.add(name);
    panels.push({ panel: name as RoomPanelName, left, top, width, height });
  }
  if (panels.length < 1) return null;
  const title = typeof held['title'] === 'string' ? held['title'].trim().slice(0, PANEL_LAYOUT_TITLE_MAX) : '';
  return { title, panels };
}
