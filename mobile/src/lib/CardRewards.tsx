import { useState } from 'react';
import { Text, View } from 'react-native';
import { api } from './session.ts';
import { t, fill } from './i18n.ts';
import { rupees } from './money.ts';
import { Card, Input, Msg, useAct, useList } from './formKit.tsx';
import { Button, ErrorText, Soft, color } from './ui.tsx';
import { paise, rewardProblem, unitOf, type Saved } from './cardSetup.ts';

type Reward = { reward_id: number; name: string; points_cost: number; value_paise: string | number; is_active: boolean };

/* What a card gives away: the rewards, each switched on or off, and a form to add one. `bare` leaves out the box around it, for a card that is already in one. */
export default function CardRewards({ programme, bare = false }: { programme: Saved; bare?: boolean }) {
  const { data, error, reload } = useList<Reward[]>(`/loyalty/rewards?programme_id=${programme.programme_id}`);
  const [name, setName] = useState(''); const [cost, setCost] = useState(''); const [worth, setWorth] = useState('');
  const a = useAct();
  const unit = unitOf(programme.kind);
  const add = () => void a.run(rewardProblem(name, cost, worth), async () => {
    await api.post('/loyalty/rewards', { programme_id: programme.programme_id, name: name.trim(), points_cost: Number(cost), value_paise: paise(worth) });
    setName(''); setCost(''); setWorth(''); reload();
  }, 'Reward added');
  const flip = (r: Reward) => void a.run('', async () => { await api.call(`/loyalty/rewards/${r.reward_id}`, { method: 'PUT', body: { is_active: !r.is_active } }); reload(); });
  const body = (
    <>
      <Text accessibilityRole="header" style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{t('Rewards')}</Text>
      <ErrorText>{error}</ErrorText>
      {data && !data.length ? <Soft>No rewards yet. Add the first one below.</Soft> : null}
      {(data ?? []).map((r) => (
        <View key={r.reward_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: r.is_active ? color.ink : color.soft, textDecorationLine: r.is_active ? 'none' : 'line-through', fontWeight: '600' }}>{r.name}</Text>
            <Soft>{`${fill(t(`{n} ${unit}`), { n: String(r.points_cost) })}${Number(r.value_paise) ? ` · ${rupees(Number(r.value_paise))}` : ''}`}</Soft>
          </View>
          <Button title={r.is_active ? 'Switch off' : 'Switch on'} kind="quiet" onPress={() => flip(r)} />
        </View>
      ))}
      <Input label="Reward name" value={name} onChange={setName} placeholder="Free coffee" max={80} />
      <Input label={`Costs (${unit})`} numeric value={cost} onChange={setCost} />
      <Input label="Worth (₹)" numeric value={worth} onChange={setWorth} />
      <Msg a={a} />
      <Button title="Add reward" kind="quiet" onPress={add} busy={a.busy} />
    </>
  );
  return bare ? <View style={{ gap: 10, borderTopWidth: 1, borderColor: color.line, paddingTop: 12 }}>{body}</View> : <Card>{body}</Card>;
}
