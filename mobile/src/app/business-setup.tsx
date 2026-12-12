import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { api, loadMe, useSession } from '../lib/session.ts';
import { kvSet } from '../lib/local.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Field, Multi, Row } from '../lib/formKit.tsx';
import { PlaceSearch, type Place } from '../lib/PlaceSearch.tsx';
import LogoSetting from '../lib/LogoSetting.tsx';
import { stateFromGstin, stateSuggestions } from '../lib/bizSettings.ts';
import { withinMs } from '../lib/spot.ts';
import { SETUP_STEPS, formOf, resumeAt, setupBody, skipKey, type Coords, type SetupForm, type SetupRecord } from '../lib/setup.ts';
import { CURRENCY_LIST } from '../lib/currency.ts';
import { Button, Chips, ErrorText, Failed, Loading, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';
import { PhoneField } from '../lib/PhoneField.tsx';


const QUARTERS = [['January', 'February', 'March'], ['April', 'May', 'June'], ['July', 'August', 'September'], ['October', 'November', 'December']];

/* The website's setup wizard on the phone: four steps, each skippable, each saved as it goes. */
export default function BusinessSetup() {
  const session = useSession();
  const [form, setForm] = useState<SetupForm | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [coords, setCoords] = useState<Coords>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [moreMoney, setMoreMoney] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    api.get<SetupRecord>('/businesses/current').then((r) => {
      setForm(formOf(r));
      setLogo(r.receipt_settings?.logo_url ?? null);
      if (r.latitude != null && r.longitude != null) setCoords({ lat: Number(r.latitude), lon: Number(r.longitude) });
      setIndex(resumeAt(r.onboarding_step));
    }).catch((e: Error) => setError(e.message || t('Could not load.')));
  };
  useEffect(load, [session.businessId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const skip = async () => { if (session.businessId != null) await kvSet(skipKey(session.businessId), '1'); router.replace('/'); };
  if (!form) return <SafeAreaView style={s.screen}>{error ? <><Failed message={error} onRetry={load} /><Button title="Skip setup" kind="quiet" onPress={() => { void skip(); }} /></> : <Loading />}</SafeAreaView>;

  const set = <K extends keyof SetupForm>(k: K, v: SetupForm[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const step = SETUP_STEPS[index];
  const last = index === SETUP_STEPS.length - 1;

  const locate = async () => {
    setNote(''); setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) { setNote(t('Location access was blocked. Allow it in the phone settings, or type the address.')); return; }
      const now = await withinMs(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 10000);
      if (!now) { setNote(t('Could not get your location. Type the address instead.')); return; }
      const { latitude, longitude } = now.coords;
      setCoords({ lat: Number(latitude.toFixed(6)), lon: Number(longitude.toFixed(6)) });
      // the phone's own address lookup; a miss still keeps the pin
      const [p] = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
      if (p) setForm((f) => (f ? { ...f, address: [p.name, p.street, p.district].filter((x, i, all) => x && all.indexOf(x) === i).join(', ') || f.address, city: p.city || p.subregion || f.city, state: p.region || f.state, postal_code: p.postalCode || f.postal_code, country: p.country || f.country } : f));
      setNote(t('Location saved. Check the address below.'));
    } catch { setNote(t('Could not get your location. Type the address instead.')); } finally { setLocating(false); }
  };

  const pickPlace = (p: Place) => {
    setCoords({ lat: Number(p.lat.toFixed(6)), lon: Number(p.lon.toFixed(6)) });
    setForm((f) => (f ? { ...f, address: p.formatted || f.address, city: p.city || f.city, state: p.state || f.state, postal_code: p.postal_code || f.postal_code } : f));
  };

  const save = async () => {
    setBusy(true); setError('');
    try {
      await api.call('/businesses/current', { method: 'PATCH', body: setupBody(index, form, coords) });
      if (!last) { setIndex(index + 1); return; }
      await loadMe().catch(() => {});
      await skip();   // finished: not offered again even if the refresh could not run
    } catch (e) { setError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); } finally { setBusy(false); }
  };

  const box = (label: string, k: 'address' | 'city' | 'state' | 'postal_code' | 'country' | 'phone' | 'email' | 'gstin' | 'invoice_prefix', props: object = {}, hint?: string) => (
    <Field label={label} hint={hint}>
      <TextInput style={s.input} value={form[k]} onChangeText={(v) => set(k, k === 'gstin' || k === 'invoice_prefix' ? v.toUpperCase() : v)} accessibilityLabel={t(label)} {...props} />
    </Field>
  );
  const prefix = form.invoice_prefix || 'INV';

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Page max={560}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>{SETUP_STEPS.map((x, i) => <View key={x.step} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= index ? color.brand : color.line }} />)}</View>
              <Text style={{ color: color.brand, fontWeight: '600' }}>{t('Step {n} of {total}', { n: index + 1, total: SETUP_STEPS.length })}</Text>
              <Title>{step.title}</Title>
              <Soft>{step.lead}</Soft>
            </View>

            {index === 0 ? (
              <View style={{ gap: 12 }}>
                <PlaceSearch near={coords} onPick={pickPlace} />
                <Button title="Use current location" kind="quiet" onPress={() => { void locate(); }} busy={locating} />
                {note ? <Soft>{note}</Soft> : null}
                {coords ? <Button title="Check on the map" kind="quiet" onPress={() => { void Linking.openURL(`https://www.google.com/maps?q=${coords.lat},${coords.lon}`); }} /> : null}
                {box('Address', 'address')}
                {box('City', 'city')}
                {box('State', 'state')}
                {form.country === 'India' ? stateSuggestions(form.state).map((name) => (
                  <Pressable key={name} accessibilityRole="button" onPress={() => set('state', name)} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: color.brand, fontWeight: '600' }}>{name}</Text></Pressable>
                )) : null}
                {box('PIN code', 'postal_code', { keyboardType: 'number-pad' })}
                {box('Country', 'country')}
                <Field label="Phone"><PhoneField label="Phone" value={form.phone} onChange={(v) => set('phone', v)} /></Field>
                {box('Business email', 'email', { keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false }, 'Where customers reply to your invoices.')}
              </View>
            ) : null}

            {index === 1 ? <LogoSetting url={logo} onChange={setLogo} /> : null}

            {index === 2 ? (
              <View style={{ gap: 12 }}>
                <Row label="My business is registered for GST" value={form.gst_enabled} onChange={(v) => set('gst_enabled', v)} />
                {form.gst_enabled ? box('GSTIN', 'gstin', { maxLength: 15, autoCapitalize: 'characters', autoCorrect: false, onChangeText: (v: string) => { const g = v.toUpperCase(); set('gstin', g); const st = stateFromGstin(g); if (st && !form.state) set('state', st); } }, '15 characters, for example 36ABCDE1234F1Z5.') : null}
                <Field label="Currency" hint="Amounts and receipts use this sign. Change it only if you trade outside India."><View style={{ marginHorizontal: -16 }}><Chips items={(moreMoney || CURRENCY_LIST.slice(6).some((c) => c.code === form.currency) ? CURRENCY_LIST : CURRENCY_LIST.slice(0, 6)).map((c) => ({ id: c.code, label: `${c.symbol.trim()} ${c.code}` }))} value={form.currency} onChange={(v) => set('currency', v)} /></View><Button title={moreMoney ? 'Fewer currencies' : 'More currencies'} kind="quiet" onPress={() => setMoreMoney(!moreMoney)} /></Field>
                <Field label="Financial year starts">
                  <View style={{ gap: 8 }}>
                    {QUARTERS.map((q, qi) => <Multi key={q[0]} items={q.map((m, i) => ({ id: String(qi * 3 + i + 1), label: t(m) }))} values={[String(form.financial_year_start_month)]} onToggle={(id) => set('financial_year_start_month', Number(id))} />)}
                  </View>
                </Field>
              </View>
            ) : null}

            {index === 3 ? box('Invoice prefix', 'invoice_prefix', { maxLength: 12, autoCapitalize: 'characters', autoCorrect: false }) : null}
            {index === 3 ? <Soft>{t('Invoices will read {p}-0001, {p}-0002 and so on.', { p: prefix })}</Soft> : null}

            <ErrorText>{error}</ErrorText>
            <Button title={last ? 'Finish setup' : 'Save and continue'} onPress={() => { void save(); }} busy={busy} />
            <Button title={index === 0 ? 'Skip setup' : 'Back'} kind="quiet" onPress={() => { if (index === 0) void skip(); else { setError(''); setIndex(index - 1); } }} disabled={busy} />
          </ScrollView>
        </Page>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
