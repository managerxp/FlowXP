import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { hasFeature } from '../lib/access.ts';
import { goBack } from '../lib/nav.ts';
import { t, fill } from '../lib/i18n.ts';
import { rupees } from '../lib/money.ts';
import { Card, Field, Input, Msg, Multi, Panel, Row, SetupShell, useAct, useList } from '../lib/formKit.tsx';
import { Button, ErrorText, Failed, Loading, Soft, color, s } from '../lib/ui.tsx';
import { DEFAULT_LOOK, canDesign, cardBody, type CardLook } from '../lib/cardDesign.ts';
import CardFace from '../lib/CardFace.tsx';
import CardLookEditor from '../lib/CardLookEditor.tsx';
import { KINDS, SALE_KINDS, SPEEDS, STARTER_TIERS, formOf, nextTier, paise, perBill, programmeBody, rewardProblem, stepProblem, tiersBody, unitOf, type Form, type Saved, type Tier } from '../lib/cardSetup.ts';

const Heading = ({ children }: { children: string }) => <Text accessibilityRole="header" style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{t(children)}</Text>;

/* A new card in the website's three steps (name and type, the rules, the look), or the rules, options, tiers and rewards of a card that exists. */
export default function LoyaltyCardSetup() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const me = currentBusiness(useSession());
  const ok = canDesign(me?.role) && hasFeature(me, 'loyalty_programmes');
  const { data, error, reload } = useList<Saved[]>(ok && id ? '/loyalty/programmes' : null);
  const old = id ? data?.find((p) => p.programme_id === Number(id)) : undefined;
  return (
    <SetupShell title={id ? 'Edit card' : 'Make a card'} sub={old?.name ?? ''} ok={ok} denied="You do not have access to loyalty cards.">
      {id && !old ? (error ? <Failed message={error} onRetry={reload} /> : data ? <Failed message={t('Not found')} onRetry={reload} /> : <Loading />) : <Editor old={old} />}
    </SetupShell>
  );
}

