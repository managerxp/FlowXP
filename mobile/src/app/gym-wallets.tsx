import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { goBack } from '../lib/nav.ts';
import { rupees } from '../lib/money.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Empty, Failed, Group, Line, Loading, Soft, Stat, Title, s, TextInput } from '../lib/ui.tsx';

/* Wallet and credits: the money members have left with the gym. Adding money or paying a bill from the wallet is on the member's page. */

type Row = { member_id: number; name: string; member_code: string; phone: string | null; balance_paise: number; last_moved: string | null };
type Data = { held_paise: number; members: number; rows: Row[] };

export default function GymWallets() {
  const session = useSession();
  const [q, setQ] = useState('');
  const d = useLoad<Data>(`gym-wallets:${session.businessId}:${session.branchId}:${q.trim()}`, () => api.get<Data>(`/gym/wallets?q=${encodeURIComponent(q.trim())}`));
  const x = d.data;
  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Wallet and credits</Title><Soft>Money members have left with you. Open a member to add money.</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {x ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Stat label="Held for members" value={rupees(x.held_paise)} note={t('Their money, not your income yet')} /></View>
              <View style={{ flex: 1 }}><Stat label="Members with a balance" value={String(x.members)} /></View>
            </View>
          ) : null}
          <TextInput style={s.input} value={q} onChangeText={setQ} placeholder={t('Name, phone or member number')} />
          {d.busy && !x ? <Loading /> : null}
          {d.error && !x ? <Failed message={d.error} onRetry={() => { void d.refresh(); }} /> : null}
          {x && x.rows.length === 0 ? <Empty>No member has money in the wallet.</Empty> : null}
          {x && x.rows.length ? <Group>{x.rows.map((m) => <Line key={m.member_id} left={m.name} sub={[m.member_code, m.phone, m.last_moved ? String(m.last_moved).slice(0, 10) : ''].filter(Boolean).join(' · ')} right={rupees(m.balance_paise)} onPress={() => router.push({ pathname: '/gym-member/[id]', params: { id: String(m.member_id) } })} />)}</Group> : null}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
