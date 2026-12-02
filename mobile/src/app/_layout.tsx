import { useEffect, useRef } from 'react';
import { Appearance, Text, View, useColorScheme } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import '../lib/nav.ts';   // guards router.push against a quick double tap
import { useFonts } from 'expo-font';
import { restoreSession, useSession } from '../lib/session.ts';
import { OfflineBar } from '../lib/OfflineBar.tsx';
import { HelpButton } from '../lib/HelpButton.tsx';
import { Logo } from '../lib/Logo.tsx';
import { AppLockGate } from '../lib/AppLock.tsx';
import { flushBugReports } from '../lib/bugsend.ts';
import { installAlerts, syncAlerts } from '../lib/push.ts';
import { installCrashReporting, reportError } from '../lib/crash.ts';
import { installLocation } from '../lib/locate.ts';
import { Button, color, rebuildStyles } from '../lib/ui.tsx';
import { applyPalette } from '../lib/theme.ts';
import { loadDisplay, resolveTheme, useDisplay } from '../lib/display.ts';
import { kvGet, kvSet } from '../lib/local.ts';
import { loadLanguage } from '../lib/lang.tsx';
import { t, useLang } from '../lib/i18n.ts';

/* Expo Router shows this instead of a blank screen when a screen throws. The error is reported (technical facts only) and the cashier can
   go on: sales waiting on the phone are untouched, they live in the database, not on the screen. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => { void reportError(error, undefined, false); }, [error]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: color.bg }}>
      <Logo width={160} />
      <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '600', color: color.ink }}>Something went wrong</Text>
      <Text style={{ color: color.soft }}>Your bills are safe on this phone. Tap Try again. If it keeps happening, tell FlowXP: this problem has already been reported.</Text>
      <Button title="Try again" onPress={() => { void retry(); }} />
      <Button title="Report a problem" kind="quiet" onPress={() => router.push('/report')} />
    </View>
  );
}

/* The app always starts at index (which sends a signed-out person to sign in). Without this the first screen listed below would open first. */
export const unstable_settings = { initialRouteName: 'index' };

export default function Layout() {
  const lang = useLang();
  // this phone's display choices (Settings > Display): the theme is applied BEFORE the screens draw, and a change starts the stack again so every screen picks it up
  const display = useDisplay();
  const theme = resolveTheme(display.theme, useColorScheme());
  const applied = useRef('');
  if (applied.current !== theme) { applyPalette(theme); rebuildStyles(); applied.current = theme; }
  // Android's own parts (the grey hint inside an empty box, the keyboard, pop-ups) follow the app's theme, not the phone's: on a phone in dark mode the hints were unreadable on the light app
  useEffect(() => { Appearance.setColorScheme(display.theme === 'system' ? 'unspecified' : display.theme); }, [display.theme]);
  // Satoshi for headings and figures (see theme.ts). Its files are tiny; if they ever fail to load the app carries on with the phone's own font.
  const [fontsReady, fontError] = useFonts({
    'Satoshi-Regular': require('../../assets/fonts/Satoshi-Regular.otf'),
    'Satoshi-Medium': require('../../assets/fonts/Satoshi-Medium.otf'),
    'Satoshi-Bold': require('../../assets/fonts/Satoshi-Bold.otf')
  });
  const { ready, token } = useSession();
  // once someone is signed in: keep this phone on the list for alerts, or ask once
  useEffect(() => { if (ready && token) { void syncAlerts(); void flushBugReports(); } }, [ready, token]);
  useEffect(() => { installCrashReporting(); installLocation(); installAlerts(); void loadLanguage(); void loadDisplay({ get: kvGet, set: kvSet }); void restoreSession(); }, []);
  if (!fontsReady && !fontError) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <OfflineBar />
      {/* a new language re-draws every screen: the key makes the whole stack start again, so nothing keeps the old words */}
      <Stack key={`${lang}-${theme}-${display.date}-${display.decimals}`} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg }, animation: 'slide_from_right', animationDuration: 240 }}>
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="scan" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="options" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
      <HelpButton />
      <AppLockGate />
    </GestureHandlerRootView>
  );
}
