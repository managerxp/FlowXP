/* The beep and the buzz when a barcode is read, as chosen under Settings > Hardware > Barcode scanner. */
import { Vibration } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { kvGet, kvSet } from './local.ts';

export type FeedbackPrefs = { sound: boolean; vibrate: boolean };
let prefs: FeedbackPrefs = { sound: true, vibrate: true };
let loaded: Promise<void> | null = null;
const load = () => (loaded ??= kvGet('scan_feedback').then((v) => { const raw = JSON.parse(v || '{}') as Partial<FeedbackPrefs>; prefs = { sound: raw.sound !== false, vibrate: raw.vibrate !== false }; }).catch(() => {}));

export const readFeedback = async (): Promise<FeedbackPrefs> => { await load(); return prefs; };
export const saveFeedback = async (next: FeedbackPrefs): Promise<void> => { await load(); prefs = next; await kvSet('scan_feedback', JSON.stringify(next)).catch(() => {}); };

/* The sound player is made once and kept. expo-audio has native code: an app installed before it was added has none, and then the buzz still works.
   Asked first, so such an app is not sent into an error, and the scanner page can say why it is silent. */
export const soundAvailable = (): boolean => requireOptionalNativeModule('ExpoAudio') != null;
let player: { play: () => void; seekTo: (s: number) => Promise<void> } | null | undefined;
const beep = async () => {
  if (!soundAvailable()) return;
  if (player === undefined) {
    try { const { createAudioPlayer } = await import('expo-audio'); player = createAudioPlayer(require('../../assets/beep.wav')); } catch { player = null; }
  }
  if (!player) return;
  try { await player.seekTo(0); player.play(); } catch { /* no sound is not worth stopping a sale for */ }
};

export const playBeep = (): void => { void beep(); };
/* Long enough to be felt: at 60 ms many phone motors barely start. */
export const buzz = (): void => Vibration.vibrate(180);
export const scanFeedback = (): void => { void load().then(() => { if (prefs.vibrate) buzz(); if (prefs.sound) void beep(); }); };
