import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { goBack } from '../lib/nav.ts';
import { router, useLocalSearchParams } from 'expo-router';
import { payRequestLines, upiPayLink } from '../lib/upiBill.ts';
import { printReceipt } from '../lib/print.ts';
import { COLUMNS } from '../lib/escpos.ts';
import { kvGet, kvSet, useScope } from '../lib/local.ts';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, NetworkError, newKey } from '../lib/api.ts';
import { useLoad } from '../lib/useLoad.ts';
import { orderTotals, withOrderPackaging, type Order } from '../lib/orders.ts';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { hasFeature } from '../lib/access.ts';
import { METHOD_ORDER, cartSummary, cashSuggestions, isMethod, orderSummary, payPlan, splitPlan, type PayHow, type SplitPart } from '../lib/billing.ts';
import { refreshCounts, syncAll } from '../lib/sync.ts';
import { takeSale } from '../lib/till.ts';
import { clearSale, keyForSale, saleStore, setCuts, useSale } from '../lib/sale.ts';
import { claimOffPaise, cutsBody, discountPaiseOf, discountProblem, needsOnline, noCuts, wasRefused, type Claim, type Cuts } from '../lib/billCuts.ts';
import { BillCutsBox } from '../lib/BillCutsBox.tsx';
import { markDone } from '../lib/learn.tsx';
import { KITCHEN_TYPES, saleBody, totals, upiLink, withPackaging } from '../lib/cart.ts';
import { qty, rupees, toPaise } from '../lib/money.ts';
import { t } from '../lib/i18n.ts';
import { gstView, type Levies } from '../lib/gst.ts';
import { DETAIL_FIELDS, detailsBody } from '../lib/taxInvoice.ts';
import { PointsBox } from '../lib/PointsBox.tsx';
import { pointsOffPaise, type Points } from '../lib/points.ts';
import { Page, useWide } from '../lib/responsive.tsx';
import { Button, ErrorText, Loading, Soft, color, s, TextInput } from '../lib/ui.tsx';
import { display, radius } from '../lib/theme.ts';

type Method = 'CASH' | 'UPI' | 'CARD';
const LABEL: Record<Method, string> = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card' };
const METHODS = METHOD_ORDER.map((id) => ({ id, label: LABEL[id] }));

