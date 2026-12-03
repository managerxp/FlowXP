import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { allowed } from '../lib/access.ts';
import { goBack } from '../lib/nav.ts';
import { rupees } from '../lib/money.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Chips, Empty, ErrorText, Failed, Loading, Soft, Stat, Title, color, s, TextInput } from '../lib/ui.tsx';

/* Rewards: what is waiting to be handed over, the rewards members can spend points on, and how many points the gym owes. */

type Redemption = { redemption_id: number; member_name: string; member_code: string; reward_name: string; points: number };
type Reward = { reward_id: number; name: string; description: string | null; points_cost: number; kind: 'ITEM' | 'FREE_DAYS' | 'DISCOUNT'; value: number; stock: number | null; is_active: boolean };
type Owed = { outstanding_points: number; members_with_points: number; liability_paise: number; expiring_in_30_days: number; earned: number; redeemed: number; expired: number };
const KINDS = [['ITEM', 'A gift'], ['FREE_DAYS', 'Free days'], ['DISCOUNT', 'A discount']] as const;
const why = (e: unknown) => (e instanceof Error ? t(e.message) : t('Could not save. Check the connection and try again.'));
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <View style={{ gap: 4 }}><Text style={{ color: color.soft, fontSize: 13 }}>{t(label)}</Text>{children}</View>;
const kindText = (r: Reward) => (r.kind === 'FREE_DAYS' ? t('{n} free days', { n: r.value }) : r.kind === 'DISCOUNT' ? t('{amount} off', { amount: `₹${r.value}` }) : t('Gift'));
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

const NewReward = ({ done, cancel }: { done: () => void; cancel: () => void }) => {
  const [name, setName] = useState(''); const [cost, setCost] = useState(''); const [kind, setKind] = useState<string>('ITEM');
  const [value, setValue] = useState(''); const [stock, setStock] = useState('');
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState('');
  const save = async () => {
    if (!name.trim()) { setProblem(t('Enter the name')); return; }
    if (!(Number(cost) > 0)) { setProblem(t('Enter how many points it costs')); return; }
    setBusy(true); setProblem('');
    try { await api.post('/gym/rewards', { name: name.trim(), description: null, points_cost: Number(cost), kind, value: Number(value || 0), stock: stock === '' ? null : Number(stock) }); done(); }
    catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  return (
    <View style={[s.card, { gap: 10 }]}>
      <Field label="Name"><TextInput style={s.input} value={name} onChangeText={setName} maxLength={120} /></Field>
      <Field label="Points it costs"><TextInput style={s.input} value={cost} onChangeText={(v) => setCost(v.replace(/\D/g, ''))} keyboardType="number-pad" /></Field>
      <Field label="What members get"><Chips items={KINDS.map(([id, label]) => ({ id, label }))} value={kind} onChange={setKind} /></Field>
      {kind !== 'ITEM' ? <Field label={kind === 'FREE_DAYS' ? 'How many free days' : 'Discount amount (₹)'}><TextInput style={s.input} value={value} onChangeText={(v) => setValue(v.replace(/\D/g, ''))} keyboardType="number-pad" /></Field> : null}
      <Field label="How many are available (empty means no limit)"><TextInput style={s.input} value={stock} onChangeText={(v) => setStock(v.replace(/\D/g, ''))} keyboardType="number-pad" /></Field>
      <ErrorText>{problem}</ErrorText>
      <Button title="Save" onPress={() => { void save(); }} busy={busy} />
      <Button title="Cancel" kind="quiet" onPress={cancel} />
    </View>
  );
};

const Catalogue = ({ manage }: { manage: boolean }) => {
  const session = useSession();
  const d = useLoad<Reward[]>(`gym-rewards:${session.businessId}`, () => api.get<Reward[]>('/gym/rewards?all=true'));
  const [adding, setAdding] = useState(false); const [problem, setProblem] = useState('');
  const toggle = async (r: Reward) => { setProblem(''); try { await api.post(`/gym/rewards/${r.reward_id}/${r.is_active ? 'archive' : 'restore'}`, {}); await d.refresh(); } catch (e) { setProblem(why(e)); } };
  return (
    <View style={{ gap: 12 }}>
      {manage && !adding ? <Button title="New reward" onPress={() => setAdding(true)} /> : null}
      {adding ? <NewReward done={() => { setAdding(false); void d.refresh(); }} cancel={() => setAdding(false)} /> : null}
      <ErrorText>{problem}</ErrorText>
      {d.busy && !d.data ? <Loading /> : null}
      {d.error && !d.data ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
      {d.data && d.data.length === 0 ? <Empty>No rewards yet. Add what members can spend their points on.</Empty> : null}
      {d.data?.map((r) => (
        <View key={r.reward_id} style={[s.card, { gap: 6, opacity: r.is_active ? 1 : 0.6 }]}>
          <Text style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{r.name}{r.is_active ? '' : `  (${t('Not active')})`}</Text>
          <Soft>{t('{n} points', { n: r.points_cost })} · {kindText(r)} · {r.stock == null ? t('No limit') : t('{n} left', { n: r.stock })}</Soft>
          {manage ? <Button title={r.is_active ? 'Stop offering' : 'Offer again'} kind="quiet" onPress={() => { void toggle(r); }} /> : null}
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
          <Chips items={[{ id: 'hand', label: 'To hand over' }, { id: 'list', label: 'Rewards' }, ...(manage ? [{ id: 'owed', label: 'Points owed' }] : [])]} value={tab} onChange={setTab} />
          {tab === 'hand' ? <Handover manage={manage} /> : tab === 'list' ? <Catalogue manage={manage} /> : <Owing />}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
