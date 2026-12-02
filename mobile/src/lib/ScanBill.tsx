/*
 * What is on the bill, under the scan camera: the item just scanned jumps to the top, its row lights up for a moment and its count pops,
 * so every scan (a new item or one already there) is seen without leaving the camera. A tap on - or + fixes a wrong scan.
 */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { lineName, linePricePaise, totals, type Line } from './cart.ts';
import { gstView } from './gst.ts';
import { currentBusiness, useSession } from './session.ts';
import { qty, rupees } from './money.ts';
import { useSale, setQty } from './sale.ts';
import { useSideBySide } from './ScanScreen.tsx';
import { t } from './i18n.ts';
import { Soft, StepButton, color } from './ui.tsx';
import { FadeIn } from './motion.tsx';

const Row = ({ l, hit }: { l: Line; hit: number }) => {
  const reduced = useReducedMotion();
  const glow = useSharedValue(0);
  const pop = useSharedValue(1);
  useEffect(() => {
    if (!hit) return;
    glow.set(1);
    glow.set(withTiming(0, { duration: 900, easing: Easing.out(Easing.cubic) }));   // the colour change stays under reduced motion; the movement does not
    if (!reduced) { pop.set(1.4); pop.set(withSpring(1, { duration: 420, dampingRatio: 0.45 })); }
  }, [hit, reduced, glow, pop]);
  const [from, to] = [color.card, color.press];
  const rowStyle = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(glow.get(), [0, 1], [from, to]) }));
  const qtyStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12, paddingRight: 6, borderRadius: 14, borderWidth: 1, borderColor: color.line }, rowStyle]}>
      <View style={{ flex: 1, paddingVertical: 6 }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: color.ink }}>{lineName(l)}</Text>
        <Soft>{rupees(linePricePaise(l))} × {qty(l.quantity)} = {rupees(Math.round(linePricePaise(l) * l.quantity))}</Soft>
      </View>
      <StepButton kind="remove" size={44} label={`${t('One less')} ${l.product.name}`} onPress={() => setQty(l.key, l.quantity - 1)} />
      <Animated.Text style={[{ minWidth: 30, textAlign: 'center', fontSize: 20, fontWeight: '600', color: color.brand, fontVariant: ['tabular-nums'] }, qtyStyle]}>{qty(l.quantity)}</Animated.Text>
      <StepButton kind="add" size={44} label={`${t('One more')} ${l.product.name}`} onPress={() => setQty(l.key, l.quantity + 1)} />
    </Animated.View>
  );
};

/** What the bill comes to so far (the same figure as the Take payment button on the Sell screen). */
export const useBillTotal = (): number => {
  const { cart, offers } = useSale();
  return totals(cart, offers.byKey, gstView(currentBusiness(useSession()))).totalPaise;
};

export default function ScanBill() {
  const { cart } = useSale();
  const total = useBillTotal();
  const { height } = useWindowDimensions();
  const side = useSideBySide();
  const seen = useRef(new Map<string, number>());          // line key -> quantity at the last look
  const stamp = useRef(new Map<string, number>());         // line key -> when it was last scanned (a counter), so the newest is first
  const clock = useRef(0);
  const top = useRef<ScrollView>(null);
  const [hits, setHits] = useState<Record<string, number>>({});
  useEffect(() => {
    const changed: string[] = [];
    for (const l of cart.lines) if (seen.current.get(l.key) !== l.quantity && l.quantity > (seen.current.get(l.key) ?? 0)) changed.push(l.key);
    seen.current = new Map(cart.lines.map((l) => [l.key, l.quantity]));
    if (!changed.length) return;
    for (const k of changed) stamp.current.set(k, ++clock.current);
    setHits((h) => { const n = { ...h }; for (const k of changed) n[k] = (n[k] ?? 0) + 1; return n; });
    top.current?.scrollTo({ y: 0, animated: true });
  }, [cart]);

  if (!cart.lines.length) return null;
  const lines = [...cart.lines].sort((a, b) => (stamp.current.get(b.key) ?? 0) - (stamp.current.get(a.key) ?? 0));
  const count = cart.lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <View style={{ gap: 8, ...(side ? { flex: 1 } : {}) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600', color: color.ink }}>{t('On the bill')}</Text>
        <View style={{ minWidth: 26, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: color.action, alignItems: 'center' }}><Text style={{ color: color.onAction, fontWeight: '600' }}>{qty(count)}</Text></View>
        <Text style={{ flex: 1, textAlign: 'right', fontSize: 18, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'] }}>{rupees(total)}</Text>
      </View>
      <ScrollView ref={top} style={side ? { flex: 1 } : { maxHeight: height * 0.34, flexGrow: 0 }} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
        {lines.map((l) => <FadeIn key={l.key} lift={6}><Row l={l} hit={hits[l.key] ?? 0} /></FadeIn>)}
      </ScrollView>
    </View>
  );
}
