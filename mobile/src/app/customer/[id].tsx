import { formatDate } from '../../lib/display.ts';
import { useRef, useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, newKey } from '../../lib/api.ts';
import { api, currentBusiness, useSession } from '../../lib/session.ts';
import { gstView } from '../../lib/gst.ts';
import { METHOD_ORDER } from '../../lib/billing.ts';
import { paymentBody, paymentProblem, since, type PayMethod } from '../../lib/customers.ts';
import { goBack } from '../../lib/nav.ts';
import { t } from '../../lib/i18n.ts';
import { useLoad } from '../../lib/useLoad.ts';
import { setCustomer } from '../../lib/sale.ts';
import type { Customer } from '../../lib/types.ts';
import { rupees, toPaise } from '../../lib/money.ts';
import { Page } from '../../lib/responsive.tsx';
import { canRemind, reminderSentText, type BillSent } from '../../lib/messaging.ts';
import { remindOnWhatsApp, sendStatementOnWhatsApp } from '../../lib/share.ts';
import { Button, Chips, Empty, ErrorText, Failed, Initials, Line, SavedNote, SectionTitle, Soft, Stat, Title, color, s, Group, TextInput } from '../../lib/ui.tsx';

const money = (r: number) => rupees(toPaise(r));
type Prefs = { pieces: number; bills: number; sizes: { size: string; pieces: number }[]; colours: { colour: string; pieces: number }[]; styles: { name: string; pieces: number }[] };

/* Clothing: the sizes and colours this customer buys most, from their own bills, so the cashier can say "the black one in M?". */
const Sizes = ({ id }: { id: string }) => {
  const session = useSession();
  const p = useLoad<Prefs>(`customer-sizes:${session.businessId}:${id}`, () => api.get<Prefs>(`/clothing/customers/${id}/preferences`));
  if (!p.data) return null;
  const row = (label: string, list: { n: string; pieces: number }[]) => (list.length ? <Soft>{t(label)}: {list.map((x) => `${x.n} (${x.pieces})`).join(', ')}</Soft> : null);
  return (
    <>
      <SectionTitle>Sizes and colours</SectionTitle>
      <View style={[s.card, { gap: 6, marginHorizontal: 16 }]}>
        {!p.data.pieces ? <Soft>No clothing bought yet.</Soft> : (
          <>
            {row('Sizes', p.data.sizes.map((x) => ({ n: x.size, pieces: x.pieces })))}
            {row('Colours', p.data.colours.map((x) => ({ n: x.colour, pieces: x.pieces })))}
            {row('Bought most', p.data.styles.map((x) => ({ n: x.name, pieces: x.pieces })))}
            <Soft>{t('{n} pieces on {b} bills', { n: p.data.pieces, b: p.data.bills })}</Soft>
          </>
        )}
      </View>
    </>
  );
};
type Bill = { invoice_id: number; invoice_number: string; invoice_date: string; total: number; balance_due: number; payment_status: string; status: string };

