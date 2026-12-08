import { ToastStore, DEFAULT_TOAST_MS } from './toast.store';

describe('ToastStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('starts empty and adds toasts with a kind', () => {
    const store = new ToastStore();
    expect(store.toasts()).toEqual([]);
    store.show('Heads up', 'warning');
    expect(store.toasts()).toEqual([{ id: 1, kind: 'warning', message: 'Heads up' }]);
  });

  it('defaults to info', () => {
    const store = new ToastStore();
    store.show('Hello');
    expect(store.toasts()[0].kind).toBe('info');
  });

  it('auto-dismisses after the default time', () => {
    const store = new ToastStore();
    store.show('Bye');
    jest.advanceTimersByTime(DEFAULT_TOAST_MS - 1);
    expect(store.toasts()).toHaveLength(1);
    jest.advanceTimersByTime(1);
    expect(store.toasts()).toHaveLength(0);
  });

  it('keeps a toast with ttl 0 until dismissed', () => {
    const store = new ToastStore();
    const id = store.show('Sticky', 'error', 0);
    jest.advanceTimersByTime(60_000);
    expect(store.toasts()).toHaveLength(1);
    store.dismiss(id);
    expect(store.toasts()).toHaveLength(0);
  });

  it('does not stack an identical visible message', () => {
    const store = new ToastStore();
    const a = store.show('Same', 'warning');
    const b = store.show('Same', 'warning');
    expect(a).toBe(b);
    expect(store.toasts()).toHaveLength(1);
    expect(store.show('Same', 'error')).not.toBe(a);
  });

  it('allows the message again after it was dismissed', () => {
    const store = new ToastStore();
    store.dismiss(store.show('Again'));
    store.show('Again');
    expect(store.toasts()).toHaveLength(1);
  });

  it('ignores dismissing an unknown id', () => {
    const store = new ToastStore();
    store.show('Keep');
    store.dismiss(999);
    expect(store.toasts()).toHaveLength(1);
  });
});
