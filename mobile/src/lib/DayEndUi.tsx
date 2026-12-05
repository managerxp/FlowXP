import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, currentBusiness, useSession } from './session.ts';
import { allowed, hasFeature } from './access.ts';
import { t, fill } from './i18n.ts';
import { rupees, toPaise } from './money.ts';
import { formatDate } from './display.ts';
import { Card, Msg, Row, useAct } from './formKit.tsx';
import { DAY_END_HOURS, REMINDER_TIMES, clockText, type Day, type DayEndSettings, type SavedDay, METHOD_LABEL } from './dayBook.ts';
import { Button, Chips, Group, Line, SectionTitle, Soft, color, s } from './ui.tsx';

const money = (n: number) => rupees(toPaise(n));

/** "Not closed since Monday": the box itself. `onClose` adds the button that takes you to End of Day. */
export const OverdueBox = ({ since, onClose }: { since: string; onClose?: () => void }) => (
  <View accessibilityRole="alert" style={[s.card, { gap: 8, borderColor: color.warn, borderWidth: 1.5 }]}>
    <Text style={{ color: color.warn, fontWeight: '600', fontSize: 16 }}>{fill(t('Not closed since {day}'), { day: formatDate(since) })}</Text>
    <Soft>Count the cash and close the day, so each day has its own count.</Soft>
    {onClose ? <Button title="Close the day" onPress={onClose} /> : null}
  </View>
);

/* The morning warning on the home screen. Asks the server each time the screen comes back; says nothing when it cannot. */
export const OverdueBanner = () => {
  const session = useSession();
  const me = currentBusiness(session);
  const till = allowed(me, 'billing') && hasFeature(me, 'day_close');
  const [since, setSince] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    setSince(null);
    if (till) api.get<{ overdue_since: string | null }>('/day-close/overdue').then((d) => { if (live) setSince(d.overdue_since); }).catch(() => {});
    return () => { live = false; };
  }, [till, session.businessId, session.branchId]));
  return since ? <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><OverdueBox since={since} onClose={() => router.push('/day-close')} /></View> : null;
};

/* The saved report of each day, closed or not. Tap one to see how it was paid. */
export const DailyReports = ({ days }: { days: SavedDay[] }) => {
  const [open, setOpen] = useState('');
  if (!days.length) return null;
  return (
    <>
      <SectionTitle>Daily reports</SectionTitle>
      <Group>
        {days.map((d) => [
          <Line key={d.date} left={formatDate(d.date)} sub={`${t('{n} bills', { n: d.bills })} · ${money(d.net_sales)}`} right={t(d.counted ? 'Cash counted' : 'Not counted')} onPress={() => setOpen(open === d.date ? '' : d.date)} />,
          open === d.date ? (
            <View key={`${d.date}-more`} style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 4 }}>
              {d.methods.map((m) => <Soft key={m.method}>{`${t(METHOD_LABEL[m.method] ?? m.method)}: ${money(m.amount)}`}</Soft>)}
              {d.pay_later ? <Soft>{`${t('Pay later')}: ${money(d.pay_later)}`}</Soft> : null}
              <Soft>{`${t('Cash from bills')}: ${money(d.cash_sales)}`}</Soft>
              <Soft>{`${t('Other cash in')}: ${money(d.cash_other_in)}`}</Soft>
              <Soft>{`${t('Cash taken out')}: ${money(d.cash_out)}`}</Soft>
            </View>
          ) : null
        ])}
      </Group>
    </>
  );
};

/* The closing-time reminder and when a day ends, both picked from a list. Every change is saved at once. */
export const DayEndSettingsCard = ({ day, onSaved }: { day: Day; onSaved: () => void }) => {
  const a = useAct();
  const set = day.settings;
  if (!set || !day.can_set) return null;
  const save = (patch: Partial<DayEndSettings>) => void a.run('', async () => { await api.call('/day-close/settings', { method: 'PUT', body: patch }); onSaved(); });
  const times = REMINDER_TIMES.includes(set.reminder_time) ? REMINDER_TIMES : [set.reminder_time, ...REMINDER_TIMES];
  return (
    <>
      <SectionTitle>Reminder and day end</SectionTitle>
      <Card>
        <Row label="Remind to close the day" hint="Sends a notification to those who bill, if the day is still open at this time." value={set.reminder_on} onChange={(reminder_on) => save({ reminder_on })} />
        {set.reminder_on ? <View style={{ marginHorizontal: -16 }}><Chips items={times.map((id) => ({ id, label: clockText(id) }))} value={set.reminder_time} onChange={(reminder_time) => save({ reminder_time })} /></View> : null}
        <Text style={{ color: color.ink, fontWeight: '600' }}>{t('A day ends at')}</Text>
        <View style={{ marginHorizontal: -16 }}><Chips items={DAY_END_HOURS.map((h) => ({ id: String(h), label: h === 0 ? 'Midnight' : `${h} am` }))} value={String(set.day_ends_at)} onChange={(h) => save({ day_ends_at: Number(h) })} /></View>
        <Soft>Open past midnight? Pick a later hour, so late bills stay with the day they belong to.</Soft>
        <Row label="Playful tone" hint="Friendlier reminder lines, and a cheer for a record day, days closed in a row, or a round number of bills." value={set.playful !== false} onChange={(playful) => save({ playful })} />
        <Msg a={a} />
      </Card>
    </>
  );
};
