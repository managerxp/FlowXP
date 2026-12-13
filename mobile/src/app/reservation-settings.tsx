import { useEffect, useState } from 'react';
import { tick } from '../lib/haptic';
import { ScrollView, Share, Text, View } from 'react-native';
import { Switch } from '../lib/motion.tsx';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { allowed } from '../lib/access.ts';
import { goBack } from '../lib/nav.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Chips, Empty, ErrorText, Failed, Loading, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';
import { CopyButton } from '../lib/fx.tsx';

/* Online reservations: the page guests book a table from. Switch it on, choose the address, hours, how long a table is held, and an optional offer. */

type Saved = { enabled: boolean; slug: string | null; suggested_slug: string; notice: string | null; open_time: string; close_time: string; slot_min: number; stay_min: number; max_party: number; max_advance_days: number; offer_pct: number | null; offer_text: string | null; services: string[]; extras: string[] };
const SLOTS = [15, 30, 45, 60, 90, 120];
const STAYS = [45, 60, 90, 120, 150, 180];
const SITE = 'https://flowxp.in';
const why = (e: unknown) => (e instanceof Error ? t(e.message) : t('Could not save. Check the connection and try again.'));
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => <View style={{ gap: 4 }}><Text style={{ color: color.soft, fontSize: 13 }}>{t(label)}</Text>{children}{hint ? <Soft>{t(hint)}</Soft> : null}</View>;
const hhmm = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const digits = (v: string) => v.replace(/\D/g, '');

export default function ReservationSettings() {
  const session = useSession();
  const ok = allowed(currentBusiness(session), 'settings');
  const d = useLoad<Saved>(`res-online:${session.businessId}`, () => api.get<Saved>('/reservations/online-settings'), ok);
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [on, setOn] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState('');
  const fill = (x: Saved) => {
    setSaved(x); setOn(x.enabled);
    setF({ slug: x.slug || x.suggested_slug || '', notice: x.notice ?? '', open_time: x.open_time?.slice(0, 5) ?? '', close_time: x.close_time?.slice(0, 5) ?? '', slot_min: String(x.slot_min), stay_min: String(x.stay_min), max_party: String(x.max_party), max_advance_days: String(x.max_advance_days), offer_pct: x.offer_pct == null ? '' : String(x.offer_pct), offer_text: x.offer_text ?? '' });
  };
  useEffect(() => { if (d.data) fill(d.data); }, [d.data]);
  const set = (k: string) => (v: string) => setF((x) => ({ ...(x as Record<string, string>), [k]: v }));
  const save = async () => {
    if (!f) return;
    if (!hhmm(f.open_time) || !hhmm(f.close_time)) { setProblem(t('Times are written like 18:30')); return; }
    setBusy(true); setProblem('');
    try {
      const out = (await api.call<Saved>('/reservations/online-settings', { method: 'PUT', body: { enabled: on, slug: f.slug.trim(), notice: f.notice.trim(), open_time: f.open_time, close_time: f.close_time, slot_min: Number(f.slot_min), stay_min: Number(f.stay_min), max_party: Number(f.max_party), max_advance_days: Number(f.max_advance_days), offer_pct: f.offer_pct === '' ? null : Number(f.offer_pct), offer_text: f.offer_text.trim(), services: saved?.services ?? [], extras: saved?.extras ?? [] } })).data;
      fill(out);
    } catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  const link = saved?.enabled && saved.slug ? `${SITE}/reserve/${saved.slug}` : '';
  return (
    <SafeAreaView style={s.screen}>
      <Page max={640}>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Online reservations</Title><Soft>A page guests use to book a table themselves</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        {!ok ? <Empty>You do not have access to these settings.</Empty> : (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {d.busy && !f ? <Loading /> : null}
            {d.error && !f ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
            {f ? (
              <>
                <View style={[s.card, { gap: 12 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Text style={{ flex: 1, color: color.ink, fontWeight: '600' }}>{t('Let guests book online')}</Text><Switch value={on} onValueChange={(v) => { setOn(v); }} accessibilityLabel={t('Let guests book online')} /></View>
                  <Field label="Your reservation address" hint="Made from your name, change it if you like. It becomes part of the link."><TextInput accessibilityLabel={t('Your reservation address')} style={s.input} value={f.slug} onChangeText={(v) => set('slug')(v.toLowerCase().replace(/[^a-z0-9-]/g, ''))} maxLength={40} autoCapitalize="none" /></Field>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}><Field label="First table"><TextInput style={s.input} value={f.open_time} onChangeText={set('open_time')} placeholder="12:00" maxLength={5} /></Field></View>
                    <View style={{ flex: 1 }}><Field label="Last table"><TextInput style={s.input} value={f.close_time} onChangeText={set('close_time')} placeholder="22:00" maxLength={5} /></Field></View>
                  </View>
                  <Field label="A time every (minutes)"><Chips items={SLOTS.map((n) => ({ id: String(n), label: String(n) }))} value={f.slot_min} onChange={set('slot_min')} /></Field>
                  <Field label="Table held for (minutes)"><Chips items={STAYS.map((n) => ({ id: String(n), label: String(n) }))} value={f.stay_min} onChange={set('stay_min')} /></Field>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}><Field label="Largest group online"><TextInput accessibilityLabel={t('Largest group online')} style={s.input} value={f.max_party} onChangeText={(v) => set('max_party')(digits(v))} keyboardType="number-pad" maxLength={3} /></Field></View>
                    <View style={{ flex: 1 }}><Field label="How many days ahead"><TextInput accessibilityLabel={t('How many days ahead')} style={s.input} value={f.max_advance_days} onChangeText={(v) => set('max_advance_days')(digits(v))} keyboardType="number-pad" maxLength={3} /></Field></View>
                  </View>
                  <Field label="Offer %" hint="Leave empty for no offer"><TextInput accessibilityLabel={t('Offer %')} style={s.input} value={f.offer_pct} onChangeText={(v) => set('offer_pct')(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" maxLength={5} /></Field>
                  <Field label="Offer wording" hint="Shown on the page, e.g. 10% off for online bookings"><TextInput accessibilityLabel={t('Offer wording')} style={s.input} value={f.offer_text} onChangeText={set('offer_text')} maxLength={120} /></Field>
                  <Field label="Message at the top of the page" hint="Optional: dress code, parking, a festive notice."><TextInput accessibilityLabel={t('Message at the top of the page')} style={s.input} value={f.notice} onChangeText={set('notice')} maxLength={300} /></Field>
                </View>
                <ErrorText>{problem}</ErrorText>
                <Button title="Save" onPress={() => { void save(); }} busy={busy} />
                {link ? (
                  <View style={[s.card, { gap: 8 }]}>
                    <Text style={{ color: color.ink, fontWeight: '600' }}>{t('Share this link with guests')}</Text>
                    <Text selectable style={{ color: color.brand }}>{link}</Text>
                    <Button title="Share link" kind="quiet" onPress={() => { void Share.share({ message: link }); }} />
                    <CopyButton text={link} title="Copy link" />
                  </View>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        )}
      </Page>
    </SafeAreaView>
  );
}
