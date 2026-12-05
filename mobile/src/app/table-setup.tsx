import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { useLoad } from '../lib/useLoad.ts';
import { allowed } from '../lib/access.ts';
import { goBack } from '../lib/nav.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import type { TableRow } from '../lib/orders.ts';
import { Button, Chips, Empty, ErrorText, Failed, Loading, SectionTitle, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';

/* Add, rename and remove the dining tables of this outlet from the phone (a restaurant or cafe). Tables made here appear on the Tables tab and on the website. */

const why = (e: unknown) => (e instanceof Error ? t(e.message) : t('Could not save. Check the connection and try again.'));
const seatsOf = (v: string): number | null | undefined => { const n = Number(v); return v.trim() === '' ? null : Number.isInteger(n) && n >= 1 && n <= 99 ? n : undefined; };

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <View style={{ gap: 4 }}><Text style={{ color: color.soft, fontSize: 13 }}>{t(label)}</Text>{children}</View>;

const TableForm = ({ zones, start, submit, label, onCancel }: { zones: string[]; start?: TableRow; submit: (body: { name: string; zone: string | null; seats: number | null }) => Promise<void>; label: string; onCancel?: () => void }) => {
  const [name, setName] = useState(start?.name ?? '');
  const [zone, setZone] = useState(start?.zone ?? '');
  const [seats, setSeats] = useState(start?.seats ? String(start.seats) : '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const go = async () => {
    const n = seatsOf(seats);
    if (!name.trim()) { setProblem(t('Enter a table name or number')); return; }
    if (n === undefined) { setProblem(t('Seats must be a whole number from 1 to 99')); return; }
    setBusy(true); setProblem('');
    try { await submit({ name: name.trim(), zone: zone.trim() || null, seats: n }); if (!start) { setName(''); setSeats(''); } }
    catch (e) { setProblem(why(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <Field label="Table name or number"><TextInput style={s.input} value={name} onChangeText={setName} maxLength={60} placeholder="T1" /></Field>
      <Field label="Seats (optional)"><TextInput style={s.input} value={seats} onChangeText={(v) => setSeats(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="4" /></Field>
      <Field label="Area (optional)">
        <TextInput style={s.input} value={zone} onChangeText={setZone} maxLength={60} placeholder={t('Ground floor, Terrace, AC hall')} />
        {zones.length ? <Chips items={zones.map((z) => ({ id: z, label: z }))} value={zone} onChange={setZone} /> : null}
      </Field>
      <ErrorText>{problem}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button title={label} onPress={() => { void go(); }} busy={busy} /></View>
        {onCancel ? <View style={{ flex: 1 }}><Button title="Cancel" kind="quiet" onPress={onCancel} /></View> : null}
      </View>
    </View>
  );
};

/** Add 1..50 tables in one go: a name start and a count (T1, T2, T3...). Names already in use are skipped. */
const Many = ({ existing, done }: { existing: string[]; done: () => void }) => {
  const [prefix, setPrefix] = useState('T');
  const [count, setCount] = useState('10');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const go = async () => {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > 50) { setProblem(t('Enter a number from 1 to 50')); return; }
    setBusy(true); setProblem(''); setNote('');
    const taken = new Set(existing.map((x) => x.toLowerCase()));
    let made = 0;
    try {
      for (let i = 1; made < n && i <= 200; i++) {
        const name = `${prefix.trim()}${i}`;
        if (taken.has(name.toLowerCase())) continue;
        await api.post('/tables', { name }); made++;
      }
      setNote(t('Added {n} tables.', { n: made }));
    } catch (e) { setProblem(`${why(e)} (${made}/${n})`); } finally { setBusy(false); done(); }
  };
  return (
    <View style={{ gap: 10 }}>
      <Soft>Quick set-up: make a row of numbered tables, then rename any of them.</Soft>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Name starts with"><TextInput accessibilityLabel={t('Name starts with')} style={s.input} value={prefix} onChangeText={setPrefix} maxLength={20} /></Field></View>
        <View style={{ flex: 1 }}><Field label="How many tables?"><TextInput accessibilityLabel={t('How many tables?')} style={s.input} value={count} onChangeText={(v) => setCount(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" /></Field></View>
      </View>
      <ErrorText>{problem}</ErrorText>
      {note ? <Soft>{note}</Soft> : null}
      <Button title="Add these tables" onPress={() => { void go(); }} busy={busy} />
    </View>
  );
};

export default function TableSetup() {
  const session = useSession();
  const me = currentBusiness(session);
  const ok = allowed(me, 'billing');
  const floor = useLoad<TableRow[]>(`floor:${session.businessId}:${session.branchId}`, () => api.get<TableRow[]>('/tables'), ok);
  const [editing, setEditing] = useState<number | null>(null);
  const [mode, setMode] = useState<'one' | 'many'>('one');
  const [problem, setProblem] = useState('');
  const rows = (floor.data ?? []).filter((x) => x.status !== 'CLOSED');
  const zones = [...new Set(rows.map((x) => x.zone).filter((z): z is string => Boolean(z)))];

  const add = async (body: { name: string; zone: string | null; seats: number | null }) => { await api.post('/tables', body); await floor.refresh(); };
  const save = async (id: number, body: { name: string; zone: string | null; seats: number | null }) => { await api.call(`/tables/${id}`, { method: 'PATCH', body }); setEditing(null); await floor.refresh(); };
  const remove = (row: TableRow) => Alert.alert(t('Remove table?'), t('{name} will leave the floor. Past bills keep it.', { name: row.name }), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: () => { setProblem(''); api.call(`/tables/${row.table_id}`, { method: 'PATCH', body: { status: 'CLOSED' } }).then(() => floor.refresh()).catch((e) => setProblem(why(e))); } }
  ]);

  return (
    <SafeAreaView style={s.screen}>
      <Page max={640}>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><View style={{ flex: 1 }}><Title>Set up tables</Title><Soft>Add, rename or remove the tables at this outlet</Soft></View><Button title="Back" kind="quiet" onPress={goBack} /></View>
        {!ok ? <Empty>You do not have access to table set-up.</Empty> : (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <View style={[s.card, { gap: 12 }]}>
              <Chips items={[{ id: 'one', label: t('Add a table') }, { id: 'many', label: t('Add many at once') }]} value={mode} onChange={(v) => setMode(v as 'one' | 'many')} />
              {mode === 'one' ? <TableForm zones={zones} submit={add} label="Add table" /> : <Many existing={(floor.data ?? []).map((x) => x.name)} done={() => { void floor.refresh(); }} />}
            </View>
            <SectionTitle>{t('Your tables')}</SectionTitle>
            <ErrorText>{problem}</ErrorText>
            {floor.error && !floor.data ? <Failed message={floor.error} onRetry={() => { void floor.refresh(); }} /> : !floor.data ? <Loading /> : rows.length === 0 ? <Empty>No tables yet. Add your first one above.</Empty> : rows.map((row) => (
              <View key={row.table_id} style={[s.card, { gap: 10 }]}>
                {editing === row.table_id ? (
                  <TableForm zones={zones} start={row} label="Save" submit={(b) => save(row.table_id, b)} onCancel={() => setEditing(null)} />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{row.name}</Text>
                      <Soft>{[row.zone, row.seats ? t('{n} seats', { n: row.seats }) : ''].filter(Boolean).join(' · ') || t('No area or seats set')}</Soft>
                    </View>
                    <Pressable accessibilityRole="button" onPress={() => setEditing(row.table_id)} style={{ minHeight: 44, minWidth: 56, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: color.brand, fontWeight: '600' }}>{t('Edit')}</Text></Pressable>
                    {row.open_order_id ? null : <Pressable accessibilityRole="button" onPress={() => remove(row)} style={{ minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: color.danger, fontWeight: '600' }}>{t('Remove')}</Text></Pressable>}
                  </View>
                )}
              </View>
            ))}
          </ScrollView>
        )}
      </Page>
    </SafeAreaView>
  );
}
