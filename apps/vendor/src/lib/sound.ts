import { useSyncExternalStore } from 'react';

/** 'off': service has not started. 'blocked': the browser is keeping the page silent until someone taps it. */
export type SoundState = 'off' | 'on' | 'blocked';

let ctx: AudioContext | null = null;
let state: SoundState = 'off';
const listeners = new Set<() => void>();

function refresh() {
  const next: SoundState = !ctx ? (state === 'off' ? 'off' : 'blocked') : ctx.state === 'running' ? 'on' : 'blocked';
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}

export const useSoundState = (): SoundState =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state
  );

// Browsers only allow audio after a tap. Called on Start service, and on any tap while the sound is blocked
// (after a reload, or when the tablet put the page to sleep).
export function unlockAudio(): void {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (state === 'off') {
    state = 'blocked';
    listeners.forEach((l) => l());
  }
  if (!Ctx) return;
  try {
    if (!ctx || ctx.state === 'closed') {
      ctx = new Ctx();
      ctx.onstatechange = refresh;
    }
    void ctx.resume().then(refresh, refresh);
  } catch (err) {
    console.warn('Sound could not start', err);
  }
  refresh();
}

type Note = [frequency: number, offset: number];

function play(notes: Note[], loudness = 0.5): boolean {
  if (!ctx || ctx.state !== 'running') {
    refresh();
    return false;
  }
  try {
    ring(ctx, notes, loudness);
    return true;
  } catch (err) {
    // A tablet with a broken audio engine must still show the order: this runs inside the board's effect.
    console.warn('Sound failed', err);
    return false;
  }
}

const CHIME: Note[] = [[880, 0], [1175, 0.16], [880, 0.32]];
const URGENT: Note[] = [[988, 0], [1319, 0.13], [988, 0.26], [1319, 0.39], [988, 0.52], [1319, 0.65]];

/** Three bright notes; twice as many and louder once an order has waited a minute. */
export const playNewOrderChime = (waitedMin = 0): boolean => play(waitedMin >= 1 ? URGENT : CHIME, waitedMin >= 2 ? 0.95 : waitedMin >= 1 ? 0.75 : 0.5);

/** The real order sound, for checking the volume before the rush. False: no sound came out. */
export const playTestSound = (): boolean => play(CHIME);

/** Two low, falling notes: the screen has lost the internet. Different enough to never be taken for an order. */
export const playOfflineWarning = (): boolean => play([[440, 0], [294, 0.22]]);

function ring(audio: AudioContext, notes: Note[], loudness: number): void {
  const start = audio.currentTime;
  for (const [frequency, offset] of notes) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    osc.connect(gain);
    gain.connect(audio.destination);
    const t = start + offset;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(loudness, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}
