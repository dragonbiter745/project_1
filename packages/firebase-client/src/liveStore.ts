import { emptyState, type FoodCourtDataState } from './state';

export type LiveStatus = 'connecting' | 'live' | 'offline' | 'error';

/**
 * Same interface as the old local store (getState / subscribe), filled from Firestore. Apps keep
 * their selectors; writes go through ./ops (callables and rule-checked documents), never here.
 */
export class LiveStore {
  private state: FoodCourtDataState = emptyState();
  private listeners = new Set<(s: FoodCourtDataState) => void>();
  private statusListeners = new Set<(s: LiveStatus) => void>();
  private status: LiveStatus = 'connecting';
  private linkLost = false;
  private loaded = new Set<string>();
  private pending = false;

  getState = (): FoodCourtDataState => this.state;

  subscribe = (listener: (s: FoodCourtDataState) => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Applies a change and notifies once per microtask, so a burst of snapshots renders once. */
  patch(change: (draft: FoodCourtDataState) => void) {
    change(this.state);
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      for (const l of this.listeners) l(this.state);
    });
  }

  markLoaded(key: string) {
    this.loaded.add(key);
    this.setStatus('live');
  }

  isLoaded(key: string) {
    return this.loaded.has(key);
  }

  getStatus = (): LiveStatus => (this.linkLost ? 'offline' : this.status);

  /**
   * Firestore listeners raise no error when the network drops, they just go quiet. While the link is known to
   * be lost the status stays offline, even if a local write makes a listener fire.
   */
  setLinkLost(lost: boolean) {
    const before = this.getStatus();
    this.linkLost = lost;
    this.announce(before);
  }

  private announce(before: LiveStatus) {
    const now = this.getStatus();
    if (now !== before) for (const l of this.statusListeners) l(now);
  }

  setStatus(s: LiveStatus) {
    const before = this.getStatus();
    this.status = s;
    this.announce(before);
  }

  subscribeStatus = (listener: (s: LiveStatus) => void) => {
    this.statusListeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.statusListeners.delete(listener);
    };
  };
}

export const liveStore = new LiveStore();
