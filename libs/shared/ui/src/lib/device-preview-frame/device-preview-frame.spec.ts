import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PreviewDevice } from '@ops/shared/domain';
import { UiDevicePreviewFrameComponent, computeFrameScale } from './device-preview-frame';

@Component({
  imports: [UiDevicePreviewFrameComponent],
  template: `<ops-device-preview-frame [device]="device()"><p>content</p><img class="probe" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" /></ops-device-preview-frame>`,
})
class HostComponent {
  readonly device = signal<PreviewDevice>('SMART_TV');
}

type Callback = (entries: { contentRect: { width: number } }[]) => void;

describe('computeFrameScale', () => {
  it.each([
    [1920, 960, 0.5],
    [1440, 1440, 1],
    [1440, 2000, 1],
    [390, 300, 300 / 390],
    [1920, 0, 1],
    [1920, -5, 1],
    [0, 500, 1],
  ])('frame %s in %s px -> %s', (frame, available, expected) => {
    expect(computeFrameScale(frame, available)).toBeCloseTo(expected);
  });
});

describe('UiDevicePreviewFrameComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let callback: Callback | undefined;
  const disconnect = jest.fn();
  const original = globalThis.ResizeObserver;

  beforeEach(() => {
    callback = undefined;
    disconnect.mockReset();
    globalThis.ResizeObserver = class {
      constructor(cb: Callback) {
        callback = cb;
      }
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = disconnect;
    } as unknown as typeof ResizeObserver;
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    globalThis.ResizeObserver = original;
  });

  const viewport = () => (fixture.nativeElement as HTMLElement).querySelector('.viewport') as HTMLElement;
  const stage = () => (fixture.nativeElement as HTMLElement).querySelector('.stage') as HTMLElement;
  const resize = async (width: number) => {
    callback?.([{ contentRect: { width } }]);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  it('uses the logical size of each device and projects content', async () => {
    expect(viewport().style.width).toBe('1920px');
    expect(viewport().style.height).toBe('1080px');
    expect(viewport().textContent).toContain('content');
    fixture.componentInstance.device.set('MOBILE_APP');
    fixture.detectChanges();
    expect(viewport().style.width).toBe('390px');
    expect(viewport().style.height).toBe('844px');
    expect(viewport().dataset['device']).toBe('MOBILE_APP');
  });

  it('scales Smart TV down to the available width so it never overflows', async () => {
    await resize(960);
    expect(viewport().style.transform).toBe('scale(0.5)');
    expect(stage().style.width).toBe('960px');
    expect(stage().style.height).toBe('540px');
  });

  it('recomputes on resize and switches device against the same width', async () => {
    await resize(720);
    fixture.componentInstance.device.set('WEB_DESKTOP');
    fixture.detectChanges();
    expect(viewport().style.transform).toBe('scale(0.5)');
    await resize(2000);
    expect(viewport().style.transform).toBe('scale(1)');
    expect(stage().style.width).toBe('1440px');
  });

  it('never upscales the mobile frame', async () => {
    fixture.componentInstance.device.set('MOBILE_APP');
    await resize(1200);
    expect(viewport().style.transform).toBe('scale(1)');
  });

  it('keeps projected images at full logical size inside the scaled, unclipped viewport', async () => {
    await resize(960);
    const probe = viewport().querySelector('.probe');
    expect(probe).not.toBeNull();
    expect(viewport().style.width).toBe('1920px'); // content lays out at 1920 and is only transformed down
  });

  it('disconnects the observer on destroy', () => {
    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });
});