export default function Pay() {
  const wide = useWide();
  const session = useSession();
  const business = currentBusiness(session);
  const scope = useScope();
  const { cart, kitchen, offers, customer, cuts: tillCuts, table } = useSale();
  const gst = gstView(business);
  const [sendWa, setSendWa] = useState(true);   // the bill goes to the customer on WhatsApp unless this is unticked (plans with messaging only)
  const [levies, setLevies] = useState<Levies>({});   // TCS, TDS, reverse charge ticked on this bill (only offered when the owner enabled them)
  // a hardware shop's GST tax invoice: consignee, delivery and dispatch details taken with the bill (the website's "Tax invoice details")
  const [details, setDetails] = useState<Record<string, string>>({});
  const [detailsOpen, setDetailsOpen] = useState(false);
  // billing a table's order instead of the till's bill: the order is on the server and the server prices it
  const { order: orderId } = useLocalSearchParams<{ order?: string }>();
  const taxDetails = (business?.business_type === 'AUTO_PARTS' || business?.business_type === 'MECHANIC') && !orderId;
  const order = useLoad<Order>(`order:${session.businessId}:${session.branchId}:${orderId}`, () => api.get<Order>(`/orders/${orderId}`), Boolean(orderId));
  const orderKey = useRef(newKey());   // one key for billing this order: a retry after a dropped signal returns the same invoice
  // the shop's packaging charge: starts as the setting says (never by itself on a dine-in table), and the cashier can change it
  const packAmount = business?.packaging_charge ?? 0;
  const [packChoice, setPackChoice] = useState<boolean | null>(null);
  const packOn = packAmount > 0 && (packChoice ?? (business?.packaging_auto !== false && order.data?.order_type !== 'DINE_IN'));
  const billCart = packOn ? withPackaging(cart, toPaise(packAmount)) : cart;
  const billedOrder = order.data ? (packOn ? withOrderPackaging(order.data, packAmount) : order.data) : null;
  const sum = totals(billCart, offers.byKey, gst, levies);
  const ot = billedOrder ? orderTotals(billedOrder) : null;
  // what the customer pays now: a table's order is priced by the server; at the till the bill less any TDS the customer holds back (the server records that as paid)
  const baseTotal = orderId ? (ot?.totalPaise ?? 0) : sum.totalPaise - sum.tdsPaise;
  // the customer's loyalty points: shown once a customer is on the bill, and what they use comes off the amount
  const customerId = orderId ? (order.data?.customer_id ?? null) : (customer?.id ?? null);
  // coupon, reward and discount: the till's bill keeps them (a held bill carries them); an order's are typed here
  const [orderCuts, setOrderCuts] = useState<Cuts>(noCuts);
  const cuts = orderId ? orderCuts : tillCuts;
  const loyaltyOn = hasFeature(business, 'loyalty');
  const discountBad = discountProblem(cuts.discount, baseTotal);
  const discountOff = discountBad ? 0 : discountPaiseOf(cuts.discount);
  // the server says what the coupon is worth on this bill; asked again whenever the bill changes
  const couponBase = Math.max(0, baseTotal - discountOff);
  const couponAsk = cuts.coupon ? `${cuts.coupon}|${couponBase}|${customerId ?? ''}` : '';
  const [couponAnswer, setCouponAnswer] = useState({ ask: '', paise: 0, problem: '' });
  useEffect(() => {
    if (!couponAsk) return undefined;
    let live = true;
    api.post<{ discount: number }>('/coupons/check', { code: cuts.coupon, total: couponBase / 100, ...(customerId ? { customer_id: customerId } : {}) })
      .then((d) => { if (live) setCouponAnswer({ ask: couponAsk, paise: toPaise(d.discount), problem: '' }); })
      .catch((e: Error) => { if (live) setCouponAnswer({ ask: couponAsk, paise: 0, problem: e.message }); });
    return () => { live = false; };
  }, [couponAsk]);   // eslint-disable-line react-hooks/exhaustive-deps
  const couponReady = Boolean(couponAsk) && couponAnswer.ask === couponAsk;
  const couponOff = couponReady ? Math.min(couponAnswer.paise, couponBase) : 0;
  const claims = useLoad<Claim[]>(`claims:${session.businessId}:${customerId}`, () => api.get<Claim[]>(`/loyalty/customers/${customerId}/claims`), Boolean(customerId) && hasFeature(business, 'loyalty_programmes'));
  const [claimId, setClaimId] = useState<number | null>(null);
  const claim = (customerId ? claims.data?.find((c) => c.redemption_id === claimId) : null) ?? null;
  // the manager's PIN, asked for only when the server says the discount is over the limit
  const [pinAsk, setPinAsk] = useState('');
  const [pin, setPin] = useState('');
  const [redeem, setRedeem] = useState('');
  const pointsInfo = useLoad<Points | null>(`points:${session.businessId}:${customerId}`, () => api.get<{ points: Points | null }>(`/loyalty/customers/${customerId}`).then((d) => d.points), Boolean(customerId) && hasFeature(business, 'loyalty'));
  const afterCoupon = couponBase - couponOff;
  const pointsOff = pointsOffPaise(pointsInfo.data, Number(redeem) || 0, afterCoupon);
  const rewardOff = claimOffPaise(claim, afterCoupon - pointsOff);
  const total = Math.max(0, afterCoupon - pointsOff - rewardOff);
  const cutRows = ([['Discount', discountOff], ['Coupon', couponOff], ['Reward', rewardOff]] as const).filter(([, paise]) => paise > 0);
  const cutTotal = discountOff + couponOff + rewardOff;
  const billCuts = () => cutsBody({ discountPaise: discountOff, coupon: cuts.coupon, claimId: claim?.redemption_id ?? null, pin: pinAsk ? pin : '' });
  /* The server refused the bill: nothing was billed. The next try gets a new key, and a PIN box when that is what it wants. */
  const refused = (e: unknown) => {
    if (!(e instanceof ApiError) || !wasRefused(e.status, e.message)) return;
    if (orderId) orderKey.current = newKey(); else saleStore.set({ key: null });
    if (e.code === 'APPROVAL_REQUIRED' || e.code === 'APPROVAL_WRONG') { setPinAsk(e.message); setPin(''); }
  };
  const redeemBody = pointsOff > 0 ? { points: Number(redeem), membershipId: pointsInfo.data?.membership_id ?? null } : null;
  const lineCount = orderId ? (ot?.lines ?? 0) : cart.lines.length;
  const toKitchen = kitchen && KITCHEN_TYPES.includes(business?.business_type ?? '');
  const [method, setMethod] = useState<Method>('CASH');
  // the way this till was paid last time is the way it starts
  useEffect(() => { void kvGet('last_method').then((m) => { if (isMethod(m)) setMethod(m); }); }, []);
  const [given, setGiven] = useState('');
  const [how, setHow] = useState<PayHow>('FULL');
  const [nowText, setNowText] = useState('');
  const [parts, setParts] = useState<SplitPart[]>([{ method: 'CASH', amount: '' }, { method: 'UPI', amount: '' }]);   // a split: each part's method and amount; the last takes the rest
  const setPart = (i: number, patch: Partial<SplitPart>) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasCustomer = orderId ? Boolean(order.data?.customer_id) : Boolean(customer);
  const owes = (orderId ? order.data?.customer_name : customer?.name) || t('the customer');
  const plan = payPlan({ how, totalPaise: total, now: nowText, hasCustomer });
  const split = how === 'SPLIT' ? splitPlan(parts, total) : null;
  const splitFixed = parts.slice(0, -1).reduce((n, p) => n + toPaise(p.amount || '0'), 0);
  const change = method === 'CASH' && how === 'FULL' && given ? toPaise(given) - total : 0;

  const billOrder = async () => {
    setBusy(true); setError('');
    try {
      const invoice = await api.post<{ invoice_id: number }>(`/orders/${orderId}/bill`, { ...(packOn ? { packaging: true } : {}), ...billCuts(), ...(redeemBody ? { redeem_points: redeemBody.points, ...(redeemBody.membershipId ? { spend_membership_id: redeemBody.membershipId } : {}) } : {}), ...(split ? { payments: split.parts.map((p) => ({ method: p.method, amount: p.amountPaise == null ? 'REST' : p.amountPaise / 100 })) } : plan.payNowPaise === 0 ? {} : { payment: { method, amount: plan.payNowPaise ? plan.payNowPaise / 100 : 'FULL', ...(reference.trim() ? { reference_number: reference.trim() } : {}) } }), apply_promotions: true }, { idempotencyKey: orderKey.current });
      router.replace({ pathname: '/receipt', params: { fresh: '1', id: String(invoice.invoice_id), change: change > 0 ? String(change) : '' } });
    } catch (e) {
      refused(e);
      setError(e instanceof NetworkError ? 'No internet. The order is still open and nothing was billed. Tap again when the internet is back. It will not be billed twice.' : e instanceof ApiError ? e.message : 'Could not make the bill');
    } finally { setBusy(false); }
  };

  const confirm = async () => {
    if (discountBad) { setError(t(discountBad)); return; }
    if (cuts.coupon && !couponReady) { setError(t('Checking the coupon…')); return; }
    if (cuts.coupon && couponAnswer.problem) { setError(couponAnswer.problem); return; }
    if (split && !split.ok) { setError(t(split.problem)); return; }
    if (!plan.ok) { setError(plan.problem ? t(plan.problem) : t('Enter how much is being paid now.')); return; }
    if (orderId) return billOrder();
    if (!scope) return;
    setBusy(true); setError('');
    try {
      // the same key for every attempt at THIS sale: if the first one reached the server before the signal dropped, a retry returns that invoice.
      // With no signal the sale is kept on the phone and sent later, with that same key.
      const taken = await takeSale({ api, outbox: scope.outbox, cart, method, reference: reference.trim() || undefined, key: keyForSale(), kitchen: toKitchen, customerId: customer?.id ?? null, payNowPaise: plan.payNowPaise, parts: split?.parts, gst, levies, printDetails: taxDetails ? detailsBody(details) : null, sendWhatsapp: sendWa, redeem: redeemBody, packagingPaise: packOn ? toPaise(packAmount) : 0, cuts: billCuts(), tableId: table?.id ?? null, tableName: table?.name });
      if (taken.kind === 'full') { setError('Too many bills are waiting on this phone. Connect to the internet so they can be sent, then make this bill again.'); return; }
      clearSale(); markDone('first_bill');
      if (taken.kind === 'queued') {
        await refreshCounts(); void syncAll();
        router.replace({ pathname: '/receipt', params: { fresh: '1', local: taken.entry.id, change: change > 0 ? String(change) : '' } });
      } else {
        router.replace({ pathname: '/receipt', params: { fresh: '1', id: String(taken.invoiceId), change: change > 0 ? String(change) : '' } });
      }
    } catch (e) {
      refused(e);
      setError(e instanceof ApiError ? e.message : e instanceof NetworkError && needsOnline(billCuts()) ? t('A coupon, reward or discount needs the internet. Remove it to make the bill offline.') : 'Could not make the bill. Tap again. It will not be billed twice.');
    } finally { setBusy(false); }
  };

  const vpa = business?.upi_vpa;
  // a thermal printer saved on this phone: the bill prints by itself after the sale, so UPI works like cash (take the payment, confirm, done), as on the website
  const [hasPrinter, setHasPrinter] = useState(false);
  useEffect(() => { void import('../lib/thermal.ts').then((m) => m.readMode()).then((m) => setHasPrinter(m !== 'system')); }, []);
  const [printing, setPrinting] = useState(false);
  const [printNote, setPrintNote] = useState('');
  const [printProblem, setPrintProblem] = useState('');

  /* UPI: nothing is shown on the phone. The bill is printed with a QR code for exactly what is owed; the customer scans the paper and their UPI app opens with the amount filled in. */
  const printUpiBill = async () => {
    if (!vpa || !summary) return;
    setPrinting(true); setPrintNote(''); setPrintProblem('');
    try {
      const now = plan.payNowPaise ?? total;
      const paper = (await kvGet('paper')) === '80' ? '80' : '58';
      const lines = payRequestLines({ width: COLUMNS[paper], businessName: business?.name || 'FlowXP', title: orderId && order.data ? (order.data.table_name ?? order.data.order_number) : null, customer: customer?.name ?? null, summary, totalPaise: total, payNowPaise: plan.payNowPaise });
      const how = await printReceipt(lines.join('\n'), paper, { qr: upiPayLink(vpa, business?.name || 'FlowXP', now) });
      setPrintNote(how === 'fallback' ? t("Could not use the thermal printer, so the bill went to the phone's print screen.") : t('Printed. Give it to the customer to scan, then confirm the money has arrived.'));
    } catch (e) { setPrintProblem(e instanceof Error ? e.message : t('Could not print.')); } finally { setPrinting(false); }
  };
  const upiNow = plan.payNowPaise ?? total;
  const upiPanel = method === 'UPI' && how === 'FULL' ? (
    <View style={[s.card, { gap: 10 }]}>
      {hasPrinter ? (
        <Soft>{t('Take the UPI payment, then tap the button below. The bill prints by itself.')}</Soft>
      ) : vpa ? (
        <>
          <Soft>{t('The bill is printed with a QR code for exactly {amount}. The customer scans the paper and their UPI app opens with the amount filled in.', { amount: rupees(upiNow) })}</Soft>
          <Button title={t('Print the bill with the UPI QR')} onPress={() => { void printUpiBill(); }} busy={printing} disabled={total <= 0 || !plan.ok} />
          <ErrorText>{printProblem}</ErrorText>
          {printNote ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok }}>{printNote}</Text> : null}
        </>
      ) : <Soft>This business has no UPI ID set up. Add one in Settings (the owner can), or take the payment another way.</Soft>}
      <TextInput style={[s.input, { alignSelf: 'stretch' }]} value={reference} onChangeText={setReference} placeholder="UPI reference (optional)" accessibilityLabel="UPI reference" />
    </View>
  ) : null;
  const HOWS: { id: PayHow; label: string }[] = [{ id: 'FULL', label: t('Pay in full') }, { id: 'SPLIT', label: t('Split') }, { id: 'LATER', label: t('Pay later') }];
  const confirmTitle = how === 'LATER' ? t('Save the bill, {amount} unpaid', { amount: rupees(total) })
    : how === 'SPLIT' ? t('Payment received, make the bill')
    : method === 'CASH' ? 'Cash received, make the bill' : method === 'UPI' ? 'Money received, make the bill' : 'Card paid, make the bill';
  const levyOptions = !orderId ? ([
    gst.tcs ? ['tcs', t('Collect TCS ({rate}%)', { rate: gst.tcsRate })] : null,
    gst.tds ? ['tds', t('Customer deducts TDS ({rate}%)', { rate: gst.tdsRate })] : null,
    gst.reverseCharge ? ['reverse_charge', t('Tax payable on reverse charge')] : null
  ].filter(Boolean) as [keyof Levies, string][]) : [];
  const controls = (
    <>
      {taxDetails ? (
        <View style={{ gap: 8 }}>
          <Button title="Tax invoice details: consignee, delivery, dispatch" kind="quiet" selected={detailsOpen} onPress={() => setDetailsOpen(!detailsOpen)} />
          {detailsOpen ? (
            <View style={[s.card, { gap: 8 }]}>
              <Soft>{t("Printed on the Tally-style invoice. Blank buyer fields use the customer's record; a blank consignee means the same as the buyer.")}</Soft>
              {DETAIL_FIELDS.map(([k, label, big]) => (
                <View key={k} style={{ gap: 2 }}>
                  <Text style={{ color: color.soft, fontSize: 13 }}>{label}</Text>
                  <TextInput style={[s.input, big ? { minHeight: 56, textAlignVertical: 'top' } : null]} multiline={big} maxLength={big ? 300 : 200} value={details[k] ?? ''} onChangeText={(v) => setDetails((o) => ({ ...o, [k]: v }))} accessibilityLabel={label} />
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {levyOptions.length ? (
        <View style={{ gap: 8 }}>
          {levyOptions.map(([k, label]) => <Button key={k} title={label} kind="quiet" selected={Boolean(levies[k])} onPress={() => setLevies((o) => ({ ...o, [k]: !o[k] }))} />)}
        </View>
      ) : null}
      {packAmount > 0 ? <Button title={`${t('Packaging charge')} ${rupees(toPaise(packAmount))}`} kind="quiet" selected={packOn} onPress={() => setPackChoice(!packOn)} disabled={busy} /> : null}
      <BillCutsBox cuts={cuts} onChange={(c) => { if (orderId) setOrderCuts(c); else setCuts(c); setPinAsk(''); setError(''); }} coupons={loyaltyOn} couponPaise={couponOff}
        couponNote={cuts.coupon ? (couponReady ? couponAnswer.problem : t('Checking the coupon…')) : ''} claims={customerId ? claims.data ?? [] : []} claimId={claim?.redemption_id ?? null} onClaim={setClaimId} billPaise={baseTotal} />
      {pointsInfo.data ? <PointsBox points={pointsInfo.data} totalPaise={afterCoupon} value={redeem} onChange={setRedeem} /> : null}
      {hasFeature(business, 'messaging') && hasCustomer ? <Button title={t('Send the bill on WhatsApp')} kind="quiet" selected={sendWa} onPress={() => setSendWa(!sendWa)} disabled={busy} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {HOWS.map((h) => <Button key={h.id} title={h.label} selected={how === h.id} onPress={() => { setHow(h.id); setError(''); }} style={{ flex: 1 }} />)}
      </View>
      {how === 'SPLIT' ? (
        <View style={{ gap: 10 }}>
          <Soft>{t('Part of the bill in one way, the rest in another: for example some cash and some UPI. The last part takes whatever is left.')}</Soft>
          {parts.map((p, i) => {
            const last = i === parts.length - 1;
            return (
              <View key={i} style={[s.card, { gap: 8 }]}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {METHODS.map((m) => <Button key={m.id} title={m.label} selected={p.method === m.id} onPress={() => setPart(i, { method: m.id })} style={{ flex: 1 }} />)}
                </View>
                {last
                  ? <Text style={{ fontSize: 16, fontWeight: '600', color: color.ink }}>{t('The rest')}: {rupees(Math.max(0, total - splitFixed))}</Text>
                  : <TextInput style={s.input} value={p.amount} onChangeText={(v) => setPart(i, { amount: v })} keyboardType="decimal-pad" placeholder={t('Amount')} accessibilityLabel={t('Amount for part {n}', { n: i + 1 })} />}
              </View>
            );
          })}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {parts.length < 4 ? <Button title="Add another part" kind="quiet" onPress={() => setParts((ps) => [...ps.slice(0, -1), { method: 'CARD', amount: '' }, ps[ps.length - 1]])} style={{ flex: 1 }} /> : null}
            {parts.length > 2 ? <Button title="Remove a part" kind="quiet" onPress={() => setParts((ps) => [...ps.slice(0, -2), ps[ps.length - 1]])} style={{ flex: 1 }} /> : null}
          </View>
          {split && !split.ok && parts.some((p) => p.amount) ? <ErrorText>{t(split.problem)}</ErrorText> : null}
        </View>
      ) : null}
      {how === 'LATER' ? <Text style={{ color: color.warn, fontWeight: '600' }}>{t('The whole bill, {amount}, is left unpaid on {name}.', { amount: rupees(total), name: owes })}</Text> : null}
      {how !== 'FULL' && how !== 'SPLIT' && plan.problem ? <ErrorText>{t(plan.problem)}</ErrorText> : null}

      {how === 'FULL' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {METHODS.map((m) => (
              <Button key={m.id} title={m.label} selected={method === m.id} onPress={() => { setMethod(m.id); void kvSet('last_method', m.id); }} style={{ flex: 1 }} />
            ))}
          </View>

          {method === 'CASH' && how === 'FULL' ? (
            <View style={{ gap: 8 }}>
              <Soft>Cash received (optional)</Soft>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {cashSuggestions(total).map((p, i) => <Button key={p} title={i === 0 ? 'Exact' : rupees(p)} selected={toPaise(given || '0') === p} onPress={() => setGiven(String(p / 100))} style={{ minWidth: 88 }} />)}
              </View>
              <TextInput style={s.input} value={given} onChangeText={setGiven} keyboardType="decimal-pad" placeholder={rupees(total)} accessibilityLabel="Cash received" />
              {change > 0 ? <Text style={{ fontSize: 18, fontWeight: '600', color: color.ok }}>Give back {rupees(change)}</Text> : null}
              {given && change < 0 ? <Text style={{ color: color.danger }}>Short by {rupees(-change)}</Text> : null}
            </View>
          ) : null}

          {upiPanel}

          {method === 'CARD' ? (
            <View style={{ gap: 8 }}>
              <Soft>Take the card on your machine, then record it here. FlowXP is not connected to the machine.</Soft>
              <TextInput style={s.input} value={reference} onChangeText={setReference} placeholder="Slip or approval number (optional)" accessibilityLabel="Card reference" />
            </View>
          ) : null}
        </>
      ) : null}

      <ErrorText>{error}</ErrorText>
      {pinAsk ? (
        <View style={{ gap: 6 }}>
          <TextInput style={s.input} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry autoFocus placeholder={t("Manager's PIN")} accessibilityLabel={t("Manager's PIN")} />
          <Soft>Type the PIN, then tap the button below again.</Soft>
        </View>
      ) : null}
      <Button title={confirmTitle} onPress={confirm} busy={busy} disabled={lineCount === 0 || (Boolean(orderId) && !order.data)} />
    </>
  );
  const summary = orderId ? (billedOrder ? orderSummary(billedOrder) : null) : cartSummary(billCart, offers.byKey, gst, levies);

  /* The bill on one side, the way to pay on the other, so a tablet shows both at once. A phone shows the amount, then the way to pay. */
  const Summary = summary ? (
    <View style={{ gap: 2 }}>
      <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600', color: color.ink, paddingBottom: 6 }}>{orderId && order.data ? `${order.data.table_name ?? order.data.order_type} · ${order.data.order_number}` : 'This bill'}</Text>
      {customer && !orderId ? <Soft>{customer.name}</Soft> : null}
      {summary.rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderColor: color.line }}>
          <Text style={{ minWidth: 32, fontWeight: '600', color: color.ink }}>{qty(r.qty)}×</Text>
          <Text style={{ flex: 1, color: color.ink, fontSize: 15 }}>{r.name}</Text>
          <Text style={{ color: color.ink, fontWeight: '600' }}>{rupees(r.paise)}</Text>
        </View>
      ))}
      <View style={{ gap: 4, paddingTop: 10, borderTopWidth: 1, borderColor: color.line }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Soft>Items</Soft><Soft>{rupees(summary.subtotalPaise)}</Soft></View>
        {summary.offersPaise > 0 ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: color.ok, fontWeight: '600' }}>{t('Offer')}{offers.names.length && !orderId ? `: ${offers.names.join(', ')}` : ''}</Text><Text style={{ color: color.ok, fontWeight: '600' }}>−{rupees(summary.offersPaise)}</Text></View> : null}
        {gst.on ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Soft>GST</Soft><Soft>{rupees(summary.taxPaise)}</Soft></View> : null}
        {cutRows.map(([label, paise]) => <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: color.ok, fontWeight: '600' }}>{t(label)}</Text><Text style={{ color: color.ok, fontWeight: '600' }}>−{rupees(paise)}</Text></View>)}
        {pointsOff > 0 ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: color.ok, fontWeight: '600' }}>{t('Points used')}</Text><Text style={{ color: color.ok, fontWeight: '600' }}>−{rupees(pointsOff)}</Text></View> : null}
        {summary.cessPaise ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Soft>{t('Cess')}</Soft><Soft>{rupees(summary.cessPaise)}</Soft></View> : null}
        {summary.tcsPaise ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Soft>TCS</Soft><Soft>{rupees(summary.tcsPaise)}</Soft></View> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6 }}><Text style={{ fontSize: 18, fontWeight: '600', color: color.ink }}>{t('Total')}</Text><Text style={{ fontSize: 18, fontWeight: '600', color: color.ink }}>≈ {rupees(Math.max(0, summary.totalPaise - cutTotal - pointsOff))}</Text></View>
        {summary.tdsPaise ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Soft>{t('TDS held back by the customer')}</Soft><Soft>−{rupees(summary.tdsPaise)}</Soft></View> : null}
        {summary.tdsPaise ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '600', color: color.ink }}>{t('Customer pays')}</Text><Text style={{ fontWeight: '600', color: color.ink }}>≈ {rupees(Math.max(0, summary.totalPaise - summary.tdsPaise - cutTotal - pointsOff))}</Text></View> : null}
      </View>
    </View>
  ) : <Loading what="Loading the bill" />;

  if (wide) {
    return (
      <SafeAreaView style={s.screen}>
        <Page max={1120}>
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <ScrollView style={{ flex: 2, borderRightWidth: 1, borderColor: color.line, backgroundColor: color.card }} contentContainerStyle={{ padding: 20, gap: 8 }}>{Summary}</ScrollView>
            <ScrollView style={{ flex: 3 }} contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ padding: 20, gap: 6, borderRadius: radius.card + 4, borderCurve: 'continuous', backgroundColor: color.navy }}>
          <Text style={{ color: color.onNavySoft, fontSize: 14, fontWeight: '500' }}>{t('Total')}</Text>
          <Text selectable accessibilityRole="header" adjustsFontSizeToFit numberOfLines={1} style={{ color: color.onNavy, fontSize: 40, fontFamily: display.bold, letterSpacing: -1, fontVariant: ['tabular-nums'] }}>{rupees(total)}</Text>
        </View>
        <Soft>{gst.on ? 'About, with GST.' : 'About.'} {lineCount} lines{orderId && order.data ? ` · ${order.data.table_name ?? order.data.order_type} ${order.data.order_number}` : ''}. The final bill comes from FlowXP.</Soft>
        {controls}
        <Button title="Back to the bill" kind="quiet" onPress={() => goBack()} disabled={busy} />
            </ScrollView>
          </View>
        </Page>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen}>
      <Page max={560}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ padding: 20, gap: 6, borderRadius: radius.card + 4, borderCurve: 'continuous', backgroundColor: color.navy }}>
          <Text style={{ color: color.onNavySoft, fontSize: 14, fontWeight: '500' }}>{t('Total')}</Text>
          <Text selectable accessibilityRole="header" adjustsFontSizeToFit numberOfLines={1} style={{ color: color.onNavy, fontSize: 40, fontFamily: display.bold, letterSpacing: -1, fontVariant: ['tabular-nums'] }}>{rupees(total)}</Text>
        </View>
        <Soft>{gst.on ? 'About, with GST.' : 'About.'} {lineCount} lines{orderId && order.data ? ` · ${order.data.table_name ?? order.data.order_type} ${order.data.order_number}` : ''}. The final bill comes from FlowXP.</Soft>
        {controls}
        <Button title="Back to the bill" kind="quiet" onPress={() => goBack()} disabled={busy} />
      </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
