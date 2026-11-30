import {
  encodePanelLayout,
  PANEL_LAYOUT_PANELS_MAX,
  parsePanelLayout,
  placeAsFractions,
  placeOnScreen,
} from '@axe/domain/ui/panel-layout';

describe('panel layouts', () => {
  it('keeps a panel where it stands as fractions of the screen, and stands it again on another screen', () => {
    const fractions = placeAsFractions({ left: 200, top: 100, width: 400, height: 300 }, { width: 1000, height: 500 });
    expect(fractions).toEqual({ left: 0.2, top: 0.2, width: 0.4, height: 0.6 });

    expect(placeOnScreen(fractions, { width: 2000, height: 1000 })).toEqual({
      left: 400,
      top: 200,
      width: 800,
      height: 600,
    });
  });

  it('keeps a panel on a screen too small for where it was laid out', () => {
    const place = placeOnScreen({ left: 0.9, top: 0.9, width: 0.5, height: 0.5 }, { width: 800, height: 600 });
    expect(place.left + place.width).toBeLessThanOrEqual(800);
    expect(place.top + place.height).toBeLessThanOrEqual(600);
  });

  it('reads back what it wrote', () => {
    const layout = {
      title: '戦闘',
      panels: [
        { panel: 'chatWindow' as const, left: 0, top: 0.5, width: 0.4, height: 0.5 },
        { panel: 'inventory' as const, left: 0.6, top: 0, width: 0.4, height: 1 },
      ],
    };
    expect(parsePanelLayout(encodePanelLayout(layout))).toEqual(layout);
  });

  it('leaves out a panel it does not know, one given twice and one with no size, and refuses a layout of none', () => {
    const raw = JSON.stringify({
      title: 'x',
      panels: [
        { panel: 'chatWindow', left: 0, top: 0, width: 0.5, height: 0.5 },
        { panel: 'chatWindow', left: 0.5, top: 0, width: 0.5, height: 0.5 },
        { panel: 'noSuchPanel', left: 0, top: 0, width: 0.5, height: 0.5 },
        { panel: 'inventory', left: 0, top: 0, width: 0, height: 0.5 },
      ],
    });
    expect(parsePanelLayout(raw)?.panels.map((entry) => entry.panel)).toEqual(['chatWindow']);
    expect(parsePanelLayout(JSON.stringify({ title: 'x', panels: [] }))).toBeNull();
    expect(parsePanelLayout('not json')).toBeNull();
    expect(parsePanelLayout(null)).toBeNull();
  });

  it('lays out no more panels than a screen has room for', () => {
    const names = ['chatWindow', 'peerMenu', 'tableSetting', 'roomSettings', 'inventory', 'objectList'];
    const many = Array.from({ length: PANEL_LAYOUT_PANELS_MAX + 4 }, (_, i) => ({
      panel: names[i % names.length],
      left: 0,
      top: 0,
      width: 0.2,
      height: 0.2,
    }));
    const read = parsePanelLayout(JSON.stringify({ title: '', panels: many }));
    expect(read!.panels.length).toBeLessThanOrEqual(PANEL_LAYOUT_PANELS_MAX);
  });
});
