import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { transientSignal } from '@axe/application/ui/transient-signal';
import { PANEL_LAYOUT_TITLE_MAX, type PanelLayout } from '@axe/domain/ui/panel-layout';
import { panelLabelKey } from '@axe/domain/ui/room-panel';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { TranslocoModule } from '@jsverse/transloco';

/** What was last done, said for a while at the foot of the panel. */
type LayoutNotice = 'kept' | 'nothing' | 'offered' | 'refused' | 'imported' | 'unreadable';

/**
 * The master's layouts of the room's panels: the arrangement on the table kept under a name, and a
 * layout kept handed round the chat for the players to stand their panels so, or stood on this screen.
 * The layouts are kept in this browser, apart from any room.
 */
@Component({
  selector: 'panel-layout-panel',
  templateUrl: './panel-layout-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslocoModule],
  host: { class: 'block h-full' },
})
export class PanelLayoutPanelComponent {
  protected readonly layouts = inject(PanelLayoutService);
  private readonly macro = inject(CharacterMacroService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly titleMax = PANEL_LAYOUT_TITLE_MAX;
  /** The name the arrangement on the table is to be kept under. */
  protected readonly name = signal('');
  protected readonly notice = transientSignal<LayoutNotice | null>(null, 5000);

  /** The names of the panels a layout lays out, as the screen calls them. */
  protected namesOf(layout: PanelLayout): string {
    return layout.panels.map((entry) => this.t(panelLabelKey(entry.panel))).join('・');
  }

  protected keep(): void {
    const kept = this.layouts.keep(this.name());
    this.notice.show(kept ? 'kept' : 'nothing');
    if (kept) this.name.set('');
  }

  protected offer(layout: PanelLayout): void {
    const tab = this.macro.currentTab();
    this.notice.show(tab && this.layouts.offer(tab, layout) ? 'offered' : 'refused');
  }

  protected stand(layout: PanelLayout): void {
    this.layouts.apply(layout);
  }

  protected exportFile(layout: PanelLayout): void {
    this.layouts.exportFile(layout);
  }

  /** Keeps the layout of the file chosen, and lets the same file be chosen again. */
  protected async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const imported = this.layouts.importFile(await file.text());
    this.notice.show(imported ? 'imported' : 'unreadable');
  }

  protected forget(layout: PanelLayout): void {
    this.layouts.forget(layout.title);
  }
}
