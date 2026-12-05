import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { allowed } from '../lib/access.ts';
import { goBack } from '../lib/nav.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Empty, ErrorText, Failed, Loading, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';

/* Trainers: who they are, how many members each has, and this month's classes and one-to-one sessions. Adding and editing is for the gym manager. */

type Trainer = { trainer_id: number; name: string; phone: string | null; specialties: string | null; bio: string | null; is_active: boolean; clients: number };
type Stat = { trainer_id: number; classes: number; pt_completed: number };
const why = (e: unknown) => (e instanceof Error ? t(e.message) : t('Could not save. Check the connection and try again.'));
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <View style={{ gap: 4 }}><Text style={{ color: color.soft, fontSize: 13 }}>{t(label)}</Text>{children}</View>;

const Form = ({ start, done, cancel }: { start?: Trainer; done: () => void; cancel: () => void }) => {
  const [name, setName] = useState(start?.name ?? ''); const [phone, setPhone] = useState(start?.phone ?? '');
  const [spec, setSpec] = useState(start?.specialties ?? ''); const [bio, setBio] = useState(start?.bio ?? '');
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState('');
  const save = async () => {
    if (!name.trim()) { setProblem(t('Enter the name')); return; }
    setBusy(true); setProblem('');
    try {
      const body = { name: name.trim(), phone: phone.trim(), specialties: spec.trim(), bio: bio.trim() };
      if (start) await api.call(`/gym/trainers/${start.trainer_id}`, { method: 'PUT', body }); else await api.post('/gym/trainers', body);
      done();
    } catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  return (
    <View style={[s.card, { gap: 10 }]}>
      <Field label="Name"><TextInput accessibilityLabel={t('Name')} style={s.input} value={name} onChangeText={setName} maxLength={120} /></Field>
      <Field label="Phone"><TextInput accessibilityLabel={t('Phone')} style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={32} /></Field>
      <Field label="Specialities"><TextInput style={s.input} value={spec} onChangeText={setSpec} maxLength={200} placeholder={t('Strength, yoga, rehab')} /></Field>
      <Field label="About"><TextInput accessibilityLabel={t('About')} style={s.input} value={bio} onChangeText={setBio} maxLength={500} /></Field>
      <ErrorText>{problem}</ErrorText>
      <Button title="Save" onPress={() => { void save(); }} busy={busy} />
      <Button title="Cancel" kind="quiet" onPress={cancel} />
    </View>
  );
};

export default function GymTrainers() {
  const session = useSession();
  const manage = allowed(currentBusiness(session), 'gym_setup');
  const scope = `${session.businessId}:${session.branchId}`;
  const list = useLoad<Trainer[]>(`gym-trainers:${scope}`, () => api.get<Trainer[]>('/gym/trainers?all=true'));
  const rep = useLoad<{ trainers: Stat[] }>(`gym-trainer-report:${scope}`, () => api.get<{ trainers: Stat[] }>('/gym/reports/trainers'));
  const [edit, setEdit] = useState<Trainer | 'new' | null>(null);
  const [problem, setProblem] = useState('');
  const refresh = () => { void list.refresh(); void rep.refresh(); };
  const toggle = async (x: Trainer) => { setProblem(''); try { await api.call(`/gym/trainers/${x.trainer_id}`, { method: 'PUT', body: { is_active: !x.is_active } }); refresh(); } catch (e) { setProblem(why(e)); } };
  const stat = (id: number) => rep.data?.trainers?.find((x) => x.trainer_id === id);
  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Trainers</Title><Soft>Your trainers and how busy each one is</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {manage && edit === null ? <Button title="New trainer" onPress={() => setEdit('new')} /> : null}
          {edit === 'new' ? <Form done={() => { setEdit(null); refresh(); }} cancel={() => setEdit(null)} /> : null}
          <ErrorText>{problem}</ErrorText>
          {list.busy && !list.data ? <Loading /> : null}
          {list.error && !list.data ? <Failed message={list.error} onRetry={refresh} /> : null}
          {list.data && list.data.length === 0 ? <Empty>No trainers yet.</Empty> : null}
          {list.data?.map((x) => {
            const st = stat(x.trainer_id);
            return edit !== null && edit !== 'new' && edit.trainer_id === x.trainer_id ? (
              <Form key={x.trainer_id} start={x} done={() => { setEdit(null); refresh(); }} cancel={() => setEdit(null)} />
            ) : (
              <View key={x.trainer_id} style={[s.card, { gap: 6, opacity: x.is_active ? 1 : 0.6 }]}>
                <Text style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{x.name}{x.is_active ? '' : `  (${t('Not active')})`}</Text>
                <Soft>{[x.specialties, x.phone].filter(Boolean).join(' · ') || t('No details yet')}</Soft>
                <Text style={{ color: color.ink }}>{t('{n} clients', { n: x.clients })} · {t('{n} classes', { n: st?.classes ?? 0 })} · {t('{n} one-to-one done', { n: st?.pt_completed ?? 0 })}</Text>
                {manage ? <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}><Button title="Edit" kind="quiet" onPress={() => setEdit(x)} /></View>
                  <View style={{ flex: 1 }}><Button title={x.is_active ? 'Make not active' : 'Make active'} kind="quiet" onPress={() => { void toggle(x); }} /></View>
                </View> : null}
              </View>
            );
          })}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
