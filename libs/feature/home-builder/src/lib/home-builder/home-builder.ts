import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HomeLayoutStore } from '@ops/shared/data-access';
import { DEVICE_FRAMES, PREVIEW_DEVICES, PreviewDevice } from '@ops/shared/domain';
import { UiDevicePreviewFrameComponent, UiHomePreviewComponent } from '@ops/shared/ui';
import { SectionConfigPanel } from './section-config-panel';
import { SectionSidebar } from './section-sidebar';

@Component({
  selector: 'ops-home-builder',
  imports: [SectionSidebar, SectionConfigPanel, UiDevicePreviewFrameComponent, UiHomePreviewComponent],
  templateUrl: './home-builder.html',
  styleUrl: './home-builder.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeBuilder {
  protected readonly store = inject(HomeLayoutStore);

  protected readonly devices = PREVIEW_DEVICES;
  protected readonly frames = DEVICE_FRAMES;
  protected readonly notice = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  protected setDevice(device: PreviewDevice): void {
    this.store.setDevice(device);
  }

  protected setLive(): void {
    try {
      this.store.setLive();
      this.notice.set({ kind: 'ok', text: 'Home layout is now live.' });
    } catch (e: unknown) {
      this.notice.set({ kind: 'error', text: e instanceof Error ? e.message : 'Could not set the layout live' });
    }
  }

  protected acknowledge(): void {
    this.store.acknowledgeWarnings();
  }
}