/* One customer: what they have bought, what they owe, their recent bills. Start a bill for them with one tap. */
export default function CustomerDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const gstOn = gstView(currentBusiness(useSession())).on;
  const session = useSession();
  const customer = useLoad<Customer>(`customer:${session.businessId}:${id}`, () => api.get<Customer>(`/customers/${id}`));
  const bills = useLoad<Bill[]>(`customer-bills:${session.businessId}:${id}`, () => api.get<Bill[]>(`/customers/${id}/invoices`));
  const c = customer.data;
  // taking a payment against one unpaid bill
  const [paying, setPaying] = useState<Bill | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('UPI');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const [reminding, setReminding] = useState(false);
  const [remindNote, setRemindNote] = useState('');
  const [remindError, setRemindError] = useState('');
  const key = useRef(newKey());   // one key per payment: a double tap takes it once
  const owing = (bills.data ?? []).filter((b) => b.status !== 'CANCELLED' && b.balance_due > 0);
  const start = (b: Bill) => { setPaying(b); setAmount(String(b.balance_due)); setReference(''); setProblem(''); setDone(''); key.current = newKey(); };
  const bad = paying ? paymentProblem(amount, paying.balance_due) : '';
  const collect = async () => {
    if (!paying) return;
    if (bad) return setProblem(bad);
    setBusy(true); setProblem('');
    try {
      await api.post(`/invoices/${paying.invoice_id}/payments`, paymentBody(amount, method, reference), { idempotencyKey: key.current });
      setDone(`${money(Number(amount))} received for ${paying.invoice_number}.`); setPaying(null);
      void customer.refresh(); void bills.refresh();
    } catch (e) { setProblem(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'The payment did not go through. Your data is safe. Try again.'); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
          <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            {c ? <Initials name={c.name} size={56} /> : null}
            <View style={{ flex: 1 }}><Title>{c?.name ?? 'Customer'}</Title>{c?.phone ? <Soft>{c.phone}</Soft> : null}</View>
            <Button title="Back" kind="quiet" onPress={() => goBack()} />
          </View>
          <SavedNote at={customer.savedAt} />
          {customer.error && !c ? <Failed message={customer.error} onRetry={() => { void customer.refresh(); }} /> : null}
          {c ? (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 }}>
                <Stat label="Bought so far" value={money(c.total_purchases)} note={`${c.bills} bills`} />
                <Stat label="Owes you" value={money(c.outstanding_balance)} tone={c.outstanding_balance > 0 ? color.warn : undefined} note={c.credit_limit > 0 ? `Limit ${money(c.credit_limit)}` : undefined} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8, padding: 16 }}>
                <Button title="Start a bill" onPress={() => { setCustomer({ id: c.customer_id, name: c.name, phone: c.phone }); router.navigate('/sell'); }} style={{ flex: 1 }} />
                {c.phone ? <Button title="Call" kind="quiet" onPress={() => { void Linking.openURL(`tel:${c.phone}`); }} /> : null}
              </View>
              {c.phone ? <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><Button title="Send statement on WhatsApp" kind="quiet" onPress={() => { setRemindError(''); sendStatementOnWhatsApp(api, c.customer_id).catch((e: Error) => setRemindError(e.message)); }} /></View> : null}
              {canRemind(c.phone, c.outstanding_balance) ? (
                <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
                  <Button title="Send a reminder from FlowXP" onPress={() => { setRemindNote(''); setRemindError(''); setReminding(true); api.post<BillSent>('/messaging/send-balance', { customer_id: c.customer_id }).then((m) => setRemindNote(reminderSentText(m))).catch((e: Error) => setRemindError(e.message)).finally(() => setReminding(false)); }} busy={reminding} />
                  <Button title="Remind on WhatsApp" kind="quiet" onPress={() => { setRemindError(''); remindOnWhatsApp(api, c.customer_id).catch((e: Error) => setRemindError(e.message)); }} />
                  {remindNote ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok }}>{remindNote}</Text> : null}
                  <ErrorText>{remindError}</ErrorText>
                </View>
              ) : null}
              {c.email ? <Line left="Email" right={c.email} /> : null}
              {c.gstin && gstOn ? <Line left="GSTIN" right={c.gstin} /> : null}
              {c.last_bill_date ? <Line left="Last bill" right={since(c.last_bill_date)} sub={c.first_bill_date ? `Customer since ${formatDate(c.first_bill_date)}` : undefined} /> : null}
            </>
          ) : null}
          {owing.length > 0 || done ? <SectionTitle>Customer dues</SectionTitle> : null}
          {done ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok, fontWeight: '600', paddingHorizontal: 16, paddingBottom: 6 }}>{done}</Text> : null}
          <Group>{owing.map((b) => <Line key={`due-${b.invoice_id}`} icon="cash-outline" left={b.invoice_number} sub={`${formatDate(b.invoice_date)} · of ${money(b.total)}`} right={`${money(b.balance_due)} due`} onPress={() => start(b)} />)}</Group>
          {paying ? (
            <View style={[s.card, { marginHorizontal: 16, marginTop: 8, gap: 10, backgroundColor: color.tint, borderColor: color.tintLine }]}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: color.ink }}>{`Payment for ${paying.invoice_number}`}</Text>
              <TextInput style={s.input} value={amount} onChangeText={(v) => { setAmount(v); setProblem(''); }} keyboardType="decimal-pad" accessibilityLabel="Amount paid" placeholder="How much did they pay?" />
              <Chips<PayMethod> items={METHOD_ORDER.map((m) => ({ id: m, label: m === 'UPI' ? 'UPI' : m === 'CASH' ? 'Cash' : 'Card' }))} value={method} onChange={setMethod} />
              {method !== 'CASH' ? <TextInput style={s.input} value={reference} onChangeText={setReference} placeholder="Reference (optional)" accessibilityLabel="Reference" /> : null}
              <ErrorText>{problem || bad}</ErrorText>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Cancel" kind="quiet" onPress={() => setPaying(null)} disabled={busy} />
                <Button title="Money received" onPress={() => { void collect(); }} busy={busy} disabled={Boolean(bad)} style={{ flex: 1 }} />
              </View>
            </View>
          ) : null}

          {currentBusiness(session)?.business_type === 'CLOTHING' ? <Sizes id={String(id)} /> : null}

          <SectionTitle>Recent bills</SectionTitle>
          {bills.data?.length ? bills.data.map((b) => (
            <Line key={b.invoice_id} left={b.invoice_number} right={money(b.total)} sub={`${formatDate(b.invoice_date)}${b.status === 'CANCELLED' ? ' · Cancelled' : b.balance_due > 0 ? ` · Owes ${money(b.balance_due)}` : ''}`} onPress={() => router.push({ pathname: '/receipt', params: { id: String(b.invoice_id) } })} />
          )) : <Empty>{bills.busy ? 'Loading…' : 'No bills yet.'}</Empty>}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
