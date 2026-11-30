import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { goBack } from '../lib/nav.ts';
import { router } from 'expo-router';
import { setCaptured, useCaptured } from '../lib/capture.ts';
import { Ionicons } from '../lib/icons.tsx';
import { Page } from '../lib/responsive.tsx';
import { Row, Section, SwitchRow, cardStyle } from '../lib/hardwareUi.tsx';
import { buzz, playBeep, readFeedback, saveFeedback, scanFeedback, soundAvailable, type FeedbackPrefs } from '../lib/scanFeedback.ts';
import { verdictOf, type Verdict } from '../lib/scannerRules.ts';
import { t } from '../lib/i18n.ts';
import { api, currentBusiness, loadMe, useSession } from '../lib/session.ts';
import { hasFeature } from '../lib/access.ts';
import { Button, ErrorText, Soft, TextInput, Title, color, s } from '../lib/ui.tsx';

/* Settings > Hardware > Barcode scanner: the beep and the buzz, and a box to try a USB or Bluetooth scanner in before the first customer. */
export default function ScannerSetup() {
  const [prefs, setPrefs] = useState<FeedbackPrefs>({ sound: true, vibrate: true });
  const [text, setText] = useState('');
  const me = currentBusiness(useSession());
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState('');
  const join = async (share_barcode_names: boolean) => {
    if (joinBusy) return;
    setJoinBusy(true); setJoinError('');
    try { await api.call('/businesses/current', { method: 'PATCH', body: { share_barcode_names } }); await loadMe(); }
    catch (e) { setJoinError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); } finally { setJoinBusy(false); }
  };
  const [result, setResult] = useState<(Verdict & { code: string }) | null>(null);
  const started = useRef(0);
  const last = useRef(0);
  const quiet = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { void readFeedback().then(setPrefs); return () => { if (quiet.current) clearTimeout(quiet.current); }; }, []);
  const hasSound = soundAvailable();
  const captured = useCaptured();   // the code the camera test read
  useEffect(() => { if (captured) { setResult({ ok: true, message: 'The camera read this code.', code: captured }); setCaptured(null); } }, [captured]);
  const change = (patch: Partial<FeedbackPrefs>) => { const next = { ...prefs, ...patch }; setPrefs(next); void saveFeedback(next); };

  const finish = (code: string, enter: boolean) => {
    if (quiet.current) clearTimeout(quiet.current);
    const verdict = verdictOf({ code, enter, ms: last.current - started.current });
    setResult({ ...verdict, code }); setText(''); started.current = 0;
    if (verdict.ok) scanFeedback();
  };
  const typing = (value: string) => {
    const now = Date.now();
    if (!started.current) { started.current = now; setResult(null); }
    last.current = now; setText(value);
    if (quiet.current) clearTimeout(quiet.current);
    if (value) quiet.current = setTimeout(() => finish(value, false), 1500);   // nothing more for a moment and no Enter: say so
  };

  return (
    <SafeAreaView style={s.screen}>
      <Page max={640}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Back')} onPress={() => goBack()} style={{ width: 44, height: 44, justifyContent: 'center' }}><Ionicons name="chevron-back" size={26} color={color.ink} /></Pressable>
          <Title>Barcode scanner</Title>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {hasSound ? null : (
            <View accessibilityRole="alert" style={{ gap: 4, padding: 14, borderRadius: 16, backgroundColor: color.warnBg }}>
              <Text style={{ color: color.warn, fontWeight: '600', fontSize: 15 }}>{t('This installed app cannot play sound yet')}</Text>
              <Text style={{ color: color.ink }}>{t('Install the newest FlowXP app to hear the beep. Reloading is not enough.')}</Text>
            </View>
          )}
          <Section title="When a code is read">
            <SwitchRow icon="volume-high-outline" title="Beep" sub="A short sound for each code read" value={prefs.sound} onChange={(sound) => { change({ sound }); if (sound) playBeep(); }} />
            <SwitchRow icon="vibrate-outline" title="Vibrate" sub="A short buzz for each code read. Many tablets cannot vibrate." value={prefs.vibrate} onChange={(vibrate) => { change({ vibrate }); if (vibrate) buzz(); }} />
            <Row icon="volume-high-outline" title="Play the sound" onPress={playBeep} />
          </Section>

          {me?.role === 'OWNER' && hasFeature(me, 'shared_barcode_names') ? (
            <View style={{ gap: 8 }}>
              <Section title="Names for new barcodes">
                <SwitchRow icon="people-outline" title="Shared barcode list" sub="Join to get names other shops use for a new barcode. Yours help them too." value={Boolean(me.share_barcode_names)} onChange={(on) => { void join(on); }} />
              </Section>
              <Soft>{t('Only the barcode, product name, category and unit are shared. Never prices, stock or your shop’s name.')}</Soft>
              <ErrorText>{joinError}</ErrorText>
            </View>
          ) : null}

          <Button title="Test with the camera" onPress={() => { setResult(null); router.push({ pathname: '/scan', params: { capture: '1' } }); }} />

          <Section title="USB or Bluetooth scanner">
            <View style={{ padding: 14, gap: 8 }}>
              <Soft>{t('These scanners type like a keyboard, so there is nothing to pair inside FlowXP.')}</Soft>
              <Soft>{t("Bluetooth: pair it in the phone's Bluetooth settings (use its keyboard mode). USB: plug it in with an OTG cable.")}</Soft>
            </View>
          </Section>

          <View style={[cardStyle(), { padding: 16, gap: 10 }]}>
            <Text style={{ color: color.ink, fontSize: 17, fontWeight: '600' }}>{t('Test the scanner')}</Text>
            <Soft>{t('Only for a USB or Bluetooth scanner: tap the box, then scan with it.')}</Soft>
            {/* no on-screen keyboard: only the scanner types here */}
            <TextInput style={[s.input, { textAlign: 'center', fontSize: 18 }]} value={text} onChangeText={typing} onSubmitEditing={() => finish(text, true)} submitBehavior="submit" showSoftInputOnFocus={false} autoFocus autoCorrect={false} autoCapitalize="none" placeholder={t('Scan here')} accessibilityLabel={t('Scan here')} />
            {result ? (
              <View accessibilityLiveRegion="polite" style={{ gap: 6, padding: 14, borderRadius: 14, backgroundColor: result.ok ? color.okBg : color.warnBg }}>
                {result.code ? <Text selectable style={{ color: color.ink, fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{result.code}</Text> : null}
                <Text style={{ color: result.ok ? color.ok : color.warn, fontWeight: '600' }}>{t(result.message)}</Text>
              </View>
            ) : null}
            {result ? <Button title="Clear" kind="quiet" onPress={() => { setResult(null); setText(''); }} /> : null}
          </View>
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
