import { useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { goBack } from '../lib/nav.ts';
import { rupees } from '../lib/money.ts';
import { waNumber } from '../lib/gymApp.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Chips, Empty, Failed, Loading, Soft, Stat, Title, color, s } from '../lib/ui.tsx';

/* Dues: who owes the gym money, for how long, and who is over their limit or broke a promise. */

type Row = { member_id: number; name: string; member_code: string; phone: string | null; owed_paise: number; bills: number; oldest_on: string; days_old: number; credit_limit_paise: number | null; over_limit: boolean; promise_on: string | null; promise_paise: number | null; promise_broken: boolean };
type Data = { total_owed_paise: number; members: number; over_limit: number; promises_broken: number; rows: Row[] };
const AGE = [['0', 'All who owe'], ['7', 'A week or more'], ['15', '15 days or more'], ['30', 'A month or more']] as const;

export default function GymDues() {
  const session = useSession();
  const [age, setAge] = useState('0');
  const d = useLoad<Data>(`gym-dues:${session.businessId}:${session.branchId}:${age}`, () => api.get<Data>(`/gym/dues?overdue_days=${age}`));
  const x = d.data;
  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Dues</Title><Soft>Everything members owe: memberships, packs and shop bills</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
          <Chips items={AGE.map(([id, label]) => ({ id, label }))} value={age} onChange={setAge} />
          {d.busy && !x ? <Loading /> : null}
          {d.error && !x ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
          {x ? (
            <View style={{ paddingHorizontal: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Stat label="Owed to you" value={rupees(x.total_owed_paise)} tone={x.total_owed_paise > 0 ? color.danger : undefined} /></View>
                <View style={{ flex: 1 }}><Stat label="Members who owe" value={String(x.members)} /></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Stat label="Over their limit" value={String(x.over_limit)} /></View>
                <View style={{ flex: 1 }}><Stat label="Promises missed" value={String(x.promises_broken)} tone={x.promises_broken ? color.danger : undefined} /></View>
              </View>
              {x.rows.length === 0 ? <Empty>Nobody owes anything here.</Empty> : x.rows.map((r) => (
                <View key={r.member_id} style={[s.card, { gap: 6 }]}>
                  <Text style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{r.name}  ·  {rupees(r.owed_paise)}</Text>
                  <Soft>{[r.member_code, t('{n} days', { n: r.days_old }), r.over_limit ? t('Over their limit') : '', r.promise_on ? `${t('Promise')} ${r.promise_on}${r.promise_broken ? ` (${t('Missed')})` : ''}` : ''].filter(Boolean).join(' · ')}</Soft>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {r.phone ? <View style={{ flex: 1 }}><Button title="Call" kind="quiet" onPress={() => { void Linking.openURL(`tel:${r.phone}`); }} /></View> : null}
                    {r.phone ? <View style={{ flex: 1 }}><Button title="WhatsApp" kind="quiet" onPress={() => { void Linking.openURL(`https://wa.me/${waNumber(r.phone as string)}`); }} /></View> : null}
                    <View style={{ flex: 1 }}><Button title="Open member" kind="quiet" onPress={() => router.push({ pathname: '/gym-member/[id]', params: { id: String(r.member_id) } })} /></View>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
