import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, newKey } from '../lib/api.ts';
import { api, useSession } from '../lib/session.ts';
import { goBack } from '../lib/nav.ts';
import { useLoad } from '../lib/useLoad.ts';
import { t } from '../lib/i18n.ts';
import { durationText, planPriceText, type Plan } from '../lib/gymSetup.ts';
import { METHODS, current, sellBody, sellPath, type MemberFull, type PayChoice } from '../lib/gymMember.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Chips, ErrorText, Failed, Group, Line, Loading, SectionTitle, Soft, Title, color, s } from '../lib/ui.tsx';

/* One member: where their membership stands, and sell or renew it. The server bills it and picks the dates (a renewal starts the day after the old one ends). */
export default function GymMember() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const scope = `${session.businessId}:${session.branchId}`;
  const member = useLoad<MemberFull>(`gym-member:${scope}:${id}`, () => api.get<MemberFull>(`/gym/members/${id}`));
  const plans = useLoad<Plan[]>(`gym-sell-plans:${scope}`, async () => (await api.get<Plan[]>('/gym/plans')).filter((p) => p.is_active && (p.kind ?? 'MEMBERSHIP') === 'MEMBERSHIP'));
  const [planId, setPlanId] = useState<number | null>(null);
  const [pay, setPay] = useState<PayChoice>('FULL');
  const [method, setMethod] = useState('CASH');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const [key, setKey] = useState(newKey());

  const m = member.data; const cur = m ? current(m) : null;
  const plan = plans.data?.find((p) => p.plan_id === (planId ?? cur?.plan_id ?? plans.data?.[0]?.plan_id));
  const save = async () => {
    if (!m || !plan) return;
    setBusy(true); setProblem(''); setDone('');
    try {
      await api.post(sellPath(m.member_id, cur), sellBody(plan, pay, method), { idempotencyKey: key });
      setKey(newKey()); setDone(t('Saved. {name} is on {plan}.', { name: m.name, plan: plan.name })); void member.refresh();
    } catch (e) { setProblem(e instanceof ApiError ? e.message : t('Could not save. Check the connection and try again.')); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>{m?.name ?? 'Member'}</Title>{m ? <Soft>{[m.member_code, m.phone].filter(Boolean).join(' · ')}</Soft> : null}</View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {member.busy && !m ? <Loading /> : null}
          {member.error && !m ? <Failed message={member.error} onRetry={() => { void member.refresh(); }} /> : null}
          {m ? (
            <>
              <SectionTitle>Memberships</SectionTitle>
              {m.memberships.length ? <Group>{m.memberships.slice(0, 5).map((x) => <Line key={x.membership_id} left={x.plan_name} sub={`${x.start_date} to ${x.end_date}`} right={x.days_left != null && x.days_left >= 0 ? t('{n} days left', { n: x.days_left }) : x.state} />)}</Group> : <Soft>No membership yet.</Soft>}
              <SectionTitle>{cur ? 'Renew' : 'Sell a membership'}</SectionTitle>
              <View style={{ paddingHorizontal: 16, gap: 10 }}>
                {plans.data?.length ? <Chips items={plans.data.map((p) => ({ id: String(p.plan_id), label: p.name }))} value={String(plan?.plan_id ?? '')} onChange={(v) => setPlanId(Number(v))} /> : <Soft>No plan is on sale. Add one in Gym plans.</Soft>}
                {plan ? <Text style={{ color: color.ink, fontSize: 16 }}>{`${durationText(plan.duration_days)} · ${planPriceText(plan, Number(plan.tax_rate) > 0)}`}</Text> : null}
                <Chips items={[{ id: 'FULL' as PayChoice, label: 'Paid now' }, { id: 'LATER' as PayChoice, label: 'Pay later' }]} value={pay} onChange={setPay} />
                {pay === 'FULL' ? <Chips items={METHODS.map(([v, l]) => ({ id: v, label: l }))} value={method} onChange={setMethod} /> : null}
                <ErrorText>{problem}</ErrorText>
                {done ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok, fontWeight: '600' }}>{done}</Text> : null}
                <Button title={cur ? 'Renew membership' : 'Sell membership'} busy={busy} disabled={!plan} why="Pick a plan first" onPress={() => { void save(); }} />
              </View>
            </>
          ) : null}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
