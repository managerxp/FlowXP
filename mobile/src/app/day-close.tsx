import { useState } from 'react';
import { Text, View } from 'react-native';
import { currentBusiness, useSession, api } from '../lib/session.ts';
import { allowed } from '../lib/access.ts';
import { newKey } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { rupees, toPaise } from '../lib/money.ts';
import { formatDate } from '../lib/display.ts';
import { Card, Input, Msg, Panel, SetupShell, useAct, useList } from '../lib/formKit.tsx';
import { CASH_IN_REASONS, CASH_OUT_REASONS, METHOD_LABEL, NOTES, countNotes, difference, type Day } from '../lib/dayBook.ts';
import { DailyReports, DayEndSettingsCard, OverdueBox } from '../lib/DayEndUi.tsx';
import Sheet from '../lib/Sheet.tsx';
import { SlideConfirm } from '../lib/fx.tsx';
import { Button, Chips, Failed, Group, Line, Loading, SectionTitle, Soft, color } from '../lib/ui.tsx';

const money = (n: number) => rupees(toPaise(n));
const when = (iso: string) => `${formatDate(iso)} ${new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
const differenceText = (counted: number, expected: number) => {
  const d = difference(counted, expected);
  return d.kind === 'match' ? t('Matches') : t(d.kind === 'extra' ? 'Extra {amount}' : 'Short {amount}', { amount: money(d.amount) });
};

/* End of Day: what was sold, what should be in the drawer, count it, close. */
export default function DayCloseScreen() {
  const me = currentBusiness(useSession());
  const day = useList<Day>('/day-close');
  const d = day.data;
  const a = useAct();
  const [move, setMove] = useState<{ direction: 'IN' | 'OUT'; reason: string; amount: string; note: string; key: string } | null>(null);
  const [mode, setMode] = useState<'notes' | 'total'>('total');
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [coins, setCoins] = useState('');
  const [total, setTotal] = useState('');
  const [closeKey, setCloseKey] = useState(newKey());   // one key per closing: a double tap closes once
  const [ask, setAsk] = useState<string | null>(null);   // the summary to read before sliding

  const entered = mode === 'total' ? total !== '' : coins !== '' || Object.values(notes).some((v) => v !== '');
  const counted = mode === 'total' ? Number(total) || 0 : countNotes(notes, coins);

  const saveMove = () => {
    if (!move) return;
    void a.run(Number(move.amount) > 0 ? '' : 'Enter the amount', async () => {
      await api.call('/day-close/cash', { method: 'POST', idempotencyKey: move.key, body: { direction: move.direction, amount: Number(move.amount), note: [t(move.reason), move.note.trim()].filter(Boolean).join(': ') } });
      setMove(null); day.reload();
    });
  };
  const closeDay = () => {
    if (!d) return;
    if (!entered) { a.setError(t('Count the cash first')); return; }
    const summary = [`${t('Net sales')}: ${money(d.net_sales)}`, t('{n} bills', { n: d.bills }), `${t('Expected in drawer')}: ${money(d.expected)}`, `${t('Cash counted')}: ${money(counted)}`, `${t('Difference')}: ${differenceText(counted, d.expected)}`, '',
      t('This saves a closing report. Sales after this start a new count, and you can close again later.')].join('\n');
    setAsk(summary);
  };
  const reallyClose = () => { setAsk(null); void a.run('', async () => {
    await api.call('/day-close', { method: 'POST', idempotencyKey: closeKey, body: { counted } });
    setCloseKey(newKey()); setNotes({}); setCoins(''); setTotal(''); day.reload();
  }, 'Day closed'); };

  return (
    <SetupShell title="End of Day" sub="Count cash, match sales and close the day" ok={allowed(me, 'billing')} denied="You do not have access to this.">
      <Panel>
        {day.error && !d ? <Failed message={day.error} onRetry={day.reload} /> : !d ? <Loading /> : (
          <>
            {d.overdue_since ? <OverdueBox since={d.overdue_since} /> : null}
            {d.last_closed_at ? <Soft>{`${t('Since last closing')}: ${when(d.last_closed_at)}`}</Soft> : <Soft>Since this morning</Soft>}
            <Group>
              <Line left="Net sales" sub={t('{n} bills', { n: d.bills })} right={money(d.net_sales)} />
              {d.pay_later.bills ? <Line left="Pay later" sub={t('{n} bills', { n: d.pay_later.bills })} right={money(d.pay_later.amount)} /> : null}
            </Group>
            <SectionTitle>Money received</SectionTitle>
            <Group>{d.methods.length ? d.methods.map((m) => <Line key={m.method} left={METHOD_LABEL[m.method] ?? m.method} sub={t('{n} bills', { n: m.bills })} right={money(m.amount)} />) : <Soft style={{ padding: 16 }}>Nothing received yet.</Soft>}</Group>

            <SectionTitle>Cash drawer</SectionTitle>
            <Group>
              <Line left="Counted at last closing" right={money(d.opening)} />
              <Line left="Cash from bills" right={`+${money(d.cash_sales)}`} />
              <Line left="Other cash in" right={`+${money(d.cash_other_in)}`} />
              <Line left="Cash taken out" right={`−${money(d.cash_out)}`} />
              <Line left="Expected in drawer" right={money(d.expected)} />
            </Group>
            {move ? (
              <Card>
                <SectionTitle>{move.direction === 'IN' ? 'Cash in' : 'Cash out'}</SectionTitle>
                <Soft>What was it?</Soft>
                <Chips items={(move.direction === 'IN' ? CASH_IN_REASONS : CASH_OUT_REASONS).map((r) => ({ id: r, label: r }))} value={move.reason} onChange={(reason) => setMove({ ...move, reason })} />
                <Input label="Amount" numeric max={9} value={move.amount} onChange={(amount) => setMove({ ...move, amount })} />
                <Input label="Note (if you like)" max={150} value={move.note} onChange={(note) => setMove({ ...move, note })} />
                {move.direction === 'OUT' ? <Soft>Money you spent goes under Expenses, so profit counts it. Money taken to the bank: use Move money in Cash and bank.</Soft> : null}
                <Button title="Save" busy={a.busy} onPress={saveMove} />
                <Button title="Cancel" kind="quiet" onPress={() => setMove(null)} />
              </Card>
            ) : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Cash in" kind="quiet" style={{ flex: 1 }} onPress={() => { a.setError(''); setMove({ direction: 'IN', reason: CASH_IN_REASONS[0], amount: '', note: '', key: newKey() }); }} />
                <Button title="Cash out" kind="quiet" style={{ flex: 1 }} onPress={() => { a.setError(''); setMove({ direction: 'OUT', reason: CASH_OUT_REASONS[0], amount: '', note: '', key: newKey() }); }} />
              </View>
            )}

            <SectionTitle>Count the drawer</SectionTitle>
            <Chips items={[{ id: 'total', label: 'Enter total' }, { id: 'notes', label: 'Count notes' }]} value={mode} onChange={(m) => setMode(m as 'notes' | 'total')} />
            <Card>
              {mode === 'total' ? <Input label="Cash counted" numeric max={9} value={total} onChange={setTotal} /> : (
                <>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {NOTES.map((n) => <View key={n} style={{ width: '30%', flexGrow: 1 }}><Input label={`₹${n} ×`} numeric max={4} value={notes[n] ?? ''} onChange={(v) => setNotes({ ...notes, [n]: v.replace(/\./g, '') })} /></View>)}
                  </View>
                  <Input label="Coins and other money" numeric max={9} value={coins} onChange={setCoins} />
                  <Line left="Cash counted" right={money(counted)} />
                </>
              )}
              {entered ? <Text accessibilityLiveRegion="polite" style={{ color: difference(counted, d.expected).kind === 'match' ? color.ok : color.warn, fontSize: 16, fontWeight: '600' }}>{differenceText(counted, d.expected)}</Text> : null}
            </Card>
            <Msg a={a} />
            <Button title="Close the day" busy={a.busy && !move} onPress={closeDay} />

            {d.history.length ? <SectionTitle>Earlier closings</SectionTitle> : null}
            {d.history.length ? <Group>{d.history.map((h) => <Line key={h.close_id} left={when(h.closed_at)} sub={[t('{n} bills', { n: h.bills }), money(h.net_sales), h.closed_by ? t('by {name}', { name: h.closed_by }) : ''].filter(Boolean).join(' · ')} right={differenceText(h.counted, h.expected)} />)}</Group> : null}
            <DailyReports days={d.days ?? []} />
            <DayEndSettingsCard day={d} onSaved={day.reload} />
          </>
        )}
      </Panel>
      {ask ? (
        <Sheet title={t('Close the day?')} onClose={() => setAsk(null)} footer={<SlideConfirm title="Slide to close the day" onDone={reallyClose} />}>
          <Text style={{ color: color.ink, fontSize: 16, lineHeight: 24 }}>{ask}</Text>
        </Sheet>
      ) : null}
    </SetupShell>
  );
}
