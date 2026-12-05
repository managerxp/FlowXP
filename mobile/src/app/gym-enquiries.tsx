import { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { goBack } from '../lib/nav.ts';
import { waNumber } from '../lib/gymApp.ts';
import { todayISO } from '../lib/gymMembers.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Chips, Empty, ErrorText, Failed, Loading, SectionTitle, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';

/* Enquiries: who asked about joining, who to call today, a note after each call, one tap to make them a member. */

type Enquiry = { enquiry_id: number; name: string; phone: string; status: 'OPEN' | 'JOINED' | 'LOST'; source: string; interest: string | null; next_follow_up: string | null; overdue: boolean; last_note: string | null; calls: number; lost_reason: string | null; member_id: number | null };
type Data = { counts: { today: number; open: number; joined_30d: number; lost_30d: number }; rows: Enquiry[] };

const SOURCES = [['WALK_IN', 'Walked in'], ['PHONE', 'Phone call'], ['WHATSAPP', 'WhatsApp'], ['INSTAGRAM', 'Instagram'], ['REFERRAL', 'Friend'], ['WEBSITE', 'Website'], ['OTHER', 'Other']] as const;
const INTERESTS = ['Weight loss', 'Muscle gain', 'General fitness', 'Personal training', 'Yoga or classes'];
const LOST = ['Too expensive', 'Too far away', 'Joined another gym', 'Not interested now', 'Could not reach them'];
const DAYS = [['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7], ['In a month', 30]] as const;
const on = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return todayISO(d); };
const why = (e: unknown) => (e instanceof Error ? t(e.message) : t('Could not save. Check the connection and try again.'));
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <View style={{ gap: 4 }}><Text style={{ color: color.soft, fontSize: 13 }}>{t(label)}</Text>{children}</View>;
const when = (e: Enquiry) => [t(SOURCES.find(([k]) => k === e.source)?.[1] ?? 'Other'), e.interest, e.next_follow_up && `${t('Call')} ${e.next_follow_up}`].filter(Boolean).join(' · ');
const toMember = (id: number) => router.push({ pathname: '/gym-member/[id]', params: { id: String(id) } });

const AddForm = ({ done }: { done: () => void }) => {
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [source, setSource] = useState('WALK_IN');
  const [interest, setInterest] = useState(''); const [days, setDays] = useState('1'); const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState('');
  const save = async () => {
    if (!name.trim()) { setProblem(t('Enter the name')); return; }
    if (phone.replace(/\D/g, '').length < 10) { setProblem(t('Enter the phone number')); return; }
    setBusy(true); setProblem('');
    try { await api.post('/gym/enquiries', { name: name.trim(), phone: phone.trim(), source, interest, note: note.trim(), follow_up_on: on(Number(days)) }); done(); }
    catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  return (
    <View style={[s.card, { gap: 10 }]}>
      <Field label="Name"><TextInput accessibilityLabel={t('Name')} style={s.input} value={name} onChangeText={setName} maxLength={160} /></Field>
      <Field label="Phone"><TextInput accessibilityLabel={t('Phone')} style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} /></Field>
      <Field label="How did they find you?"><Chips items={SOURCES.map(([id, label]) => ({ id, label }))} value={source} onChange={setSource} /></Field>
      <Field label="What are they looking for?"><Chips items={INTERESTS.map((x) => ({ id: x, label: x }))} value={interest} onChange={(v) => setInterest(v === interest ? '' : v)} /></Field>
      <Field label="Call them"><Chips items={DAYS.map(([label, n]) => ({ id: String(n), label }))} value={days} onChange={setDays} /></Field>
      <Field label="Note (optional)"><TextInput accessibilityLabel={t('Note (optional)')} style={s.input} value={note} onChangeText={setNote} maxLength={500} /></Field>
      <ErrorText>{problem}</ErrorText>
      <Button title="Save enquiry" onPress={() => { void save(); }} busy={busy} />
    </View>
  );
};

const Row = ({ e, reload }: { e: Enquiry; reload: () => void }) => {
  const [mode, setMode] = useState<'' | 'call' | 'lost'>('');
  const [note, setNote] = useState(''); const [days, setDays] = useState('1'); const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setProblem(''); try { await fn(); setMode(''); reload(); } catch (x) { setProblem(why(x)); } finally { setBusy(false); } };
  const join = async (confirm_duplicate?: boolean) => {
    setBusy(true); setProblem('');
    try { const m = await api.post<{ member_id: number }>(`/gym/enquiries/${e.enquiry_id}/join`, confirm_duplicate ? { confirm_duplicate } : {}); reload(); toMember(m.member_id); }
    catch (x) {
      if ((x as { code?: string }).code === 'DUPLICATE_MEMBER') Alert.alert(t('Already a member?'), t('A member with this number already exists. Make a second member anyway?'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Make member'), onPress: () => { void join(true); } }]);
      else setProblem(why(x));
    } finally { setBusy(false); }
  };
  return (
    <View style={[s.card, { gap: 8 }]}>
      <Text style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{e.name}{e.status === 'OPEN' && e.overdue ? `  (${t('Overdue')})` : ''}{e.status === 'LOST' && e.lost_reason ? `  (${e.lost_reason})` : ''}</Text>
      <Text selectable style={{ color: color.ink }}>{e.phone}</Text>
      <Soft>{when(e)}</Soft>
      {e.last_note ? <Soft>“{e.last_note}”{e.calls > 1 ? ` · ${t('{n} notes', { n: e.calls })}` : ''}</Soft> : null}
      <ErrorText>{problem}</ErrorText>
      {e.status === 'OPEN' && mode === '' ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Call" kind="quiet" onPress={() => { void Linking.openURL(`tel:${e.phone}`); }} /></View>
            <View style={{ flex: 1 }}><Button title="WhatsApp" kind="quiet" onPress={() => { void Linking.openURL(`https://wa.me/${waNumber(e.phone)}`); }} /></View>
          </View>
          <Button title="Log the call" kind="quiet" onPress={() => setMode('call')} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Joined" onPress={() => { void join(); }} busy={busy} /></View>
            <View style={{ flex: 1 }}><Button title="Not joining" kind="quiet" onPress={() => setMode('lost')} /></View>
          </View>
        </View>
      ) : null}
      {mode === 'call' ? (
        <View style={{ gap: 8 }}>
          <Field label="What did they say?"><TextInput accessibilityLabel={t('What did they say?')} style={s.input} value={note} onChangeText={setNote} maxLength={500} /></Field>
          <Field label="Call again"><Chips items={DAYS.map(([label, n]) => ({ id: String(n), label }))} value={days} onChange={setDays} /></Field>
          <Button title="Save and call later" busy={busy} disabled={!note.trim()} onPress={() => { void run(() => api.post(`/gym/enquiries/${e.enquiry_id}/notes`, { note: note.trim(), next_follow_up_on: on(Number(days)) })); }} />
          <Button title="Cancel" kind="quiet" onPress={() => setMode('')} />
        </View>
      ) : null}
      {mode === 'lost' ? (
        <View style={{ gap: 8 }}>
          <Field label="Why not?"><Chips items={LOST.map((x) => ({ id: x, label: x }))} value={reason} onChange={setReason} /></Field>
          <Button title="Close enquiry" busy={busy} disabled={!reason} onPress={() => { void run(() => api.post(`/gym/enquiries/${e.enquiry_id}/lost`, { reason })); }} />
          <Button title="Cancel" kind="quiet" onPress={() => setMode('')} />
        </View>
      ) : null}
      {e.status === 'JOINED' && e.member_id ? <Button title="Open member" kind="quiet" onPress={() => toMember(e.member_id as number)} /> : null}
    </View>
  );
};

export default function GymEnquiries() {
  const session = useSession();
  const [view, setView] = useState('today');
  const [adding, setAdding] = useState(false);
  const d = useLoad<Data>(`gym-enq:${session.businessId}:${session.branchId}:${view}`, () => api.get<Data>(`/gym/enquiries?view=${view}`));
  const c = d.data?.counts;
  const reload = () => { void d.refresh(); };
  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Enquiries</Title><Soft>{c ? t('{n} to call today', { n: c.today }) : t('People who asked about joining')}</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {adding ? <AddForm done={() => { setAdding(false); reload(); }} /> : <Button title="New enquiry" onPress={() => setAdding(true)} />}
          <Chips items={[{ id: 'today', label: 'Call today' }, { id: 'open', label: 'All open' }, { id: 'joined', label: 'Joined' }, { id: 'lost', label: 'Not joined' }]} value={view} onChange={setView} />
          <SectionTitle>{t(view === 'today' ? 'Call today' : view === 'open' ? 'All open' : view === 'joined' ? 'Joined' : 'Not joined')}</SectionTitle>
          {d.busy && !d.data ? <Loading /> : null}
          {d.error && !d.data ? <Failed message={d.error} onRetry={reload} /> : null}
          {d.data && d.data.rows.length === 0 ? <Empty>{view === 'today' ? 'Nobody to call today. Add an enquiry when someone asks about joining.' : 'Nothing here.'}</Empty> : null}
          {d.data?.rows.map((e) => <Row key={e.enquiry_id} e={e} reload={reload} />)}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
