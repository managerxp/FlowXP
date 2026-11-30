import { router } from 'expo-router';
import { repeatGuard } from './tapGuard.ts';

/* Every screen opens through `router.push`, so the double-tap guard sits here once. app/_layout.tsx imports this file before any screen draws. */
const repeated = repeatGuard();
const push = router.push;
router.push = (href, options) => { if (!repeated(JSON.stringify(href))) push(href, options); };

/** Go back, or to the start when there is nothing behind this screen (the app was opened on it, or it replaced another). */
export const goBack = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
