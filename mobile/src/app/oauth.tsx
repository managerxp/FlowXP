import { useEffect } from 'react';
import { router } from 'expo-router';
import { Splash } from '../lib/Splash.tsx';

/* Google sign-in comes back as flowxp://oauth?... . The sign-in screen that opened the browser reads that address itself, but
   Android also hands it to the router, which showed "Unmatched Route". This only steps back to the screen underneath. */
export default function OAuthReturn() {
  useEffect(() => { if (router.canGoBack()) router.back(); else router.replace('/login'); }, []);
  return <Splash />;
}
