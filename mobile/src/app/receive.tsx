import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, newKey } from '../lib/api.ts';
import { api } from '../lib/session.ts';
import { goBack } from '../lib/nav.ts';
import { syncAll } from '../lib/sync.ts';
import { useScope } from '../lib/local.ts';
import { useLoad } from '../lib/useLoad.ts';
import { pname, type Product } from '../lib/catalog.ts';
import { receiveBody, receiveProblem, receiveTotalPaise, type ReceiveLine, type Supplier } from '../lib/buying.ts';
import { rupees } from '../lib/money.ts';
import { gstView } from '../lib/gst.ts';
import { currentBusiness, useSession } from '../lib/session.ts';
import { t } from '../lib/i18n.ts';
import BillScan from '../lib/BillScan.tsx';
import { VIA_LABEL, addScanned, lineFor, type BillDraft, type BillLine, type BillProduct, type ScannedLine } from '../lib/billScan.ts';
import { RETAIL_TYPES } from '../lib/retail.ts';
import { Page } from '../lib/responsive.tsx';
import { Button, Chips, Empty, ErrorText, Line, SectionTitle, Soft, Title, color, s, Group, TextInput } from '../lib/ui.tsx';

/* A delivery arrives: pick what came and how many, with what each cost. Stock goes up, and what you owe the supplier is recorded. */
export default function Receive() {
  const scope = useScope();
  const suppliers = useLoad<Supplier[]>('suppliers', () => api.get<Supplier[]>('/suppliers'));
  const [supplier, setSupplier] = useState('0');
  const [billNo, setBillNo] = useState('');
  const [lines, setLines] = useState<(ReceiveLine & Partial<ScannedLine>)[]>([]);
  const [draft, setDraft] = useState<BillDraft | null>(null);   // a bill that was scanned
  const [unmatched, setUnmatched] = useState<BillLine[]>([]);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [duplicate, setDuplicate] = useState('');   // the delivery that already holds this supplier's bill number
  const [text, setText] = useState('');
  const [found, setFound] = useState<Product[]>([]);
  const [paid, setPaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [made, setMade] = useState('');
  const business = currentBusiness(useSession());
  const { on: gstOn, reverseCharge: canReverse } = gstView(business);   // only when the owner switched it on in the GST options
  const canScan = RETAIL_TYPES.includes(business?.business_type ?? '');   // reading a supplier's bill is a shop feature, as on the website
  const [reverse, setReverse] = useState(false);
  const [key] = useState(newKey());   // one key for this delivery: a double tap records it once

  useEffect(() => {
    if (!scope || text.trim().length < 2) { setFound([]); return; }
    let live = true;
    void scope.catalog.search(text.trim(), 8).then((r) => { if (live) setFound(r); });
    return () => { live = false; };
  }, [text, scope]);

  // the same check as the website: this supplier's bill number must not be received twice
  useEffect(() => {
    setDuplicate(''); setAllowDuplicate(false);
    if (!canScan || supplier === '0' || !billNo.trim()) return;
    let live = true;
    const wait = setTimeout(() => { void api.get<{ duplicate_of: string | null }>(`/retail/invoice-import/check?supplier_id=${supplier}&invoice_no=${encodeURIComponent(billNo.trim())}`).then((r) => { if (live) setDuplicate(r.duplicate_of ?? ''); }).catch(() => {}); }, 350);
    return () => { live = false; clearTimeout(wait); };
  }, [canScan, supplier, billNo]);

  const add = (p: Product) => { setLines((l) => (l.some((x) => x.product_id === p.product_id) ? l : [...l, { product_id: p.product_id, name: p.name, quantity: '1', unit_cost: '', tax_rate: p.tax_rate, expiry: '' }])); setText(''); setFound([]); };
  const edit = (id: number, patch: Partial<ReceiveLine>) => setLines((l) => l.map((x) => (x.product_id === id ? { ...x, ...patch } : x)));
  const drop = (id: number) => setLines((l) => l.filter((x) => x.product_id !== id));

  const taxOf = async (id: number) => (await scope?.catalog.byId(id))?.tax_rate ?? 0;
  const read = async (got: BillDraft) => {
    const matched = await Promise.all(got.lines.filter((l) => l.match).map(async (l) => lineFor(l, l.match as BillProduct, gstOn, await taxOf((l.match as BillProduct).product_id))));
    setLines((have) => matched.reduce<(ReceiveLine & Partial<ScannedLine>)[]>((all, next) => addScanned(all, next), have));
    setUnmatched(got.lines.filter((l) => !l.match));
    if (got.supplier) setSupplier(String(got.supplier.supplier_id));
    if (got.invoice_no) setBillNo(got.invoice_no);
    setDraft(got); setProblem('');
  };
  const matchTo = async (line: BillLine, product: BillProduct) => {
    const next = lineFor(line, { ...product, via: 'picked' }, gstOn, await taxOf(product.product_id));
    setLines((have) => addScanned<ReceiveLine & Partial<ScannedLine>>(have, next));
    setUnmatched((u) => u.filter((x) => x !== line));
  };

  const save = async () => {
    if (unmatched.length) return setProblem(t('Match or leave out the lines that are not matched yet.'));
    if (duplicate && !allowDuplicate) return setProblem(t("This supplier's bill is already recorded as {po}. Receiving it again would double the stock and what you owe.", { po: duplicate }));
    const bad = receiveProblem(lines);
    if (bad) return setProblem(bad);
    setBusy(true); setProblem('');
    try {
      const body = { ...receiveBody(lines, supplier === '0' ? null : Number(supplier), billNo, paid, 'CASH', canReverse && reverse), ...(draft?.invoice_date ? { supplier_invoice_date: draft.invoice_date } : {}), ...(allowDuplicate ? { allow_duplicate_bill: true } : {}) };
      const po = await api.post<{ po_number: string }>('/purchases', body, { idempotencyKey: key });
      // remember what was matched, so the next bill from this supplier matches by itself
      const pairs = lines.flatMap((l) => (l.learn ? [l.learn] : []));
      if (pairs.length) void api.post('/retail/invoice-import/learn', { supplier_id: supplier === '0' ? undefined : Number(supplier), pairs }).catch(() => {});
      setMade(`${po.po_number} recorded. Stock is updated.`);
      void syncAll();
    } catch (e) { setProblem(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Could not record the delivery'); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Receive stock</Title><Soft>What came in today</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        {made ? (
          <View style={{ padding: 16, gap: 12 }}>
            <Text accessibilityLiveRegion="polite" style={{ fontSize: 18, fontWeight: '600', color: color.ok }}>{made}</Text>
            <Button title="Done" onPress={() => goBack()} />
          </View>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
            {canScan ? <BillScan onRead={(got) => { void read(got); }} /> : null}
            <SectionTitle>From</SectionTitle>
            <Chips items={[{ id: '0', label: 'No supplier' }, ...(suppliers.data ?? []).map((x) => ({ id: String(x.supplier_id), label: x.name }))]} value={supplier} onChange={setSupplier} />
            <View style={{ padding: 16, gap: 10 }}>
              <TextInput style={s.input} value={billNo} onChangeText={setBillNo} placeholder="Supplier's bill number (optional)" accessibilityLabel="Supplier bill number" />
              <TextInput style={s.input} value={text} onChangeText={setText} placeholder="Search an item to add" accessibilityLabel="Search an item" autoCorrect={false} />
            </View>
            <Group>{found.map((p) => <Line key={p.product_id} left={pname(p)} sub="Tap to add" onPress={() => add(p)} />)}</Group>
            {duplicate ? (
              <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
                <Text style={{ color: color.warn, fontWeight: '600' }}>{t("This supplier's bill is already recorded as {po}. Receiving it again would double the stock and what you owe.", { po: duplicate })}</Text>
                <Button title="It is a different delivery" kind="quiet" selected={allowDuplicate} onPress={() => setAllowDuplicate((v) => !v)} />
              </View>
            ) : null}
            {draft ? (
              <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
                <Text accessibilityLiveRegion="polite" style={{ color: color.ink, fontWeight: '600' }}>{t('Read {n} lines. Check each one below.', { n: draft.lines.length })}</Text>
                {draft.total_mismatch ? <Text style={{ color: color.warn }}>{t('The bill says {printed} but the lines add up to {lines}. A line may have been misread or missed.', { printed: rupees(Math.round(draft.total_mismatch.printed * 100)), lines: rupees(Math.round(draft.total_mismatch.lines * 100)) })}</Text> : null}
                {!draft.supplier && draft.supplier_name ? <Soft>{t('The bill says the supplier is “{name}”. Choose who that is above.', { name: draft.supplier_name })}</Soft> : null}
                {draft.notes ? <Soft>{draft.notes}</Soft> : null}
              </View>
            ) : null}
            {unmatched.length ? (
              <>
                <SectionTitle>Not matched yet</SectionTitle>
                <Soft style={{ paddingHorizontal: 16 }}>{t('Tap the right item, or search for it above and add it by hand. If it is new, add it under Products first.')}</Soft>
                {unmatched.map((l, i) => (
                  <View key={`${l.description}-${i}`} style={{ padding: 16, gap: 8, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.warnBg }}>
                    <Text style={{ color: color.ink, fontWeight: '600' }}>{t('On the bill: {text}', { text: `${l.description}${l.quantity != null ? ` × ${l.quantity}` : ''}` })}</Text>
                    {l.suggestions.map((p) => <Button key={p.product_id} title={p.name} kind="quiet" onPress={() => { void matchTo(l, p); }} />)}
                    <Button title="Leave out" kind="quiet" onPress={() => setUnmatched((u) => u.filter((x) => x !== l))} />
                  </View>
                ))}
              </>
            ) : null}
            {lines.length === 0 && !unmatched.length ? <Empty>Search an item above and tap it to add it to this delivery.</Empty> : null}
            {lines.map((l) => (
              <View key={l.product_id} style={{ padding: 16, gap: 8, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.card }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', color: color.ink, flex: 1 }}>{l.name}</Text>
                  <Button title="Remove" kind="quiet" onPress={() => drop(l.product_id)} />
                </View>
                {l.onBill && l.via ? <Text style={{ color: l.check ? color.warn : color.soft, fontSize: 13 }}>{`${t('On the bill: {text}', { text: l.onBill })} · ${t(VIA_LABEL[l.via])}`}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput style={[s.input, { flex: 1 }]} value={l.quantity} onChangeText={(v) => edit(l.product_id, { quantity: v })} keyboardType="decimal-pad" placeholder="How many" accessibilityLabel={`How many ${l.name}`} />
                  <TextInput style={[s.input, { flex: 1 }]} value={l.unit_cost} onChangeText={(v) => edit(l.product_id, { unit_cost: v })} keyboardType="decimal-pad" placeholder="Cost each" accessibilityLabel={`Cost of one ${l.name}`} />
                </View>
                <TextInput style={s.input} value={l.expiry} onChangeText={(v) => edit(l.product_id, { expiry: v })} placeholder="Use-by date, like 2027-03-31 (if it expires)" accessibilityLabel={`Use-by date of ${l.name}`} autoCapitalize="none" />
              </View>
            ))}
            {lines.length ? (
              <View style={{ padding: 16, gap: 10 }}>
                <Soft>About {rupees(receiveTotalPaise(lines))}{gstOn ? ' before GST' : ''}.</Soft>
                {canReverse ? <Button title={t('Tax payable on reverse charge')} kind="quiet" selected={reverse} onPress={() => setReverse((v) => !v)} /> : null}
                <TextInput style={s.input} value={paid} onChangeText={setPaid} keyboardType="decimal-pad" placeholder="Paid now, in cash (optional)" accessibilityLabel="Paid now" />
                <ErrorText>{problem}</ErrorText>
                <Button title="Record the delivery" onPress={() => { void save(); }} busy={busy} />
              </View>
            ) : <View style={{ paddingHorizontal: 16 }}><ErrorText>{problem}</ErrorText></View>}
          </ScrollView>
        )}
      </Page>
    </SafeAreaView>
  );
}
