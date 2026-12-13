import { useEffect, useState } from 'react';
import { tick } from '../lib/haptic';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Switch } from '../lib/motion.tsx';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { allowed } from '../lib/access.ts';
import { goBack } from '../lib/nav.ts';
import { rupees } from '../lib/money.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Chips, Empty, ErrorText, Failed, Loading, SectionTitle, Soft, Stat, Title, color, s, TextInput } from '../lib/ui.tsx';
import { currencySymbol } from '../lib/currency.ts';

/* Rewards: what is waiting to be handed over, the rewards members can spend points on, and how many points the gym owes. */

type Redemption = { redemption_id: number; member_name: string; member_code: string; reward_name: string; points: number };
type Reward = { reward_id: number; name: string; description: string | null; points_cost: number; kind: 'ITEM' | 'FREE_DAYS' | 'DISCOUNT'; value: number; stock: number | null; is_active: boolean };
type Owed = { outstanding_points: number; members_with_points: number; liability_paise: number; expiring_in_30_days: number; earned: number; redeemed: number; expired: number };
const KINDS = [['ITEM', 'A gift'], ['FREE_DAYS', 'Free days'], ['DISCOUNT', 'A discount']] as const;
const why = (e: unknown) => (e instanceof Error ? t(e.message) : t('Could not save. Check the connection and try again.'));
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <View style={{ gap: 4 }}><Text style={{ color: color.soft, fontSize: 13 }}>{t(label)}</Text>{children}</View>;
const kindText = (r: Reward) => (r.kind === 'FREE_DAYS' ? t('{n} free days', { n: r.value }) : r.kind === 'DISCOUNT' ? t('{amount} off', { amount: `${currencySymbol()}${r.value}` }) : t('Gift'));
const n = (v: number) => v.toLocaleString('en-IN');