function Editor({ old }: { old?: Saved }) {
  const me = currentBusiness(useSession());
  const salon = me?.business_type === 'SALON';
  const hasTiers = hasFeature(me, 'loyalty_tiers');
  const [f, setF] = useState<Form>(() => formOf(old));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const [step, setStep] = useState(0);
  const [look, setLook] = useState<CardLook>(DEFAULT_LOOK);
  const [tiers, setTiers] = useState<Tier[] | null>(old ? null : []);
  const [tiersTouched, setTiersTouched] = useState(false);
  const made = useRef<{ id: number; reward: boolean } | null>(null);   // a second tap after a half-finished save must not make a second card
  const a = useAct();
  const showTiers = hasTiers && f.kind === 'POINTS';

  useEffect(() => {
    if (!old || !showTiers) return;
    api.get<{ name: string; min_points: number; multiplier: number }[]>(`/loyalty/programmes/${old.programme_id}/tiers`)
      .then((list) => setTiers(list.map((x) => ({ name: x.name, min_points: String(x.min_points), multiplier: Number(x.multiplier) }))))
      .catch((e: Error) => a.setError(e.message));
  }, [old?.programme_id, showTiers]);

  const save = () => {
    const problem = stepProblem(f, 0, salon) || stepProblem(f, 1, salon);
    void a.run(problem, async () => {
      const body = programmeBody(f, salon);
      let programmeId = old?.programme_id ?? made.current?.id;
      if (programmeId) await api.call(`/loyalty/programmes/${programmeId}`, { method: 'PUT', body: old ? body : { ...body, ...cardBody(look) } });
      else {
        programmeId = (await api.post<{ programme_id: number }>('/loyalty/programmes', { ...body, ...cardBody(look) })).programme_id;
        made.current = { id: programmeId, reward: false };
      }
      try {
        if (!old && perBill(f.kind) && f.rewardName.trim() && !made.current?.reward) {
          await api.post('/loyalty/rewards', { programme_id: programmeId, name: f.rewardName.trim(), points_cost: Number(f.stamps), value_paise: paise(f.rewardValue) });
          if (made.current) made.current.reward = true;
        }
        if (tiersTouched && showTiers && tiers) await api.call(`/loyalty/programmes/${programmeId}/tiers`, { method: 'PUT', body: tiersBody(tiers) });
      } catch (e) {
        if (old) throw e;
        throw new Error(`${t('The card was made, but the rest was not saved. Fix it and tap the button again.')} ${e instanceof Error ? e.message : ''}`);
      }
      if (!old) goBack();
    });
  };

  const next = () => { const problem = stepProblem(f, step, salon); if (problem) { a.setError(t(problem)); return; } a.setError(''); setStep(step + 1); };

  const name = <Input label="Name of the card" value={f.name} onChange={(v) => set('name', v)} placeholder="Coffee card" max={80} />;
  const expiry = <Input label="Points expire after (days)" hint="Leave empty to never expire. Points a customer earned and has not used for this long are taken off, oldest first." numeric value={f.expiry} onChange={(v) => set('expiry', v)} max={4} />;
  const rules = perBill(f.kind) ? (
    <>
      <Input label={f.kind === 'VISITS' ? 'Visits for one reward' : 'Stamps for one reward'} hint="A customer collects this many, then claims the reward." numeric value={f.stamps} onChange={(v) => set('stamps', v)} max={2} />
      <Input label="Smallest bill that counts (₹)" hint="Leave 0 for every bill." numeric value={f.minBill} onChange={(v) => set('minBill', v)} />
      {expiry}
      {!old ? <Input label="What is the reward?" hint="For example, a free coffee. You can add more later." value={f.rewardName} onChange={(v) => set('rewardName', v)} placeholder="Free coffee" max={80} /> : null}
      <Input label="Worth (₹)" numeric value={f.rewardValue} onChange={(v) => set('rewardValue', v)} />
    </>
  ) : (
    <>
      <Input label="Points earned" numeric value={f.earn} onChange={(v) => set('earn', v)} />
      <Input label="For every (₹)" numeric value={f.per} onChange={(v) => set('per', v)} />
      <Input label="Points to redeem" numeric value={f.redeemPoints} onChange={(v) => set('redeemPoints', v)} />
      <Input label="Worth (₹)" numeric value={f.redeemValue} onChange={(v) => set('redeemValue', v)} />
      <Input label="Most of a bill points can pay for (%)" hint="Leave empty for no limit." numeric value={f.maxPct} onChange={(v) => set('maxPct', v)} max={3} />
      {salon ? (
        <Field label="Earning on each kind of sale (% of the rate above)" hint="100 earns the normal rate, 0 earns nothing. Gift cards never earn.">
          {SALE_KINDS.map(([k, label]) => <Input key={k} label={label} numeric value={f.kinds[k]} onChange={(v) => setF((x) => ({ ...x, kinds: { ...x.kinds, [k]: v } }))} max={4} />)}
        </Field>
      ) : null}
      <Input label="Smallest bill that counts (₹)" hint="Leave 0 for every bill." numeric value={f.minBill} onChange={(v) => set('minBill', v)} />
      {expiry}
    </>
  );
  const options = (
    <>
      <Row label="Join every customer billed with a mobile number automatically" value={f.autoEnrol} onChange={(v) => set('autoEnrol', v)} />
      <Row label="Print a QR on the bill so customers scan it for their stamp" hint="Customers scan it after paying, type their mobile number once, and join and get the stamp. It works for 24 hours, once per bill." value={f.billQr} onChange={(v) => set('billQr', v)} />
      {f.billQr ? <Row label="Check the mobile number with a WhatsApp code" hint="A customer types a code sent to their WhatsApp the first time only. It proves the number is theirs, so offers can be sent to it." value={f.verifyPhone} onChange={(v) => set('verifyPhone', v)} /> : null}
    </>
  );
  const changeTiers = (v: Tier[]) => { setTiers(v); setTiersTouched(true); };
  const editTier = (i: number, patch: Partial<Tier>) => changeTiers((tiers ?? []).map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const tierBox = showTiers && tiers ? (
    <Card>
      <Heading>Tiers (optional)</Heading>
      <Soft>Members move up as they earn more, and a higher tier earns points faster. Spending points never moves anyone down.</Soft>
      {tiers.map((x, i) => (
        <View key={i} style={[s.card, { gap: 8 }]}>
          <Input label="Tier name" value={x.name} onChange={(v) => editTier(i, { name: v })} max={30} />
          {i > 0 ? <Input label="From points" numeric value={x.min_points} onChange={(v) => editTier(i, { min_points: v })} /> : null}
          <Field label="Earns"><Multi items={SPEEDS.map((n) => ({ id: String(n), label: `${n}x` }))} values={[String(x.multiplier)]} onToggle={(v) => editTier(i, { multiplier: Number(v) })} /></Field>
          <Button title="Remove tier" kind="quiet" onPress={() => changeTiers(tiers.filter((_, j) => j !== i))} />
        </View>
      ))}
      {!tiers.length ? <Button title="Use Silver, Gold and Platinum" kind="quiet" onPress={() => changeTiers(STARTER_TIERS)} /> : null}
      {tiers.length < 6 ? <Button title="Add a tier" kind="quiet" onPress={() => changeTiers([...tiers, nextTier(tiers)])} /> : null}
    </Card>
  ) : null;

  if (old) {
    return (
      <Panel>
        <Card>{name}{rules}</Card>
        <Card>{options}</Card>
        {tierBox}
        <Msg a={a} />
        <Button title="Save" onPress={save} busy={a.busy} />
        <Button title="Colours and icon" kind="quiet" onPress={() => router.push({ pathname: '/loyalty-card-design', params: { id: String(old.programme_id) } })} />
        <Rewards programme={old} />
      </Panel>
    );
  }
  return (
    <Panel>
      <Soft>{fill(t('Step {n} of 3'), { n: String(step + 1) })}</Soft>
      {step === 0 ? (
        <Card>
          {name}
          {KINDS.map((k) => (
            <Pressable key={k.id} accessibilityRole="radio" accessibilityState={{ selected: f.kind === k.id }} onPress={() => set('kind', k.id)}
              style={{ borderWidth: 2, borderRadius: 12, padding: 12, borderColor: f.kind === k.id ? color.brand : color.line }}>
              <Text style={{ color: color.ink, fontWeight: '600' }}>{t(k.label)}</Text>
              <Soft>{k.hint}</Soft>
            </Pressable>
          ))}
        </Card>
      ) : step === 1 ? <Card>{rules}</Card> : (
        <>
          <CardFace look={look} business={me?.name ?? ''} name={f.name} kind={f.kind} balance={perBill(f.kind) ? Math.min(2, Number(f.stamps) || 0) : 120} redeemAt={Number(f.stamps) || 5} />
          <Card><CardLookEditor look={look} change={(patch) => setLook((l) => ({ ...l, ...patch }))} businessType={me?.business_type} /></Card>
          <Card>{options}</Card>
          {tierBox}
        </>
      )}
      <Msg a={a} />
      {step < 2 ? <Button title="Next" onPress={next} /> : <Button title="Make the card" onPress={save} busy={a.busy} />}
      {step > 0 ? <Button title="Previous step" kind="quiet" onPress={() => { a.setError(''); setStep(step - 1); }} /> : null}
    </Panel>
  );
}

type Reward = { reward_id: number; name: string; points_cost: number; value_paise: string | number; is_active: boolean };

function Rewards({ programme }: { programme: Saved }) {
  const { data, error, reload } = useList<Reward[]>(`/loyalty/rewards?programme_id=${programme.programme_id}`);
  const [name, setName] = useState(''); const [cost, setCost] = useState(''); const [worth, setWorth] = useState('');
  const a = useAct();
  const unit = unitOf(programme.kind);
  const add = () => void a.run(rewardProblem(name, cost, worth), async () => {
    await api.post('/loyalty/rewards', { programme_id: programme.programme_id, name: name.trim(), points_cost: Number(cost), value_paise: paise(worth) });
    setName(''); setCost(''); setWorth(''); reload();
  }, 'Reward added');
  const flip = (r: Reward) => void a.run('', async () => { await api.call(`/loyalty/rewards/${r.reward_id}`, { method: 'PUT', body: { is_active: !r.is_active } }); reload(); });
  return (
    <Card>
      <Heading>Rewards</Heading>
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
    </Card>
  );
}
