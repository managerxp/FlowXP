import * as Haptics from 'expo-haptics';

/* One quiet tap for a moment the person caused, always beside something visible (never the only sign). Phones without a vibration motor, and people who switched
   touch feedback off in the phone's settings, simply feel nothing; a failure is never shown. */
const quiet = (job: Promise<void>) => { job.catch(() => {}); };
/** Something snapped back or caught. */
export const light = () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
/** Money received, a bill made. */
export const success = () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
/** A switch flipped, or a pull to refresh: a real moment, felt once. */
export const tick = () => quiet(Haptics.selectionAsync());
/** Something was refused: felt once, beside the message that says why. */
export const fail = () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