const Handover = ({ manage }: { manage: boolean }) => {
  const session = useSession();
  const d = useLoad<Redemption[]>(`gym-redeem:${session.businessId}`, () => api.get<Redemption[]>('/gym/redemptions?status=ISSUED'));
  const [problem, setProblem] = useState('');
  const act = async (r: Redemption, what: 'fulfil' | 'cancel') => { setProblem(''); try { await api.post(`/gym/redemptions/${r.redemption_id}/${what}`, {}); await d.refresh(); } catch (e) { setProblem(why(e)); } };
  const cancel = (r: Redemption) => Alert.alert(t('Cancel this reward?'), t('{name} gets their {n} points back.', { name: r.member_name, n: r.points }), [{ text: t('Keep it'), style: 'cancel' }, { text: t('Cancel it'), style: 'destructive', onPress: () => { void act(r, 'cancel'); } }]);
  return (
    <View style={{ gap: 12 }}>
      <ErrorText>{problem}</ErrorText>
      {d.busy && !d.data ? <Loading /> : null}
      {d.error && !d.data ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
      {d.data && d.data.length === 0 ? <Empty>Nothing is waiting to be handed over.</Empty> : null}
      {d.data?.map((r) => (
        <View key={r.redemption_id} style={[s.card, { gap: 6 }]}>
          <Text style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{r.reward_name}</Text>
          <Soft>{r.member_name} · {r.member_code} · {t('{n} points', { n: r.points })}</Soft>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Handed over" onPress={() => { void act(r, 'fulfil'); }} /></View>
            {manage ? <View style={{ flex: 1 }}><Button title="Cancel it" kind="quiet" onPress={() => cancel(r)} /></View> : null}
          </View>
        </View>
      ))}
    </View>
  );
};

const NewReward = ({ start, done, cancel }: { start?: Reward; done: () => void; cancel: () => void }) => {
  const [name, setName] = useState(start?.name ?? ''); const [cost, setCost] = useState(start ? String(start.points_cost) : ''); const [kind, setKind] = useState<string>(start?.kind ?? 'ITEM');
  const [value, setValue] = useState(start && start.value ? String(start.value) : ''); const [stock, setStock] = useState(start?.stock == null ? '' : String(start.stock));
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState('');
  const save = async () => {
    if (!name.trim()) { setProblem(t('Enter the name')); return; }
    if (!(Number(cost) > 0)) { setProblem(t('Enter how many points it costs')); return; }
    setBusy(true); setProblem('');
    try { const body = { name: name.trim(), description: start?.description ?? null, points_cost: Number(cost), kind, value: Number(value || 0), stock: stock === '' ? null : Number(stock) }; if (start) await api.call(`/gym/rewards/${start.reward_id}`, { method: 'PUT', body }); else await api.post('/gym/rewards', body); done(); }
    catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  return (
    <View style={[s.card, { gap: 10 }]}>
      <Field label="Name"><TextInput accessibilityLabel={t('Name')} style={s.input} value={name} onChangeText={setName} maxLength={120} /></Field>
      <Field label="Points it costs"><TextInput accessibilityLabel={t('Points it costs')} style={s.input} value={cost} onChangeText={(v) => setCost(v.replace(/\D/g, ''))} keyboardType="number-pad" /></Field>
      <Field label="What members get"><Chips items={KINDS.map(([id, label]) => ({ id, label }))} value={kind} onChange={setKind} /></Field>
      {kind !== 'ITEM' ? <Field label={kind === 'FREE_DAYS' ? 'How many free days' : 'Discount amount (₹)'}><TextInput accessibilityLabel={t(kind === 'FREE_DAYS' ? 'How many free days' : 'Discount amount (₹)')} style={s.input} value={value} onChangeText={(v) => setValue(v.replace(/\D/g, ''))} keyboardType="number-pad" /></Field> : null}
      <Field label="How many are available (empty means no limit)"><TextInput accessibilityLabel={t('How many are available (empty means no limit)')} style={s.input} value={stock} onChangeText={(v) => setStock(v.replace(/\D/g, ''))} keyboardType="number-pad" /></Field>
      <ErrorText>{problem}</ErrorText>
      <Button title="Save" onPress={() => { void save(); }} busy={busy} />
      <Button title="Cancel" kind="quiet" onPress={cancel} />
    </View>
  );
};

const Catalogue = ({ manage }: { manage: boolean }) => {
  const session = useSession();
  const d = useLoad<Reward[]>(`gym-rewards:${session.businessId}`, () => api.get<Reward[]>('/gym/rewards?all=true'));
  const [adding, setAdding] = useState(false); const [editing, setEditing] = useState<number | null>(null); const [problem, setProblem] = useState('');
  const toggle = async (r: Reward) => { setProblem(''); try { await api.post(`/gym/rewards/${r.reward_id}/${r.is_active ? 'archive' : 'restore'}`, {}); await d.refresh(); } catch (e) { setProblem(why(e)); } };
  return (
    <View style={{ gap: 12 }}>
      {manage && !adding ? <Button title="New reward" onPress={() => setAdding(true)} /> : null}
      {adding ? <NewReward done={() => { setAdding(false); void d.refresh(); }} cancel={() => setAdding(false)} /> : null}
      <ErrorText>{problem}</ErrorText>
      {d.busy && !d.data ? <Loading /> : null}
      {d.error && !d.data ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
      {d.data && d.data.length === 0 ? <Empty>No rewards yet. Add what members can spend their points on.</Empty> : null}
      {d.data?.map((r) => editing === r.reward_id ? <NewReward key={r.reward_id} start={r} done={() => { setEditing(null); void d.refresh(); }} cancel={() => setEditing(null)} /> : (
        <View key={r.reward_id} style={[s.card, { gap: 6, opacity: r.is_active ? 1 : 0.6 }]}>
          <Text style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{r.name}{r.is_active ? '' : `  (${t('Not active')})`}</Text>
          <Soft>{t('{n} points', { n: r.points_cost })} · {kindText(r)} · {r.stock == null ? t('No limit') : t('{n} left', { n: r.stock })}</Soft>
          {manage ? <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Edit" kind="quiet" onPress={() => setEditing(r.reward_id)} /></View>
            <View style={{ flex: 1 }}><Button title={r.is_active ? 'Stop offering' : 'Offer again'} kind="quiet" onPress={() => { void toggle(r); }} /></View>
          </View> : null}
        </View>
      ))}
    </View>
  );
};

const Owing = () => {
  const session = useSession();
  const d = useLoad<Owed>(`gym-points-owed:${session.businessId}`, () => api.get<Owed>('/gym/reports/rewards'));
  const x = d.data;
  return (
    <View style={{ gap: 12 }}>
      {d.busy && !x ? <Loading /> : null}
      {d.error && !x ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
      {x ? <>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Stat label="Points outstanding" value={n(x.outstanding_points)} note={t('{n} members', { n: x.members_with_points })} /></View>
          <View style={{ flex: 1 }}><Stat label="What that is worth" value={rupees(x.liability_paise)} /></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Stat label="Expire within 30 days" value={n(x.expiring_in_30_days)} /></View>
          <View style={{ flex: 1 }}><Stat label="Spent this month" value={n(x.redeemed)} note={t('{earned} earned, {expired} expired', { earned: n(x.earned), expired: n(x.expired) })} /></View>
        </View>
      </> : null}
    </View>
  );
};

const Check = ({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1 }}><Text style={{ color: color.ink, fontWeight: '600' }}>{t(label)}</Text>{hint ? <Soft>{t(hint)}</Soft> : null}</View><Switch value={value} onValueChange={(v) => { onChange(v); }} accessibilityLabel={t(label)} /></View>
);
const Num = ({ label, value, onChange, hint, decimal }: { label: string; value: string; onChange: (v: string) => void; hint?: string; decimal?: boolean }) => (
  <Field label={label}><TextInput accessibilityLabel={t(label)} style={s.input} value={value} onChangeText={(v) => onChange(decimal ? v.replace(/[^\d.]/g, '') : v.replace(/\D/g, ''))} keyboardType={decimal ? 'decimal-pad' : 'number-pad'} />{hint ? <Soft>{t(hint)}</Soft> : null}</Field>
);

type Rules = { is_enabled: boolean; visit_points: number; renewal_flat_points: number; renewal_points_per_100: number; referral_points: number; referee_points: number; birthday_points: number; milestones: { visits: number; points: number }[]; expiry_days: number | null; max_points_per_day: number | null; min_redeem_points: number; point_value: number };
const RULE_FIELDS: [string, string, string?][] = [
  ['visit_points', 'For a visit (once a day)'], ['birthday_points', 'On their birthday (once a year)'], ['renewal_flat_points', 'For a paid membership: flat points'], ['renewal_points_per_100', 'For a paid membership: points per ₹100'],
  ['referral_points', 'Referral: the member who brings a friend', "Paid when the friend's first membership is paid."], ['referee_points', 'Referral: the new member']
];

const RulesTab = () => {
  const session = useSession();
  const d = useLoad<Rules>(`gym-rules:${session.businessId}`, () => api.get<Rules>('/gym/rewards/rules'));
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [on, setOn] = useState(false);
  const [ms, setMs] = useState<{ visits: string; points: string }[]>([]);
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState(''); const [saved, setSaved] = useState(false);
  useEffect(() => {
    const r = d.data;
    if (!r) return;
    setOn(r.is_enabled); setMs((r.milestones ?? []).map((m) => ({ visits: String(m.visits), points: String(m.points) })));
    setF({ visit_points: String(r.visit_points), birthday_points: String(r.birthday_points), renewal_flat_points: String(r.renewal_flat_points), renewal_points_per_100: String(r.renewal_points_per_100), referral_points: String(r.referral_points), referee_points: String(r.referee_points), expiry_days: r.expiry_days == null ? '' : String(r.expiry_days), max_points_per_day: r.max_points_per_day == null ? '' : String(r.max_points_per_day), min_redeem_points: String(r.min_redeem_points), point_value: String(r.point_value) });
  }, [d.data]);
  const set = (k: string) => (v: string) => { setSaved(false); setF((x) => ({ ...(x as Record<string, string>), [k]: v })); };
  const save = async () => {
    if (!f) return;
    setBusy(true); setProblem(''); setSaved(false);
    const n = (k: string) => Number(f[k] || 0); const opt = (k: string) => (f[k] === '' ? null : Number(f[k]));
    try {
      await api.call('/gym/rewards/rules', { method: 'PUT', body: { is_enabled: on, visit_points: n('visit_points'), renewal_flat_points: n('renewal_flat_points'), renewal_points_per_100: n('renewal_points_per_100'), referral_points: n('referral_points'), referee_points: n('referee_points'), birthday_points: n('birthday_points'), milestones: ms.map((m) => ({ visits: Number(m.visits), points: Number(m.points) })), expiry_days: opt('expiry_days'), max_points_per_day: opt('max_points_per_day'), min_redeem_points: n('min_redeem_points'), point_value: n('point_value') } });
      setSaved(true);
    } catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  if (d.error && !d.data) return <Failed message={d.error} onRetry={() => { void d.refresh(); }} />;
  if (!f) return <Loading />;
  return (
    <View style={{ gap: 12 }}>
      <View style={[s.card, { gap: 10 }]}>
        <Check label="Rewards are on" hint="Nothing is paid until you switch this on." value={on} onChange={(v) => { setSaved(false); setOn(v); }} />
        {RULE_FIELDS.map(([k, label, hint]) => <Num key={k} label={label} hint={hint} value={f[k]} onChange={set(k)} decimal={k === 'renewal_points_per_100'} />)}
      </View>
      <SectionTitle>{t('Milestones')}</SectionTitle>
      <View style={[s.card, { gap: 10 }]}>
        <Soft>A bonus when a member's visit count reaches a number, paid once.</Soft>
        {ms.map((m, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Num label="Visits" value={m.visits} onChange={(v) => { setSaved(false); setMs(ms.map((x, j) => (j === i ? { ...x, visits: v } : x))); }} /></View>
            <View style={{ flex: 1 }}><Num label="Bonus points" value={m.points} onChange={(v) => { setSaved(false); setMs(ms.map((x, j) => (j === i ? { ...x, points: v } : x))); }} /></View>
            <Button title="Remove" kind="quiet" onPress={() => { setSaved(false); setMs(ms.filter((_, j) => j !== i)); }} />
          </View>
        ))}
        {ms.length < 20 ? <Button title="Add a milestone" kind="quiet" onPress={() => setMs([...ms, { visits: '', points: '' }])} /> : null}
      </View>
      <SectionTitle>{t('Limits')}</SectionTitle>
      <View style={[s.card, { gap: 10 }]}>
        <Num label="Points last (days)" hint="Empty means they never expire." value={f.expiry_days} onChange={set('expiry_days')} />
        <Num label="Most points a member can earn in a day" hint="Empty means no limit." value={f.max_points_per_day} onChange={set('max_points_per_day')} />
        <Num label="Fewest points that can be spent at once" value={f.min_redeem_points} onChange={set('min_redeem_points')} />
        <Num label="What one point is worth (₹)" hint="Only used for the figure in Points owed." value={f.point_value} onChange={set('point_value')} decimal />
      </View>
      <ErrorText>{problem}</ErrorText>
      {saved ? <Soft>{t('Saved')}</Soft> : null}
      <Button title="Save rewards" onPress={() => { void save(); }} busy={busy} />
    </View>
  );
};

type Auto = { key: string; label: string; description: string; is_enabled: boolean; internal?: boolean; config: Record<string, number>; defaults: Record<string, number> };
const AUTO_LABELS: Record<string, string> = { day: 'Day of the month', days_before: 'Days before it ends', days_overdue: 'Days after the sale', repeat_days: 'Then every (days)', days: 'Days without a visit' };

const AutoCard = ({ a, reload }: { a: Auto; reload: () => void }) => {
  const [cfg, setCfg] = useState<Record<string, string>>(Object.fromEntries(Object.keys(a.defaults).map((k) => [k, String(a.config[k] ?? a.defaults[k])])));
  const [problem, setProblem] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (enabled: boolean) => {
    setBusy(true); setProblem('');
    try { await api.call(`/gym/automations/${a.key}`, { method: 'PUT', body: { is_enabled: enabled, config: { ...a.config, ...Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, Number(v)])) } } }); reload(); }
    catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  return (
    <View style={[s.card, { gap: 10 }]}>
      <Check label={a.label} hint={a.description} value={a.is_enabled} onChange={(v) => { void save(v); }} />
      {Object.keys(a.defaults).map((k) => <Num key={k} label={AUTO_LABELS[k] ?? k} value={cfg[k]} onChange={(v) => setCfg((c) => ({ ...c, [k]: v }))} />)}
      <ErrorText>{problem}</ErrorText>
      {Object.keys(a.defaults).length ? <Button title="Save" kind="quiet" busy={busy} onPress={() => { void save(a.is_enabled); }} /> : null}
    </View>
  );
};

const Reminders = () => {
  const session = useSession();
  const d = useLoad<Auto[]>(`gym-automations:${session.businessId}`, () => api.get<Auto[]>('/gym/automations'));
  return (
    <View style={{ gap: 12 }}>
      <Soft>Reminders go out as WhatsApp or SMS through your Messaging settings, between 9 am and 8 pm, and never twice for the same thing. With messaging switched off, none are sent.</Soft>
      {d.busy && !d.data ? <Loading /> : null}
      {d.error && !d.data ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
      {d.data?.filter((a) => !a.internal).map((a) => <AutoCard key={`${a.key}:${a.is_enabled}`} a={a} reload={() => { void d.refresh(); }} />)}
    </View>
  );
};

export default function GymRewards() {
  const session = useSession();
  const manage = allowed(currentBusiness(session), 'gym_setup');
  const [tab, setTab] = useState('hand');
  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Rewards</Title><Soft>Points members earn, and what they spend them on</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Chips items={[{ id: 'hand', label: 'To hand over' }, { id: 'list', label: 'Rewards' }, ...(manage ? [{ id: 'owed', label: 'Points owed' }, { id: 'rules', label: 'Rules' }, { id: 'reminders', label: 'Reminders' }] : [])]} value={tab} onChange={setTab} />
          {tab === 'hand' ? <Handover manage={manage} /> : tab === 'list' ? <Catalogue manage={manage} /> : tab === 'owed' ? <Owing /> : tab === 'rules' ? <RulesTab /> : <Reminders />}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
